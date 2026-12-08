import crypto from "node:crypto";
import env from "../../config/env.js";

// Chargily Pay V2 – Algerian EDAHABIA / CIB payments in DZD.
// Docs: https://dev.chargily.com/pay-v2/introduction
const baseUrl = () =>
  env.CHARGILY_MODE === "live" ? "https://pay.chargily.net/api/v2" : "https://pay.chargily.net/test/api/v2";

export const enabled = () => !!env.CHARGILY_SECRET_KEY;

const call = async (method, path, body) => {
  const res = await fetch(`${baseUrl()}${path}`, {
    method,
    headers: {
      Authorization: `Bearer ${env.CHARGILY_SECRET_KEY}`,
      "Content-Type": "application/json",
      Accept: "application/json",
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const msg = data?.message || `Chargily error (${res.status})`;
    const err = new Error(msg);
    err.status = 502;
    throw err;
  }
  return data;
};

export const createCheckout = async ({ payment, description, successUrl, failureUrl, webhookUrl, locale = "en" }) => {
  // Chargily expects an integer amount in DZD (minimum 50 DZD).
  const amount = Math.max(50, Math.round(payment.amount));
  const data = await call("POST", "/checkouts", {
    amount,
    currency: "dzd",
    success_url: successUrl,
    failure_url: failureUrl,
    webhook_endpoint: webhookUrl,
    description: description?.slice(0, 250),
    locale,
    metadata: { paymentId: String(payment._id) },
  });
  return { providerRef: data.id, checkoutUrl: data.checkout_url, chargedAmount: amount, chargedCurrency: "DZD" };
};

/** Returns { status: "paid" | "pending" | "processing" | "failed" | "canceled", amount, currency } */
export const fetchStatus = async (providerRef) => {
  const data = await call("GET", `/checkouts/${encodeURIComponent(providerRef)}`);
  return { status: data.status, amount: data.amount, currency: String(data.currency || "").toUpperCase(), raw: data };
};

/**
 * Close a checkout so it can no longer be paid (POST /checkouts/{id}/expire, as in Chargily's
 * official SDK). Chargily Pay has no refund API: refunds of Chargily payments are done by an
 * admin outside the platform and recorded in FreelySlah (see docs/PAYMENTS.md).
 */
export const expireCheckout = async (providerRef) => call("POST", `/checkouts/${encodeURIComponent(providerRef)}/expire`);

export const verifyWebhook = (rawBody, signature) => {
  if (!signature || !rawBody) return false;
  const computed = crypto.createHmac("sha256", env.CHARGILY_SECRET_KEY).update(rawBody).digest("hex");
  const a = Buffer.from(computed);
  const b = Buffer.from(String(signature));
  return a.length === b.length && crypto.timingSafeEqual(a, b);
};

/** Parse a verified webhook body into { providerRef, status, paymentId }. */
export const parseWebhook = (body) => {
  const data = body?.data || {};
  const map = { "checkout.paid": "paid", "checkout.failed": "failed", "checkout.canceled": "canceled", "checkout.expired": "expired" };
  return {
    eventId: body?.id,
    type: body?.type,
    providerRef: data.id,
    status: map[body?.type] || data.status,
    paymentId: data.metadata?.paymentId,
    amount: data.amount,
    currency: String(data.currency || "").toUpperCase(),
  };
};
