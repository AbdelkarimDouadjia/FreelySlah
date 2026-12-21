import mongoose from "mongoose";

const { Schema } = mongoose;

/**
 * One milestone of a contract. Money never lives here: funding a milestone
 * creates an Order (escrow, refunds, ledger, reconciliation all work on orders),
 * and the milestone's state is derived from that order. A milestone without an
 * order is a draft; `cancelled` is the only state stored on the milestone itself.
 */
const milestoneSchema = new Schema(
  {
    title: { type: String, required: true, trim: true, maxlength: 160 },
    scope: { type: String, default: "", maxlength: 4000 },
    deliverable: { type: String, default: "", maxlength: 1000 }, // what the freelancer hands over
    amount: { type: Number, required: true, min: 0 },
    dueDate: Date,
    orderId: { type: String, default: null }, // current funding order
    cancelled: { type: Boolean, default: false },
    cancelledAt: Date,
    // A client asking to cancel a funded milestone: the freelancer agrees (refund) or declines (dispute)
    cancelRequest: {
      by: String,
      reason: String,
      at: Date,
      declinedAt: Date,
    },
  },
  { _id: true, timestamps: true }
);

/** A proposed change to the milestone plan; applies only when the other party accepts it. */
const amendmentSchema = new Schema(
  {
    proposedBy: { type: String, required: true },
    note: { type: String, default: "", maxlength: 2000 },
    add: [
      {
        title: String,
        scope: String,
        deliverable: String,
        amount: Number,
        dueDate: Date,
      },
    ],
    edit: [
      {
        milestoneId: String,
        title: String,
        scope: String,
        deliverable: String,
        amount: Number,
        dueDate: Date,
      },
    ],
    cancel: [String], // draft milestone ids
    amountBefore: Number,
    amountAfter: Number,
    status: { type: String, enum: ["proposed", "accepted", "rejected", "withdrawn"], default: "proposed" },
    decidedBy: String,
    decidedAt: Date,
    reason: String, // why it was rejected (or refused by the budget check)
  },
  { _id: true, timestamps: true }
);

export const CONTRACT_STATUSES = ["pending", "active", "completed", "ended", "cancelled"];

/**
 * A fixed-price agreement between the client and one freelancer (or the
 * supervisor) for one project seat, split into milestones.
 * - pending: the first milestone's payment hasn't arrived; the seat isn't taken yet
 * - active: work under way; further milestones are funded one by one
 * - completed: every milestone was accepted and paid out
 * - ended: closed early (some milestones paid, the rest cancelled); the seat is free again
 * - cancelled: the first payment never arrived
 * The whole agreed `amount` counts against the project budget while the contract is
 * pending or active, so unfunded milestones can't be spent on other hires.
 */
const contractSchema = new Schema(
  {
    projectId: { type: String, required: true, index: true },
    proposalId: { type: String, index: true },
    clientId: { type: String, required: true, index: true },
    freelancerId: { type: String, required: true, index: true },
    seat: { kind: { type: String, enum: ["work", "supervisor"], required: true }, roleId: String },
    title: { type: String, required: true },
    amount: { type: Number, required: true, min: 0 }, // sum of non-cancelled milestones
    status: { type: String, enum: CONTRACT_STATUSES, default: "pending", index: true },
    milestones: { type: [milestoneSchema], default: [] },
    amendments: { type: [amendmentSchema], default: [] },
    paymentMethod: String,
    // The agreed schedule (from the proposal): it reserves the freelancer's capacity, tentatively
    // while the payment is pending (until reservedUntil), for real once paid
    plan: {
      start: { type: Date, default: null },
      end: { type: Date, default: null },
      weeklyHours: { type: Number, default: null },
    },
    startedAt: Date,
    closedAt: Date,
    closedBy: String,
    closeReason: String,
    rev: { type: Number, default: 0 }, // bumped by every change (optimistic locking)
  },
  { timestamps: true }
);
contractSchema.index({ projectId: 1, status: 1 });

export default mongoose.model("Contract", contractSchema);
