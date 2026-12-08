import Payment from "../models/payment.model.js";
import Order from "../models/order.model.js";
import createError from "../utils/createError.js";
import { asyncHandler, assertId } from "../utils/helpers.js";
import env from "../config/env.js";
import { availableProviders, chargily, stripe } from "../services/payments/index.js";
import { markPaymentFailed, markPaymentPaid, syncPayment } from "../services/orders.js";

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
  const result =
    req.body?.outcome === "fail"
      ? await markPaymentFailed(payment._id, "failed")
      : await markPaymentPaid(payment._id);
  res.json(result);
});

// ---------- Webhooks (raw body) ----------
export const chargilyWebhook = asyncHandler(async (req, res) => {
  if (!chargily.enabled()) return res.sendStatus(404);
  const raw = req.body; // Buffer
  if (!chargily.verifyWebhook(raw, req.get("signature"))) return res.status(403).send("Invalid signature");
  const body = JSON.parse(raw.toString("utf8"));
  const { providerRef, status, paymentId } = chargily.parseWebhook(body);
  const payment = paymentId
    ? await Payment.findById(paymentId)
    : await Payment.findOne({ providerRef, provider: "chargily" });
  if (!payment) return res.sendStatus(200);
  if (status === "paid") await markPaymentPaid(payment._id);
  else if (["failed", "canceled", "expired"].includes(status)) await markPaymentFailed(payment._id, status);
  res.sendStatus(200);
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
  if (paymentId) {
    if (["checkout.session.completed", "checkout.session.async_payment_succeeded"].includes(event.type) && session.payment_status === "paid") {
      await markPaymentPaid(paymentId, { providerPaymentId: session.payment_intent });
    } else if (["checkout.session.expired", "checkout.session.async_payment_failed"].includes(event.type)) {
      await markPaymentFailed(paymentId, event.type.endsWith("expired") ? "expired" : "failed");
    }
  }
  res.json({ received: true });
});
