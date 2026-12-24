import fs from "node:fs";
import path from "node:path";
import express from "express";
import { accessLog, requestId } from "./services/log.js";
import cookieParser from "cookie-parser";
import cors from "cors";
import helmet from "helmet";
import compression from "compression";
import mongoose from "mongoose";
import env from "./config/env.js";
import { capturedMail } from "./services/mailer.js";
import { sanitize, apiLimiter } from "./middleware/security.js";
import { notFound, errorHandler } from "./middleware/error.js";
import { PUBLIC_FOLDERS, restorePublic, uploadRoot } from "./services/storage.js";
import { renderPage, robots, sitemap } from "./services/pageMeta.js";
import { asyncHandler } from "./utils/helpers.js";
import fileRoute from "./routes/file.route.js";

import authRoute from "./routes/auth.route.js";
import userRoute from "./routes/user.route.js";
import gigRoute from "./routes/gig.route.js";
import productRoute from "./routes/product.route.js";
import orderRoute from "./routes/order.route.js";
import paymentRoute from "./routes/payment.route.js";
import conversationRoute from "./routes/conversation.route.js";
import messageRoute from "./routes/message.route.js";
import reviewRoute from "./routes/review.route.js";
import stepperRoute from "./routes/stepper.route.js";
import projectRoute from "./routes/project.route.js";
import proposalRoute from "./routes/proposal.route.js";
import notificationRoute from "./routes/notification.route.js";
import newsRoute from "./routes/news.route.js";
import contactRoute from "./routes/contact.route.js";
import uploadRoute from "./routes/upload.route.js";
import walletRoute from "./routes/wallet.route.js";
import adminRoute from "./routes/admin.route.js";
import reportRoute from "./routes/report.route.js";
import contractRoute from "./routes/contract.route.js";
import bookingRoute from "./routes/booking.route.js";
import quoteRoute from "./routes/quote.route.js";
import workspaceRoute from "./routes/workspace.route.js";
import supervisorRoute from "./routes/supervisor.route.js";
import metaRoute from "./routes/meta.route.js";
import { webhookRouter } from "./routes/payment.route.js";
import aiRoute from "./routes/ai.route.js";
import agentRoute from "./routes/agent.route.js";
import assistantRoute from "./routes/assistant.route.js";
import crypto from "node:crypto";
import { httpMetrics, renderMetrics, jobStatus, staleJobs } from "./services/metrics.js";
import { clamdPing, scanningEnabled } from "./services/malwareScan.js";

const apiOrigin = new URL(env.API_PUBLIC_URL).origin;
const apiSource = apiOrigin === new URL(env.FRONTEND_URL).origin ? "" : ` ${apiOrigin}`; // uploads and calls, when the API has its own address

/**
 * What the web app may load. Pages run only our own scripts (plus Google's sign-in window); pictures
 * may come from any https address because profiles and listings can link to them.
 * Styles stay "unsafe-inline": the motion library and React write style attributes.
 */
const webHeaders = {
  "Content-Security-Policy": [
    "default-src 'self'", "script-src 'self' https://apis.google.com", "style-src 'self' 'unsafe-inline'",
    `img-src 'self'${apiSource} https: data: blob:`, `media-src 'self'${apiSource} https: blob:`, "font-src 'self' data:",
    `connect-src 'self'${apiSource} wss: https://*.googleapis.com https://apis.google.com`, "frame-src 'self' https://*.firebaseapp.com https://accounts.google.com",
    "worker-src 'self' blob:", "manifest-src 'self'", "object-src 'none'", "base-uri 'self'", "form-action 'self'", "frame-ancestors 'self'",
  ].join("; "),
  "Permissions-Policy": "camera=(), microphone=(), geolocation=(), payment=()",
};

const sameToken = (given, expected) => {
  const a = crypto.createHash("sha256").update(String(given)).digest();
  const b = crypto.createHash("sha256").update(String(expected)).digest();
  return crypto.timingSafeEqual(a, b);
};

