import nodemailer from "nodemailer";
import env from "../config/env.js";
import { log } from "./log.js";
import { redactText } from "./redact.js";

let transporter;
const getTransporter = () => {
  if (!env.SMTP_HOST) return null;
  if (!transporter) {
    transporter = nodemailer.createTransport({
      host: env.SMTP_HOST,
      port: env.SMTP_PORT,
      secure: env.SMTP_SECURE,
      auth: env.SMTP_USER ? { user: env.SMTP_USER, pass: env.SMTP_PASS } : undefined,
    });
  }
  return transporter;
};

export const mailEnabled = () => !!env.SMTP_HOST;

const escapeHtml = (s = "") =>
  String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

export const layout = (title, bodyHtml) => `
<div style="font-family:Arial,Helvetica,sans-serif;max-width:560px;margin:auto;padding:24px;color:#222">
  <h2 style="color:#0E9F6E;margin:0 0 16px">FreelySlah</h2>
  <h3 style="margin:0 0 12px">${escapeHtml(title)}</h3>
  ${bodyHtml}
  <p style="color:#888;font-size:12px;margin-top:32px">You received this email because you have an account on FreelySlah.</p>
</div>`;

// Development mail capture: the last messages are kept in memory and listed at
// GET /api/dev/mail (never in production). Lets the browser tests and a
// developer follow verification links without an SMTP account.
const OUTBOX_SIZE = 100;
const outbox = [];
export const capturedMail = () => outbox;
export const clearCapturedMail = () => outbox.splice(0);
const capture = (msg) => {
  if (!env.MAIL_CAPTURE) return;
  outbox.unshift({ ...msg, at: new Date().toISOString() });
  outbox.length = Math.min(outbox.length, OUTBOX_SIZE);
};

/**
 * Send an email. Without SMTP configured the message is logged (and captured in
 * development) instead, so flows like "forgot password" stay testable. Never throws.
 */
export const sendMail = async ({ to, subject, html, text, replyTo }) => {
  capture({ to, subject, text });
  const t = getTransporter();
  if (!t) {
    // Links in the body carry reset and verification tokens: the log shows the message with
    // them redacted (the full text is in the development outbox, GET /api/dev/mail).
    log.info("mail not sent (no SMTP configured)", { subject, body: env.isProd ? undefined : redactText(text || "") });
    return { delivered: false };
  }
  try {
    await t.sendMail({ from: env.MAIL_FROM, to, subject, html, text, replyTo });
    return { delivered: true };
  } catch (err) {
    log.error("mail failed", { subject, err });
    return { delivered: false, error: err.message };
  }
};

export { escapeHtml };
