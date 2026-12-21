import mongoose from "mongoose";

const planSchema = {
  startDate: { type: Date, default: null },
  durationDays: { type: Number, default: null, min: 1, max: 730 },
  weeklyHours: { type: Number, default: null, min: 1, max: 80 },
};

/**
 * A freelancer saying "I'd take this role" before any proposal: an indicative price, their schedule
 * and a short pitch. Not binding, not a bid: the client can build a team from interests, and each
 * member then sends a real proposal.
 */
const interestSchema = new mongoose.Schema(
  {
    projectId: { type: String, required: true, index: true },
    roleId: { type: String, required: true },
    freelancerId: { type: String, required: true, index: true },
    status: { type: String, enum: ["interested", "withdrawn"], default: "interested", index: true },
    price: { type: Number, required: true, min: 1 },
    plan: planSchema,
    note: { type: String, required: true, minlength: 20, maxlength: 2000 },
    // Bumped on every change, so a team can tell which terms its member agreed to
    rev: { type: Number, default: 0 },
  },
  { timestamps: true }
);
interestSchema.index({ projectId: 1, roleId: 1, freelancerId: 1 }, { unique: true });

/**
 * A team the client proposes from interested freelancers. Confirmed only once every member accepts;
 * declined as soon as one says no; cancelled when a member withdraws or the client replaces it.
 * Confirming hires nobody and moves no money: members then send proposals, hired the usual way.
 */
const termsSchema = {
  price: { type: Number, required: true },
  plan: planSchema,
  note: { type: String, default: "" },
};
const memberSchema = new mongoose.Schema(
  {
    roleId: { type: String, required: true },
    freelancerId: { type: String, required: true },
    price: { type: Number, required: true }, // = terms.price, kept for older readers
    // The terms this member's place in the team stands on: a snapshot of their interest
    terms: termsSchema,
    interestRev: { type: Number, default: 0 },
    response: { type: String, enum: ["pending", "accepted", "declined"], default: "pending" },
    acceptedVersion: { type: Number, default: 0 }, // the team version they said yes to
    respondedAt: Date,
    proposalId: { type: String, default: null },
  },
  { _id: false }
);
const draftSchema = new mongoose.Schema(
  {
    projectId: { type: String, required: true, index: true },
    createdBy: { type: String, required: true },
    members: [memberSchema],
    status: { type: String, enum: ["proposed", "confirmed", "declined", "cancelled"], default: "proposed", index: true },
    // Proposed or confirmed. At most one active team per project (unique index below).
    active: { type: Boolean, default: true },
    // Every material change to a member's terms makes a new version; the client and every member
    // confirm the version they saw. Earlier versions are kept as they were.
    version: { type: Number, default: 1 },
    clientVersion: { type: Number, default: 1 },
    history: [
      {
        _id: false,
        version: Number,
        at: Date,
        reason: String,
        members: [{ _id: false, roleId: String, freelancerId: String, terms: termsSchema, response: String }],
      },
    ],
    reason: { type: String, default: "" },
    confirmedAt: Date,
  },
  { timestamps: true }
);
draftSchema.index({ projectId: 1 }, { unique: true, partialFilterExpression: { active: true }, name: "one_active_team" });

export const TeamInterest = mongoose.model("TeamInterest", interestSchema);
export const TeamDraft = mongoose.model("TeamDraft", draftSchema);