export const createApp = () => {
  const app = express();
  app.disable("x-powered-by");
  if (env.TRUST_PROXY) app.set("trust proxy", env.TRUST_PROXY);

  app.use(
    helmet({
      crossOriginResourcePolicy: { policy: "cross-origin" }, // allow the frontend to load /uploads
      contentSecurityPolicy: false, // pages get their own (webHeaders); the API answers data
      crossOriginOpenerPolicy: { policy: "same-origin-allow-popups" }, // Google sign-in opens a window that must answer back
    })
  );
  app.use(
    cors({
      origin: (origin, cb) => cb(null, !origin || env.CORS_ORIGINS.includes(origin)),
      credentials: true,
    })
  );
  app.use(compression());
  app.use(requestId);
  app.use(httpMetrics);
  if (!env.isTest) app.use(accessLog());

  // Payment webhooks need the raw body for signature verification
  app.use("/api/payments/webhook", express.raw({ type: "*/*", limit: "1mb" }), webhookRouter);

  app.use(express.json({ limit: "2mb" }));
  app.use(express.urlencoded({ extended: true, limit: "2mb" }));
  // a request without a body has an empty one: Express 5 leaves it undefined
  app.use((req, res, next) => {
    req.body ??= {};
    next();
  });
  app.use(cookieParser());
  app.use(sanitize);

  // Only public folders are served as static files. Anything else under /uploads (including
  // files written there before private storage existed) is refused; private files go through
  // /api/files/:id. Served files can't run scripts or be sniffed into HTML.
  app.use("/uploads/:folder", (req, res, next) => (PUBLIC_FOLDERS.has(req.params.folder) ? next() : res.status(404).end()));
  app.get("/uploads/:folder/:name", asyncHandler(async (req, res, next) => {
    await restorePublic(req.params.folder, req.params.name);
    next();
  }));
  app.use(
    "/uploads",
    express.static(uploadRoot(), {
      maxAge: "7d",
      index: false,
      dotfiles: "deny",
      redirect: false,
      setHeaders: (res) => {
        res.set("X-Content-Type-Options", "nosniff");
        res.set("Content-Security-Policy", "default-src 'none'; img-src 'self'; media-src 'self'; style-src 'unsafe-inline'; sandbox");
      },
    })
  );

  // Liveness: the process answers. Orchestrators restart the container when this fails.
  app.get("/api/health", (req, res) =>
    res.json({
      status: "ok",
      db: mongoose.connection.readyState === 1 ? "up" : "down",
      uptime: Math.round(process.uptime()),
      version: env.APP_VERSION,
    })
  );

  // Readiness: the API can do its work. 503 when MongoDB has no writable primary or, with
  // scanning on, clamd doesn't answer (uploads would be refused). Stale background jobs are
  // reported but don't fail the check: restarting the API wouldn't fix them.
  app.get("/api/health/ready", async (req, res) => {
    const checks = {};
    try {
      const hello = await mongoose.connection.db.admin().command({ hello: 1 });
      checks.db = hello.isWritablePrimary ? "ok" : "no writable primary";
    } catch (e) {
      checks.db = "down";
    }
    if (scanningEnabled()) checks.malwareScan = (await clamdPing()) ? "ok" : "unreachable";
    const ready = Object.values(checks).every((v) => v === "ok");
    // job error messages stay in the logs: this endpoint is public
    const jobs = Object.fromEntries(Object.entries(jobStatus()).map(([name, { lastError, ...j }]) => [name, j]));
    res.status(ready ? 200 : 503).json({ status: ready ? "ready" : "not ready", checks, staleJobs: staleJobs(), jobs });
  });

  // Prometheus metrics. With METRICS_TOKEN set, only "Authorization: Bearer <token>" reads them;
  // without one they are open in development and switched off in production.
  app.get("/api/metrics", async (req, res, next) => {
    if (env.METRICS_TOKEN) {
      const given = String(req.get("authorization") || "").replace(/^Bearer\s+/i, "");
      if (!given || !sameToken(given, env.METRICS_TOKEN)) return res.status(401).set("WWW-Authenticate", "Bearer").end();
    } else if (env.isProd) {
      return res.status(404).end();
    }
    try {
      res.type("text/plain; version=0.0.4").send(await renderMetrics());
    } catch (e) {
      next(e);
    }
  });

  app.use("/api", apiLimiter);
  app.use("/api/auth", authRoute);
  app.use("/api/users", userRoute);
  app.use("/api/gigs", gigRoute);
  app.use("/api/products", productRoute);
  app.use("/api/orders", orderRoute);
  app.use("/api/payments", paymentRoute);
  app.use("/api/projects", projectRoute);
  app.use("/api/proposals", proposalRoute);
  app.use("/api/conversations", conversationRoute);
  app.use("/api/messages", messageRoute);
  app.use("/api/reviews", reviewRoute);
  app.use("/api/stepper", stepperRoute);
  app.use("/api/notifications", notificationRoute);
  app.use("/api/news", newsRoute);
  app.use("/api/contact", contactRoute);
  app.use("/api/uploads", uploadRoute);
  app.use("/api/files", fileRoute);
  app.use("/api/wallet", walletRoute);
  app.use("/api/admin", adminRoute);
  app.use("/api/reports", reportRoute);
  app.use("/api/contracts", contractRoute);
  app.use("/api/bookings", bookingRoute);
  app.use("/api/quotes", quoteRoute);
  app.use("/api/workspace", workspaceRoute);
  app.use("/api/supervisors", supervisorRoute);
  app.use("/api/meta", metaRoute);
  app.use("/api/ai", aiRoute);
  app.use("/api/agents", agentRoute);
  app.use("/api/assistant", assistantRoute);

  // Development mail capture (see services/mailer.js). Never mounted in production.
  if (env.MAIL_CAPTURE) {
    app.get("/api/dev/mail", (req, res) => {
      const to = String(req.query.to || "").toLowerCase();
      res.json(capturedMail().filter((m) => !to || String(m.to).toLowerCase() === to));
    });
  }
  app.use("/api", notFound);
  // One-service hosting (Render and the like): serve the built web app next to the API, so pages,
  // API, uploads and websockets share one origin and the session cookie stays first-party.
  if (env.WEB_DIR) {
    const web = path.resolve(env.WEB_DIR);
    app.use("/assets", express.static(path.join(web, "assets"), { immutable: true, maxAge: "1y", fallthrough: false }));
    app.use(express.static(web, { index: false, maxAge: "1h" }));
    const shell = fs.readFileSync(path.join(web, "index.html"), "utf8");
    app.get("/robots.txt", (req, res) => res.type("text/plain").send(robots()));
    app.get("/sitemap.xml", asyncHandler(async (req, res) => {
      res.set("Cache-Control", "public, max-age=3600").type("application/xml").send(await sitemap());
    }));
    app.get(/^\/(?!api\/|uploads\/|socket\.io\/).*/, asyncHandler(async (req, res) => {
      res.set({ "Cache-Control": "no-cache", "Referrer-Policy": "strict-origin-when-cross-origin", ...webHeaders });
      const page = await renderPage(shell, req.path, req.query.lang);
      res.status(page.status).type("html").send(page.html);
    }));
  }
  app.use(errorHandler);
  return app;
};

export default createApp;
