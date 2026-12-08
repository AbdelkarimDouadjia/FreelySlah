import nodemailer from "nodemailer";
import env from "../config/env.js";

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

/**
 * Send an email. Without SMTP configured the message is logged instead, so flows like
 * "forgot password" stay testable in development. Never throws.
 */
export const sendMail = async ({ to, subject, html, text, replyTo }) => {
  const t = getTransporter();
  if (!t) {
    if (!env.isTest) console.log(`[mail:dev] to=${to} subject="${subject}"\n${text || html}`);
    return { delivered: false };
  }
  try {
    await t.sendMail({ from: env.MAIL_FROM, to, subject, html, text, replyTo });
    return { delivered: true };
  } catch (err) {
    console.error("[mail] failed:", err.message);
    return { delivered: false, error: err.message };
  }
};

export { escapeHtml };
