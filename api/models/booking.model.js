import mongoose from "mongoose";
const { Schema } = mongoose;

/**
 * A time booked with a seller for one of their services. Times are stored in UTC.
 *
 * requested --seller confirms--> confirmed --after the start--> completed | no_show
 *     |                              |
 *     +--> declined | expired        +--> cancelled (either side; late when < 24 h before)
 *     +--> cancelled (by the client)
 *
 * Either side may propose another time for a requested or confirmed booking; the other side
 * accepts (the booking moves) or rejects it (nothing changes). While a booking is requested and
 * not expired, or confirmed, its slot (and a proposed new slot) is taken.
 */
const changeSchema = new Schema(
  {
    start: Date,
    end: Date,
    by: String, // "buyer" | "seller"
    at: Date,
  },
  { _id: false }
);

const BookingSchema = new Schema(
  {
    gigId: { type: String, required: true, index: true },
    sellerId: { type: String, required: true, index: true },
    buyerId: { type: String, required: true, index: true },
    kind: { type: String, enum: ["appointment", "visit"], default: "appointment" },
    start: { type: Date, required: true },
    end: { type: Date, required: true },
    durationMin: { type: Number, required: true },
    where: {
      mode: { type: String, enum: ["remote", "onsite"], default: "remote" },
      wilaya: { type: String, default: "" },
      note: { type: String, default: "", maxlength: 500 }, // address details, shared with the seller only
    },
    note: { type: String, default: "", maxlength: 1000 },
    status: {
      type: String,
      enum: ["requested", "confirmed", "declined", "cancelled", "expired", "completed", "no_show"],
      default: "requested",
      index: true,
    },
    expiresAt: { type: Date, default: null }, // a request nobody answers frees the slot then
    pendingChange: { type: changeSchema, default: null },
    // Paid inspection visit: the fee is an escrow order. none: free appointment; pending: not paid
    // yet (the request holds the time only until the payment window closes); paid: held in escrow;
    // refunded / released: settled from the outcome (see services/bookingHooks.js)
    fee: { type: Number, default: 0 },
    orderId: { type: String, default: null, index: true },
    payment: { type: String, enum: ["none", "pending", "paid", "refunded", "released"], default: "none" },
    settled: { type: Boolean, default: false },
    agreedAt: { type: Date, default: null }, // when the current time was confirmed or agreed
    remindedAt: { type: Date, default: null }, // both sides were reminded of the current time
    quoteSeq: { type: Number, default: 0 }, // bumped by quote creation: one open quote per appointment
    cancelledBy: { type: String, default: "" },
    lateCancel: { type: Boolean, default: false },
    reason: { type: String, default: "", maxlength: 500 },
    absent: { type: String, default: "" }, // no_show: "buyer" | "seller" (who did not come)
    history: {
      type: [{ _id: false, at: Date, by: String, action: String, start: Date }],
      default: [],
    },
  },
  { timestamps: true }
);

BookingSchema.index({ sellerId: 1, status: 1, start: 1 });
BookingSchema.index({ status: 1, start: 1 }); // reminders

export default mongoose.model("Booking", BookingSchema);
