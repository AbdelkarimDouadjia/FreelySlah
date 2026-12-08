import mongoose from "mongoose";

const PaymentSchema = new mongoose.Schema(
  {
    buyerId: { type: String, required: true, index: true },
    orderIds: [{ type: String }],
    provider: { type: String, enum: ["chargily", "stripe", "cod", "mock"], required: true },
    amount: { type: Number, required: true }, // DZD
    currency: { type: String, default: "DZD" },
    chargedAmount: Number, // in the provider currency (e.g. EUR cents for Stripe)
    chargedCurrency: String,
    providerRef: { type: String, index: true }, // Chargily checkout id / Stripe session id
    providerPaymentId: String, // Stripe payment_intent
    checkoutUrl: String,
    status: {
      type: String,
      enum: ["pending", "paid", "failed", "canceled", "expired", "refunded"],
      default: "pending",
      index: true,
    },
    paidAt: Date,
    raw: { type: mongoose.Schema.Types.Mixed, select: false },
  },
  { timestamps: true }
);

export default mongoose.model("Payment", PaymentSchema);
