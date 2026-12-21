import Stripe from "stripe";
import env from "../../config/env.js";

// Stripe Checkout for international cards. Prices are stored in DZD and converted.
let client;
const stripe = () => {
  if (!client) client = new Stripe(env.STRIPE_SECRET_KEY);
  return client;
};

export const enabled = () => !!env.STRIPE_SECRET_KEY;
/** Tests replace the Stripe client with a stand-in. */
export const useClient = (c) => {
  client = c;
};

const ZERO_DECIMAL = new Set(["jpy", "krw", "vnd", "clp", "xof", "xaf"]);
export const convert = (dzd) => {
  const major = Number(dzd) / env.STRIPE_DZD_RATE;
  const factor = ZERO_DECIMAL.has(env.STRIPE_CURRENCY) ? 1 : 100;
  return Math.max(50, Math.round(major * factor)); // Stripe minimum charge ≈ 0.50
};

export const createCheckout = async ({ payment, description, successUrl, failureUrl, expiresAt }) => {
  const unitAmount = convert(payment.amount);
  const session = await stripe().checkout.sessions.create({
    mode: "payment",
    line_items: [
      {
        quantity: 1,
        price_data: {
          currency: env.STRIPE_CURRENCY,
          unit_amount: unitAmount,
          product_data: { name: (description || "FreelySlah order").slice(0, 250) },
        },
      },
    ],
    success_url: successUrl,
    cancel_url: failureUrl,
    // Stripe accepts 30 minutes to 24 hours
    ...(expiresAt ? { expires_at: Math.floor(Math.max(expiresAt.getTime(), Date.now() + 31 * 60000) / 1000) } : {}),
    metadata: { paymentId: String(payment._id) },
    payment_intent_data: { metadata: { paymentId: String(payment._id) } },
  });
  return {
    providerRef: session.id,
    checkoutUrl: session.url,
    chargedAmount: unitAmount,
    chargedCurrency: env.STRIPE_CURRENCY.toUpperCase(),
  };
};

export const fetchStatus = async (providerRef) => {
  const s = await stripe().checkout.sessions.retrieve(providerRef);
  let status = "pending";
  if (s.payment_status === "paid") status = "paid";
  else if (s.status === "expired") status = "expired";
  return {
    status,
    providerPaymentId: s.payment_intent,
    amount: s.amount_total,
    currency: String(s.currency || "").toUpperCase(),
    raw: { id: s.id, status: s.status, payment_status: s.payment_status },
  };
};

export const constructEvent = (rawBody, signature) =>
  stripe().webhooks.constructEvent(rawBody, signature, env.STRIPE_WEBHOOK_SECRET);

export const expireCheckout = async (sessionId) => stripe().checkout.sessions.expire(sessionId);

/**
 * DZD to the provider's minor units for a refund, at the rate the payment was really charged at.
 * Not convert(): the 0.50 checkout minimum must not inflate a small refund.
 */
export const refundAmount = (payment, amountDzd) => {
  const charged = Number(payment?.chargedAmount);
  const total = Number(payment?.amount);
  if (charged > 0 && total > 0) return Math.max(1, Math.round((Number(amountDzd) * charged) / total));
  const factor = ZERO_DECIMAL.has(env.STRIPE_CURRENCY) ? 1 : 100;
  return Math.max(1, Math.round((Number(amountDzd) / env.STRIPE_DZD_RATE) * factor));
};

/**
 * Refund (part of) a payment. A partial refund never asks for more than is left on the charge,
 * so rounding over several partial refunds can't make the last one fail.
 * The idempotency key makes a retried refund safe.
 */
export const refund = async (payment, amountDzd, idempotencyKey) => {
  const intentId = payment?.providerPaymentId;
  if (!intentId) throw new Error("No Stripe payment intent recorded for this payment.");
  let amount;
  if (amountDzd) {
    const intent = await stripe().paymentIntents.retrieve(intentId, { expand: ["latest_charge"] });
    const charge = intent.latest_charge && typeof intent.latest_charge === "object" ? intent.latest_charge : null;
    const received = charge?.amount_captured ?? intent.amount_received ?? intent.amount;
    const left = received - (charge?.amount_refunded ?? 0);
    amount = Math.min(refundAmount(payment, amountDzd), left);
    if (!(amount > 0)) throw new Error("Nothing is left to refund on this Stripe payment.");
  }
  return stripe().refunds.create(
    { payment_intent: intentId, ...(amount ? { amount } : {}) },
    idempotencyKey ? { idempotencyKey } : undefined
  );
};

export const retrieveRefund = async (refundId) => stripe().refunds.retrieve(refundId);
