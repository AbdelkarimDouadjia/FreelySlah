import dotenv from "dotenv";

dotenv.config({ quiet: true });

const bool = (v, def = false) =>
  v === undefined || v === "" ? def : ["1", "true", "yes", "on"].includes(String(v).toLowerCase());
const num = (v, def) => (v === undefined || v === "" || Number.isNaN(Number(v)) ? def : Number(v));
const list = (v, def = []) =>
  v ? String(v).split(",").map((s) => s.trim()).filter(Boolean) : def;

const NODE_ENV = process.env.NODE_ENV || "development";
const isProd = NODE_ENV === "production";
const isTest = NODE_ENV === "test";

const env = {
  NODE_ENV,
  isProd,
  isTest,
  PORT: num(process.env.PORT, 8800),
  // Matching: most sellers scored per query (see services/sellerIndex.js)
  MATCH_POOL_LIMIT: num(process.env.MATCH_POOL_LIMIT, 5000),
  MONGO: process.env.MONGO || process.env.MONGO_URI || "mongodb://127.0.0.1:27017/freelyslah",
  JWT_KEY: process.env.JWT_KEY || (isProd ? "" : "dev-only-insecure-jwt-key-change-me"),
  JWT_EXPIRES_IN: process.env.JWT_EXPIRES_IN || "7d",

  // Public URLs
  FRONTEND_URL: (process.env.FRONTEND_URL || "http://localhost:5173").replace(/\/$/, ""),
  API_PUBLIC_URL: (process.env.API_PUBLIC_URL || `http://localhost:${num(process.env.PORT, 8800)}`).replace(/\/$/, ""),
  CORS_ORIGINS: list(process.env.CORS_ORIGINS, [
    (process.env.FRONTEND_URL || "http://localhost:5173").replace(/\/$/, ""),
  ]),
  TRUST_PROXY: num(process.env.TRUST_PROXY, isProd ? 1 : 0),
  COOKIE_SAMESITE: process.env.COOKIE_SAMESITE || (isProd ? "lax" : "lax"),
  COOKIE_SECURE: bool(process.env.COOKIE_SECURE, isProd),

  // Business rules
  CURRENCY: "DZD",
  PLATFORM_FEE_PERCENT: num(process.env.PLATFORM_FEE_PERCENT, 10),
  MIN_WITHDRAWAL: num(process.env.MIN_WITHDRAWAL, 1000),
  REVIEWS_REQUIRE_PURCHASE: bool(process.env.REVIEWS_REQUIRE_PURCHASE, true),

  // Admin bootstrap
  ADMIN_EMAIL: process.env.ADMIN_EMAIL || "",
  ADMIN_PASSWORD: process.env.ADMIN_PASSWORD || "",

  // Payments
  CHARGILY_SECRET_KEY: process.env.CHARGILY_SECRET_KEY || "",
  CHARGILY_MODE: process.env.CHARGILY_MODE || "test", // test | live
  STRIPE_SECRET_KEY: process.env.STRIPE_SECRET_KEY || process.env.STRIPE || "",
  STRIPE_WEBHOOK_SECRET: process.env.STRIPE_WEBHOOK_SECRET || "",
  STRIPE_CURRENCY: (process.env.STRIPE_CURRENCY || "eur").toLowerCase(),
  // How many DZD one unit of STRIPE_CURRENCY is worth (e.g. 1 EUR = 145 DZD)
  STRIPE_DZD_RATE: num(process.env.STRIPE_DZD_RATE, 145),
  ENABLE_COD: bool(process.env.ENABLE_COD, true),
  // How long an unpaid order holds its budget (projects) or stock (products)
  RESERVATION_MINUTES: num(process.env.RESERVATION_MINUTES, 60),
  // Login, signup and two-factor attempts per IP per 15 minutes. Raise only for test runs
  // where many accounts sign in from one address.
  AUTH_RATE_LIMIT: num(process.env.AUTH_RATE_LIMIT, 30),
  // API requests per minute, per signed-in account (or per IP address for visitors)
  API_RATE_LIMIT: num(process.env.API_RATE_LIMIT, 300),
  // Simulated payments for local development & demos. Never enable in real production.
  ENABLE_MOCK_PAYMENTS: bool(process.env.ENABLE_MOCK_PAYMENTS, !isProd),
  // Commercial release gate. Live provider keys alone never enable real payments or payouts:
  // the operator must also confirm the launch (legal/provider approval) and list the providers.
  LIVE_PAYMENTS_APPROVED: bool(process.env.LIVE_PAYMENTS_APPROVED, false),
  LIVE_PAYMENT_PROVIDERS: list(process.env.LIVE_PAYMENT_PROVIDERS),
  // A public demo server: demo data and test payments allowed, real money impossible.
  DEMO_MODE: bool(process.env.DEMO_MODE, false),

  // Uploads
  CLOUDINARY_CLOUD_NAME: process.env.CLOUDINARY_CLOUD_NAME || "",
  CLOUDINARY_API_KEY: process.env.CLOUDINARY_API_KEY || "",
  CLOUDINARY_API_SECRET: process.env.CLOUDINARY_API_SECRET || "",
  UPLOAD_DIR: process.env.UPLOAD_DIR || "uploads",
  // One-service hosting: the API also serves the built web app from this folder (empty = API only)
  WEB_DIR: process.env.WEB_DIR || "",
  // Private files (deliverables, messages, credentials…) live outside the public folder and
  // are only served through /api/files/:id after an access check.
  PRIVATE_UPLOAD_DIR: process.env.PRIVATE_UPLOAD_DIR || "private_uploads",
  // Lifetime of a signed download link (seconds)
  FILE_LINK_TTL_SEC: num(process.env.FILE_LINK_TTL_SEC, 300),
  MAX_UPLOAD_MB: num(process.env.MAX_UPLOAD_MB, 10),
  // Hosts whose disk is wiped at each restart: keep a copy of every upload in MongoDB
  // (services/fileVault.js), up to a total and a share per account.
  FILES_IN_DB: bool(process.env.FILES_IN_DB, false),
  FILES_DB_MAX_MB: num(process.env.FILES_DB_MAX_MB, 300),
  FILES_DB_USER_MB: num(process.env.FILES_DB_USER_MB, 40),

  // Email
  BREVO_API_KEY: (process.env.BREVO_API_KEY || "").trim(),
  SMTP_HOST: process.env.SMTP_HOST || "",
  SMTP_PORT: num(process.env.SMTP_PORT, 587),
  SMTP_SECURE: bool(process.env.SMTP_SECURE, false),
  SMTP_USER: process.env.SMTP_USER || "",
  SMTP_PASS: process.env.SMTP_PASS || "",
  MAIL_FROM: process.env.MAIL_FROM || "FreelySlah <no-reply@freelyslah.com>",
  CONTACT_INBOX: process.env.CONTACT_INBOX || "",
  // Emails about unread notifications, per day for the whole site. Below the mail service's own
  // limit (Brevo's free plan: 300 a day), so password resets always get through. 0 turns them off.
  NOTIFICATION_MAIL_DAILY_LIMIT: num(process.env.NOTIFICATION_MAIL_DAILY_LIMIT, 200),
  // Keep sent mail in memory and list it at GET /api/dev/mail. Never in production.
  MAIL_CAPTURE: !isProd && bool(process.env.MAIL_CAPTURE, true),

  // Account security
  // Ordering, posting, proposals and withdrawals need a verified email address.
  EMAIL_VERIFICATION_REQUIRED: bool(process.env.EMAIL_VERIFICATION_REQUIRED, true),
  // Admin routes need a session that passed TOTP two-factor authentication.
  ADMIN_MFA_REQUIRED: bool(process.env.ADMIN_MFA_REQUIRED, isProd),
  LOGIN_MAX_FAILURES: num(process.env.LOGIN_MAX_FAILURES, 8),
  LOGIN_LOCK_MINUTES: num(process.env.LOGIN_LOCK_MINUTES, 15),

  // AI provider for project analysis and planning: "auto" (Claude when a key is set, else rules),
  // "anthropic", or "rules" (no external calls). Any failure falls back to the rules.
  AI_PROVIDER: ["auto", "anthropic", "rules"].includes(process.env.AI_PROVIDER) ? process.env.AI_PROVIDER : "auto",
  AI_TIMEOUT_MS: num(process.env.AI_TIMEOUT_MS, 45000),
  // AI agents (catalog and runs). On unless explicitly turned off.
  AGENTS_ENABLED: process.env.AGENTS_ENABLED !== "false",
  AGENTS_PARALLEL: Math.max(1, num(process.env.AGENTS_PARALLEL, 4)), // agent runs at once on one server
  ANTHROPIC_API_KEY: process.env.ANTHROPIC_API_KEY || "",
  ANTHROPIC_MODEL: process.env.ANTHROPIC_MODEL || "claude-opus-5-5",

  // Site assistant (the help chat on every page). OpenAI-compatible chat providers, tried in order;
  // with no key, or when every provider fails, it answers from the built-in help topics.
  // ASSISTANT_PROVIDERS lists the order ("inception,nvidia"); "rules" never calls a provider.
  ASSISTANT_PROVIDERS: (process.env.ASSISTANT_PROVIDERS || "inception,nvidia").split(",").map((s) => s.trim()).filter(Boolean),
  ASSISTANT_TIMEOUT_MS: num(process.env.ASSISTANT_TIMEOUT_MS, 25000),
  INCEPTION_API_KEY: process.env.INCEPTION_API_KEY || "",
  INCEPTION_MODEL: process.env.INCEPTION_MODEL || "mercury-2",
  INCEPTION_BASE_URL: process.env.INCEPTION_BASE_URL || "https://api.inceptionlabs.ai/v1",
  NVIDIA_API_KEY: process.env.NVIDIA_API_KEY || "",
  NVIDIA_MODEL: process.env.NVIDIA_MODEL || "nvidia/nemotron-3.5-lightning-30b-a3b",
  NVIDIA_BASE_URL: process.env.NVIDIA_BASE_URL || "https://integrate.api.nvidia.com/v1",

  // Malware scanning of every upload: "clamav" (a clamd daemon, see services/malwareScan.js) or
  // "off". Required in production unless DEMO_MODE=true. With scanning on, an upload is refused
  // when clamd can't be reached: nothing is stored unscanned.
  MALWARE_SCAN: ["clamav", "off"].includes(process.env.MALWARE_SCAN) ? process.env.MALWARE_SCAN : "off",
  CLAMAV_HOST: process.env.CLAMAV_HOST || "clamav",
  CLAMAV_PORT: num(process.env.CLAMAV_PORT, 3310),
  CLAMAV_TIMEOUT_MS: num(process.env.CLAMAV_TIMEOUT_MS, 30000),

  // What is running, shown by /api/health (the start scripts set it from git: commit, branch, local edits)
  // Render gives the commit it runs: /api/health then says which version is live
  APP_VERSION: (process.env.APP_VERSION || process.env.RENDER_GIT_COMMIT?.slice(0, 7) || "dev").slice(0, 80),
  // Prometheus metrics at /api/metrics, read with "Authorization: Bearer <METRICS_TOKEN>".
  // Without a token the endpoint is off in production and open in development.
  METRICS_TOKEN: process.env.METRICS_TOKEN || "",

  // Google sign-in (Firebase Auth) – the Firebase project id used to verify ID tokens
  FIREBASE_PROJECT_ID: process.env.FIREBASE_PROJECT_ID || "",
};

