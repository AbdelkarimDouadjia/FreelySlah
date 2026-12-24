import Payment from "../models/payment.model.js";
import Order from "../models/order.model.js";
import createError from "../utils/createError.js";
import { asyncHandler, assertId } from "../utils/helpers.js";
import env from "../config/env.js";
import { availableProviders, chargily, stripe } from "../services/payments/index.js";
import WebhookEvent from "../models/webhookEvent.model.js";
import { markPaymentFailed, markPaymentPaid, markPaymentReview, paymentMismatch, syncPayment } from "../services/orders.js";

export const getProviders = (req, res) => {
  res.json({
    currency: env.CURRENCY,
    platformFeePercent: env.PLATFORM_FEE_PERCENT,
    services: availableProviders({ forProducts: false }),
    products: availableProviders({ forProducts: true }),
  });
};

const loadOwn = async (req) => {
  assertId(req.params.id, "Payment");
  const payment = await Payment.findById(req.params.id);
  if (!payment) throw createError(404, "Payment not found");
  if (payment.buyerId !== req.userId && !req.isAdmin) throw createError(403, "Not allowed");
  return payment;
};

// GET /payments/:id – status (re-checks the provider when still pending)
export const getPayment = asyncHandler(async (req, res) => {
  let payment = await loadOwn(req);
  if (payment.status === "pending") {
    try {
      payment = await syncPayment(payment);
    } catch (err) {
      console.warn("[payments] status check failed:", err.message);
    }
  }
  const orders = await Order.find({ _id: { $in: payment.orderIds } }).select(
    "title price status paymentStatus paymentMethod type invoiceNumber"
  );
  res.json({ payment, orders });
});

// POST /payments/:id/mock { outcome: "success" | "fail" } – development/demo only
export const mockPay = asyncHandler(async (req, res) => {
  if (!env.ENABLE_MOCK_PAYMENTS) throw createError(404, "Not found");
  const payment = await loadOwn(req);
  if (payment.provider !== "mock") throw createError(400, "Not a simulated payment.");
  if (payment.status !== "pending") return res.json(payment); // closed or already paid
  const result =
    req.body?.outcome === "fail"
      ? await markPaymentFailed(payment._id, "failed")
      : await markPaymentPaid(payment._id);
  res.json(result);
});

// ---------- Webhooks (raw body) ----------
const LEASE_MS = 2 * 60000;

/**
 * Process each provider event once, and recover from crashes.
 * The event is stored as "processing" with a short lease before its business logic runs:
 * - processed already → acknowledged as a duplicate, nothing runs again;
 * - failed, or processing with an expired lease (the process died) → taken over and run again;
 * - processing with a live lease (another request is on it) → 409, the provider retries later.
 * The business logic itself is idempotent (conditional updates in one transaction), so running an
 * interrupted event again can't double anything.
 */
const once = async (provider, eventId, type, handler) => {
  if (!eventId) return { outcome: await handler() };
  const key = { provider, eventId: String(eventId) };
  const lease = () => new Date(Date.now() + LEASE_MS);
  let claimed = false;
  try {
    await WebhookEvent.create({ ...key, type, status: "processing", lockedUntil: lease() });
    claimed = true;
  } catch (err) {
    if (err?.code !== 11000) throw err;
    const taken = await WebhookEvent.findOneAndUpdate(
      { ...key, $or: [{ status: "failed" }, { status: "processing", lockedUntil: { $lt: new Date() } }] },
      { status: "processing", lockedUntil: lease(), $inc: { attempts: 1 } },
      { returnDocument: "after" }
    );
    if (taken) claimed = true;
    else {
      const existing = await WebhookEvent.findOne(key).lean();
      if (existing?.status === "processed") return { duplicate: true };
      throw createError(409, "This event is being processed. Retry later.");
    }
  }
  if (!claimed) return { duplicate: true };
  try {
    const outcome = await handler();
    await WebhookEvent.updateOne(key, { status: "processed", outcome: String(outcome || "ok"), lockedUntil: null });
    return { outcome };
  } catch (err) {
    await WebhookEvent.updateOne(key, { status: "failed", lastError: String(err.message).slice(0, 500), lockedUntil: null });
    throw err;
  }
};

export const chargilyWebhook = asyncHandler(async (req, res) => {
  if (!chargily.enabled()) return res.sendStatus(404);
  const raw = req.body; // Buffer
  if (!Buffer.isBuffer(raw) || !chargily.verifyWebhook(raw, req.get("signature"))) return res.status(403).send("Invalid signature");
  const body = JSON.parse(raw.toString("utf8"));
  const evt = chargily.parseWebhook(body);
  const result = await once("chargily", evt.eventId, evt.type, async () => {
    const payment = evt.paymentId
      ? await Payment.findOne({ _id: evt.paymentId, provider: "chargily" }).catch(() => null)
      : await Payment.findOne({ providerRef: evt.providerRef, provider: "chargily" });
    if (!payment) return "unknown payment";
    if (evt.status === "paid") {
      const mismatch = paymentMismatch(payment, { amount: evt.amount, currency: evt.currency, providerRef: evt.providerRef });
      if (mismatch) return (await markPaymentReview(payment._id, mismatch)).status;
      return (await markPaymentPaid(payment._id, {}, { fromProvider: true })).status;
    }
    if (["failed", "canceled", "expired"].includes(evt.status)) return (await markPaymentFailed(payment._id, evt.status)).status;
    return "ignored";
  });
  res.status(200).json({ received: true, ...result });
});

export const stripeWebhook = asyncHandler(async (req, res) => {
  if (!stripe.enabled() || !env.STRIPE_WEBHOOK_SECRET) return res.sendStatus(404);
  let event;
  try {
    event = stripe.constructEvent(req.body, req.get("stripe-signature"));
  } catch (err) {
    return res.status(400).send(`Webhook Error: ${err.message}`);
  }
  const session = event.data?.object || {};
  const paymentId = session.metadata?.paymentId;
  const result = await once("stripe", event.id, event.type, async () => {
    if (!paymentId) return "no payment id";
    const payment = await Payment.findOne({ _id: paymentId, provider: "stripe" }).catch(() => null);
    if (!payment) return "unknown payment";
    if (["checkout.session.completed", "checkout.session.async_payment_succeeded"].includes(event.type) && session.payment_status === "paid") {
      const mismatch = paymentMismatch(payment, { amount: session.amount_total, currency: session.currency, providerRef: session.id });
      if (mismatch) return (await markPaymentReview(payment._id, mismatch)).status;
      return (await markPaymentPaid(payment._id, { providerPaymentId: session.payment_intent }, { fromProvider: true })).status;
    }
    if (["checkout.session.expired", "checkout.session.async_payment_failed"].includes(event.type)) {
      return (await markPaymentFailed(payment._id, event.type.endsWith("expired") ? "expired" : "failed")).status;
    }
    return "ignored";
  });
  res.json({ received: true, ...result });
});
