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
      // review = the provider reported something we didn't expect (wrong amount, currency or
      // reference); an admin must check it before anything is activated
      enum: ["pending", "paid", "failed", "canceled", "expired", "refunded", "review"],
      default: "pending",
      index: true,
    },
    paidAt: Date,
    // Set in the same transaction that activates the orders. A paid payment without it was
    // interrupted and is resumed by recoverPayments().
    fulfilledAt: Date,
    reviewReason: String,
    // Paid after its orders were cancelled or expired: the money must go back to the buyer
    needsRefund: { type: Boolean, default: false, index: true },
    raw: { type: mongoose.Schema.Types.Mixed, select: false },
  },
  { timestamps: true }
);

export default mongoose.model("Payment", PaymentSchema);
