// Account deletion and personal-data export.
//
// Deletion anonymises the account instead of removing the document: orders,
// payments, the ledger and reviews must stay consistent for accounting, tax and
// dispute purposes, but nothing in them should still identify the person.
import crypto from "node:crypto";
import bcrypt from "bcryptjs";
import User from "../models/user.model.js";
import Gig from "../models/gig.model.js";
import Product from "../models/product.model.js";
import Project from "../models/project.model.js";
import Proposal from "../models/proposal.model.js";
import Order from "../models/order.model.js";
import Review from "../models/review.model.js";
import Message from "../models/message.model.js";
import Notification from "../models/notification.model.js";
import Transaction from "../models/transaction.model.js";
import Withdrawal from "../models/withdrawal.model.js";
import Report from "../models/report.model.js";
import StoredFile from "../models/storedFile.model.js";
import AgentRun from "../models/agentRun.model.js";
import createError from "../utils/createError.js";
import { deletePrivate, erasePhotosOf } from "./storage.js";
import { withTransaction } from "./db.js";
import { sellerChanged } from "./sellerIndex.js";
import { closeConnections } from "./socket.js";

const OPEN_ORDER_STATUSES = ["pending_payment", "active", "delivered", "disputed"];

/** Reasons an account can't be deleted yet (empty when it can). */
export const deletionBlockers = async (userId) => {
  const id = String(userId);
  const [user, openOrders, refunds, withdrawals] = await Promise.all([
    User.findById(id).select("balance pendingBalance role"),
    Order.countDocuments({ $or: [{ buyerId: id }, { sellerId: id }], status: { $in: OPEN_ORDER_STATUSES } }),
    Order.countDocuments({ $or: [{ buyerId: id }, { sellerId: id }], paymentStatus: "refund_pending" }),
    Withdrawal.countDocuments({ userId: id, status: "pending" }),
  ]);
  if (!user) return ["Account not found."];
  const blockers = [];
  if (openOrders) blockers.push(`Orders still in progress: ${openOrders}. Complete or cancel them first.`);
  if (refunds) blockers.push(`${refunds} refund(s) are still being settled.`);
  if (withdrawals) blockers.push("A withdrawal is still being processed.");
  if ((user.balance || 0) > 0 || (user.pendingBalance || 0) > 0) {
    blockers.push("Your wallet still holds money. Withdraw it (or wait for pending earnings) first.");
  }
  // A negative balance is the platform fee of cash-on-delivery orders, repaid from later earnings:
  // deleting the account would wipe out that debt along with the means to recover it.
  if ((user.balance || 0) < 0) {
    blockers.push("Your wallet owes platform fees from cash-on-delivery orders. Settle them before deleting the account.");
  }
  return blockers;
};

/** Anonymise an account. Financial records stay; personal data goes. */
export const deleteAccount = async (userId, { by = "self" } = {}) => {
  const id = String(userId);
  const blockers = await deletionBlockers(id);
  if (blockers.length) throw createError(409, blockers.join(" "), { blockers });

  await withTransaction(async (session) => {
    const user = await User.findById(id).session(session);
    if (!user || user.deletedAt) throw createError(404, "Account not found.");
    const tag = crypto.randomBytes(4).toString("hex");
    await User.updateOne(
      { _id: id },
      {
        $set: {
          fname: "Deleted",
          lname: "user",
          displayName: "",
          username: `deleted_${tag}${id.slice(-6)}`,
          email: `deleted+${id}@deleted.invalid`,
          password: bcrypt.hashSync(crypto.randomBytes(24).toString("hex"), 10),
          hasPassword: false,
          img: "",
          desc: "",
          isSeller: false,
          isOnline: false,
          emailVerified: false,
          savedProjects: [],
          saved: { gigs: [], products: [], users: [] },
          verifiedTrades: [],
          mfa: { enabled: false },
          deletedAt: new Date(),
          deletedBy: by,
        },
        $unset: {
          phone: 1,
          address: 1,
          zipCode: 1,
          timezone: 1,
          dob: 1,
          gender: 1,
          userIdType: 1,
          userIdNumber: 1,
          credentials: 1,
          userIssuedD: 1,
          userExpiredD: 1,
          linkedAccounts: 1,
          userProfile: 1,
          userStore: 1,
          payoutMethod: 1,
          profileTitle: 1,
          userOccupation: 1,
          pendingEmail: 1,
          emailToken: 1,
          resetPasswordTokenHash: 1,
          resetPasswordExpires: 1,
        },
        $inc: { tokenVersion: 1 }, // ends every session
      },
      { session }
    );
    // Listings disappear but stay referenced by past orders
    await Gig.updateMany({ userId: id }, { isActive: false }, { session });
    await Product.updateMany({ userId: id }, { isActive: false }, { session });
    await Project.updateMany({ userId: id, status: "open" }, { status: "closed" }, { session });
    await Proposal.updateMany({ sellerId: id, status: "pending" }, { status: "withdrawn" }, { session });
    await Notification.deleteMany({ userId: id }, { session });
    // what they gave to agents (briefs, tables, documents) served nobody else; one still running finds its run gone
    await AgentRun.deleteMany({ owner: id }, { session });
  });
  closeConnections(id);
  await sellerChanged(id); // out of matching at once

  // Private files that only served this account (credential documents, uploads never attached)
  // are erased. Files shared in messages, deliveries, proposals or a workspace stay with the
  // people they were shared with, as part of their records.
  const own = await StoredFile.find({ ownerId: id, deletedAt: null });
  for (const rec of own) {
    if (rec.bindings.every((b) => b.kind === "credential")) await deletePrivate(rec).catch(() => {});
  }
  await erasePhotosOf(id);
};

/** Everything FreelySlah holds about a user, as JSON (right of access / portability). */
export const exportAccount = async (userId) => {
  const id = String(userId);
  const user = await User.findById(id);
  if (!user) throw createError(404, "Account not found.");
  const [gigs, products, projects, proposals, orders, reviews, messages, notifications, ledger, withdrawals, reports, agentRuns] =
    await Promise.all([
      Gig.find({ userId: id }).lean(),
      Product.find({ userId: id }).lean(),
      Project.find({ userId: id }).lean(),
      Proposal.find({ sellerId: id }).lean(),
      Order.find({ $or: [{ buyerId: id }, { sellerId: id }] }).lean(),
      Review.find({ userId: id }).lean(),
      Message.find({ userId: id }).sort({ createdAt: 1 }).limit(10000).lean(),
      Notification.find({ userId: id }).lean(),
      Transaction.find({ userId: id }).sort({ createdAt: 1 }).lean(),
      Withdrawal.find({ userId: id }).lean(),
      Report.find({ reporterId: id }).lean(),
      AgentRun.find({ owner: id }).sort({ createdAt: 1 }).lean(),
    ]);
  return {
    exportedAt: new Date().toISOString(),
    notice:
      "This file contains the personal data FreelySlah holds about you. Orders and ledger entries are kept after account deletion for accounting obligations, without your name or contact details.",
    profile: user.toJSON(),
    gigs,
    products,
    projects,
    proposals,
    orders,
    reviewsWritten: reviews,
    messagesSent: messages,
    notifications,
    ledger,
    withdrawals,
    reportsFiled: reports,
    agentRuns,
  };
};