export const assertProductionConfig = () => {
  if (!env.isProd) return;
  const missing = [];
  if (!env.JWT_KEY || env.JWT_KEY.length < 32) missing.push("JWT_KEY (32+ chars)");
  if (!process.env.MONGO && !process.env.MONGO_URI) missing.push("MONGO");
  if (env.DEMO_MODE && env.LIVE_PAYMENTS_APPROVED) {
    missing.push("DEMO_MODE and LIVE_PAYMENTS_APPROVED can't both be on (demo data must never meet real money)");
  }
  if (env.EMAIL_VERIFICATION_REQUIRED && !env.SMTP_HOST && !env.BREVO_API_KEY) {
    missing.push("BREVO_API_KEY or SMTP_HOST (email verification and password reset need a mail service; set EMAIL_VERIFICATION_REQUIRED=false only for a closed demo)");
  }
  if (env.ENABLE_MOCK_PAYMENTS && !env.DEMO_MODE) {
    missing.push("ENABLE_MOCK_PAYMENTS must be off in production unless DEMO_MODE=true (test payments would mark orders paid without money)");
  }
  if (env.MALWARE_SCAN !== "clamav" && !env.DEMO_MODE) {
    missing.push("MALWARE_SCAN=clamav (uploads must be scanned in production; run the clamav service: docker compose --profile scan)");
  }
  if (missing.length) {
    throw new Error(`Missing/invalid production configuration: ${missing.join(", ")}`);
  }
};

export default env;
