import mongoose from "mongoose";
import createError from "../utils/createError.js";
import User from "../models/user.model.js";
import Transaction from "../models/transaction.model.js";

/**
 * Post one ledger entry and update the cached balance, inside the caller's transaction.
 * A debit fails with 400 when the balance is too low. A repeated `key` fails with a duplicate
 * key error, so callers can't double-post. `allowNegative` lets a debit take the balance below zero
 * (fees owed on cash-on-delivery orders: the seller then pays them out of later earnings).
 */
export const postEntry = async ({ userId, amount, type, key, orderId, withdrawalId, description }, session = null, { allowNegative = false } = {}) => {
  amount = Math.round(Number(amount));
  if (!Number.isInteger(amount) || amount === 0) throw createError(400, "Invalid amount.");
  const [entry] = await Transaction.create(
    [{ userId: String(userId), type, amount, key, orderId, withdrawalId, description }],
    { session }
  );
  const user = await User.findOneAndUpdate(
    { _id: userId, ...(amount < 0 && !allowNegative ? { balance: { $gte: -amount } } : {}) },
    { $inc: { balance: amount, ...(type === "earning" ? { totalEarned: amount } : {}) } },
    { returnDocument: "after", session }
  );
  if (!user) {
    if (!session) await Transaction.deleteOne({ _id: entry._id });
    throw createError(400, amount < 0 ? "Insufficient balance." : "User not found.");
  }
  await Transaction.updateOne({ _id: entry._id }, { balanceAfter: user.balance }, { session });
  return { user, entry };
};

/** Users whose cached balance differs from the sum of their ledger entries. */
export const reconcileWallets = async ({ userIds } = {}) => {
  const match = userIds ? { userId: { $in: userIds.map(String) } } : {};
  const sums = await Transaction.aggregate([{ $match: match }, { $group: { _id: "$userId", total: { $sum: "$amount" } } }]);
  const ledger = new Map(sums.map((s) => [s._id, s.total]));
  const userFilter = userIds
    ? { _id: { $in: userIds.map((id) => new mongoose.Types.ObjectId(String(id))) } }
    : { $or: [{ balance: { $ne: 0 } }, { _id: { $in: [...ledger.keys()].map((id) => new mongoose.Types.ObjectId(id)) } }] };
  const users = await User.find(userFilter).select("balance").lean();
  return users
    .map((u) => ({ userId: String(u._id), balance: u.balance || 0, ledger: ledger.get(String(u._id)) || 0 }))
    .filter((r) => r.balance !== r.ledger)
    .map((r) => ({ ...r, diff: r.balance - r.ledger }));
};
