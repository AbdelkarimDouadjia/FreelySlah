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
  },
  { timestamps: true }
);
interestSchema.index({ projectId: 1, roleId: 1, freelancerId: 1 }, { unique: true });

/**
 * A team the client proposes from interested freelancers. Confirmed only once every member accepts;
 * declined as soon as one says no; cancelled when a member withdraws or the client replaces it.
 * Confirming hires nobody and moves no money: members then send proposals, hired the usual way.
 */
const draftSchema = new mongoose.Schema(
  {
    projectId: { type: String, required: true, index: true },
    createdBy: { type: String, required: true },
    members: [
      {
        _id: false,
        roleId: { type: String, required: true },
        freelancerId: { type: String, required: true },
        price: { type: Number, required: true },
        response: { type: String, enum: ["pending", "accepted", "declined"], default: "pending" },
        respondedAt: Date,
        proposalId: { type: String, default: null },
      },
    ],
    status: { type: String, enum: ["proposed", "confirmed", "declined", "cancelled"], default: "proposed", index: true },
    reason: { type: String, default: "" },
    confirmedAt: Date,
  },
  { timestamps: true }
);

export const TeamInterest = mongoose.model("TeamInterest", interestSchema);
export const TeamDraft = mongoose.model("TeamDraft", draftSchema);
