import mongoose from "mongoose";
const { Schema } = mongoose;

export const ORDER_STATUSES = [
  "pending_payment", // created, waiting for online payment
  "active", // paid (funds held in escrow) or COD accepted – work / shipping in progress
  "delivered", // seller delivered / shipped, waiting for buyer confirmation
  "completed", // buyer confirmed, funds released
  "disputed", // buyer opened a dispute, admin must resolve
  "cancelled", // never paid or cancelled before work started
  "refund_pending", // refund decided, waiting for the money to go back to the buyer
  "refunded", // refund confirmed (provider refund succeeded or an admin recorded the manual refund)
];

export const REFUND_STATUSES = ["requested", "pending", "succeeded", "failed", "manual_required"];

// A buyer's return of some items before completion (prepaid product orders): see services/returns.js
export const RETURN_STATUSES = ["requested", "approved", "refused", "shipped_back", "received", "cancelled"];
export const OPEN_RETURN = ["requested", "approved", "shipped_back"];

const refundFields = {
  status: { type: String, enum: REFUND_STATUSES },
  amount: Number,
  provider: String,
  providerRefundId: String,
  reference: String, // manual refund reference recorded by an admin
  reason: String,
  error: String,
  requestedBy: String,
  requestedAt: Date,
  completedAt: Date,
  completedBy: String,
};

const fileSchema = new Schema({ fileName: String, fileType: String, url: String, size: Number }, { _id: false });

const OrderSchema = new Schema(
  {
    type: { type: String, enum: ["gig", "project", "product"], default: "gig", index: true },
    buyerId: { type: String, required: true, index: true },
    sellerId: { type: String, required: true, index: true },

    // gig orders
    gigId: { type: String, index: true },
    tier: { title: String, deliveryDays: Number, revisions: Number, price: Number },
    requirementsAnswers: [{ question: String, answer: String }],
    // project orders
    projectId: { type: String, index: true },
    proposalId: String,
    // which project seat this hire fills: the supervisor, a team role, or the single freelancer
    seat: { kind: { type: String, enum: ["work", "supervisor"] }, roleId: String },
    // milestone funding: the contract and milestone this order pays for
    contractId: { type: String, index: true },
    milestoneId: String,
    // a visit fee (paid inspection visit) or a quote accepted by the buyer
    bookingId: { type: String, index: true },
    quoteId: { type: String, index: true },
    // product orders
    items: [
      {
        productId: String,
        title: String,
        image: String,
        price: Number,
        qty: { type: Number, min: 1 },
        returnedQty: { type: Number, default: 0, min: 0 }, // units sent back and refunded
        variantId: { type: String, default: null },
        variantLabel: { type: String, default: "" },
      },
    ],
    shippingFee: { type: Number, default: 0 },
    // Product orders: where the parcel is (the seller updates it; see services/shipping.js)
    shipment: {
      status: { type: String, enum: ["", "preparing", "shipped", "in_transit", "out_for_delivery", "delivered", "delivery_failed", "returned_to_sender"], default: "" },
      carrier: { type: String, default: "" },
      trackingNumber: { type: String, default: "" },
      events: { type: [{ _id: false, status: String, at: Date, note: String }], default: [] },
    },
    shippingAddress: {
      fullName: String,
      phone: String,
      email: String,
      address: String,
      city: String,
      state: String,
      country: String,
      zipCode: String,
      notes: String,
    },

    title: { type: String, required: true },
    img: String,
    price: { type: Number, required: true, min: 0 }, // total paid by buyer (DZD)
    currency: { type: String, default: "DZD" },
    platformFee: { type: Number, default: 0 },
    sellerEarning: { type: Number, default: 0 },

    status: { type: String, enum: ORDER_STATUSES, default: "pending_payment", index: true },
    paymentMethod: { type: String, enum: ["chargily", "stripe", "cod", "mock"], required: true },
    paymentStatus: {
      type: String,
      enum: ["unpaid", "held", "released", "refund_pending", "refunded", "cod_pending", "cod_collected"],
      default: "unpaid",
    },
    paymentId: { type: String, index: true },
    // While unpaid, the order holds its budget (projects) or stock (products) until this time
    reservedUntil: { type: Date, index: true },
    // The agreed schedule (from the proposal): it reserves the freelancer's capacity, tentatively
    // while the payment is pending (until reservedUntil), for real once paid
    plan: {
      start: { type: Date, default: null },
      end: { type: Date, default: null },
      weeklyHours: { type: Number, default: null },
    },
    refund: refundFields,
    // Part of the price refunded before the order ended (returned items). The fee split is
    // recomputed on what is left: platformFee + sellerEarning + refundedAmount === price.
    refundedAmount: { type: Number, default: 0, min: 0 },
    partialRefunds: { type: [new Schema({ ...refundFields, key: String })], default: [] },
    returnRequest: {
      status: { type: String, enum: [...RETURN_STATUSES, ""], default: "" },
      items: { type: [{ _id: false, index: Number, qty: Number }], default: [] },
      amount: Number,
      reason: String,
      sellerNote: String,
      trackingNumber: String,
      requestedAt: Date,
      answeredAt: Date,
      shippedAt: Date,
      receivedAt: Date,
    },
    // legacy fields kept for backwards compatibility
    payment_intent: String,
    isCompleted: { type: Boolean, default: false },

    progress: { type: Number, default: 0, min: 0, max: 100 },
    progressNote: String,
    revisionCount: { type: Number, default: 0 },
    lastRevisionAt: Date,
    deliveries: [
      {
        message: String,
        files: [fileSchema],
        createdAt: { type: Date, default: Date.now },
      },
    ],
    dueDate: Date,
    paidAt: Date,
    deliveredAt: Date,
    completedAt: Date,
    cancelledAt: Date,
    dispute: {
      reason: String,
      openedBy: String,
      openedAt: Date,
      resolution: String,
      resolvedAt: Date,
      resolvedBy: String,
    },
    invoiceNumber: { type: String, index: true },
    reviewed: { type: Boolean, default: false },
    // The project supervisor's advice on a delivery or a dispute. Advisory only: the client
    // accepts or asks for changes, and an admin rules on disputes.
    supervisorAdvice: [
      {
        by: String,
        recommendation: { type: String, enum: ["accept", "changes", "release", "refund"] },
        note: { type: String, default: "" },
        at: { type: Date, default: Date.now },
      },
    ],
  },
  { timestamps: true }
);

export default mongoose.model("Order", OrderSchema);
