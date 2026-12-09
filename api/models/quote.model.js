import mongoose from "mongoose";
const { Schema } = mongoose;

/**
 * A priced offer from a seller to one client, usually after an inspection visit or an appointment.
 * Revising a quote sends a new version and supersedes the old one; only one version is open at a
 * time. Accepting creates an ordinary escrow order for `price`.
 *
 * sent ──buyer accepts──▶ accepted ──paid──▶ paid
 *  │                        └─ payment abandoned ─▶ sent again (or expired)
 *  ├─▶ declined (buyer) │ withdrawn (seller) │ superseded (new version) │ expired (validUntil)
 */
const QuoteSchema = new Schema(
  {
    gigId: { type: String, required: true, index: true },
    sellerId: { type: String, required: true, index: true },
    buyerId: { type: String, required: true, index: true },
    bookingId: { type: String, default: null, index: true },
    thread: { type: String, required: true }, // the first version's id, shared by all versions
    version: { type: Number, default: 1 },
    items: {
      type: [{ _id: false, label: { type: String, required: true, maxlength: 200 }, amount: { type: Number, required: true, min: 0 } }],
      validate: [(v) => v.length > 0 && v.length <= 30, "A quote has 1 to 30 lines."],
    },
    subtotal: { type: Number, required: true },
    visitCredit: { type: Number, default: 0 }, // the visit fee already paid, deducted
    price: { type: Number, required: true, min: 1 },
    deliveryDays: { type: Number, required: true, min: 1, max: 365 },
    validUntil: { type: Date, required: true },
    note: { type: String, default: "", maxlength: 2000 },
    status: {
      type: String,
      enum: ["sent", "accepted", "paid", "declined", "withdrawn", "superseded", "expired"],
      default: "sent",
      index: true,
    },
    orderId: { type: String, default: null },
    reason: { type: String, default: "", maxlength: 500 },
    answeredAt: { type: Date, default: null },
  },
  { timestamps: true }
);

// One open version per thread
QuoteSchema.index({ thread: 1, version: 1 });
QuoteSchema.index({ thread: 1 }, { name: "one_open_version", unique: true, partialFilterExpression: { status: { $in: ["sent", "accepted"] } } });

export default mongoose.model("Quote", QuoteSchema);
