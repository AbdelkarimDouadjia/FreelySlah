import { z } from "zod";
import User from "../models/user.model.js";
import Transaction from "../models/transaction.model.js";
import Withdrawal from "../models/withdrawal.model.js";
import Order from "../models/order.model.js";
import createError from "../utils/createError.js";
import { asyncHandler, paginate, roundMoney, validate } from "../utils/helpers.js";
import env from "../config/env.js";
import { withTransaction } from "../services/db.js";
import { postEntry } from "../services/ledger.js";

export const getWallet = asyncHandler(async (req, res) => {
  const user = await User.findById(req.userId).select("balance totalEarned payoutMethod");
  const [inEscrow, pendingWithdrawals, transactions, withdrawals] = await Promise.all([
    Order.aggregate([
      { $match: { sellerId: req.userId, paymentStatus: "held" } },
      { $group: { _id: null, amount: { $sum: "$sellerEarning" }, count: { $sum: 1 } } },
    ]),
    Withdrawal.aggregate([
      { $match: { userId: req.userId, status: "pending" } },
      { $group: { _id: null, amount: { $sum: "$amount" } } },
    ]),
    Transaction.find({ userId: req.userId }).sort({ createdAt: -1 }).limit(50),
    Withdrawal.find({ userId: req.userId }).sort({ createdAt: -1 }).limit(50),
  ]);
  res.json({
    currency: env.CURRENCY,
    balance: roundMoney(user?.balance),
    totalEarned: roundMoney(user?.totalEarned),
    inEscrow: roundMoney(inEscrow[0]?.amount),
    inEscrowCount: inEscrow[0]?.count || 0,
    pendingWithdrawals: roundMoney(pendingWithdrawals[0]?.amount),
    minWithdrawal: env.MIN_WITHDRAWAL,
    payoutMethod: user?.payoutMethod || {},
    transactions,
    withdrawals,
  });
});

export const getTransactions = asyncHandler(async (req, res) => {
  const { limit, skip } = paginate(req.query, { defLimit: 50 });
  res.json(await Transaction.find({ userId: req.userId }).sort({ createdAt: -1 }).skip(skip).limit(limit));
});

const payoutSchema = z.object({
  method: z.enum(["ccp", "baridimob", "bank"]),
  accountName: z.string().trim().min(2).max(120),
  accountNumber: z.string().trim().min(5).max(60),
});

export const setPayoutMethod = asyncHandler(async (req, res) => {
  const payoutMethod = validate(payoutSchema, req.body);
  const user = await User.findByIdAndUpdate(req.userId, { payoutMethod }, { returnDocument: "after" }).select("payoutMethod");
  res.json(user.payoutMethod);
});

export const requestWithdrawal = asyncHandler(async (req, res) => {
  // Payouts of real money are part of the commercial launch: off in production until approved
  if (env.isProd && (!env.LIVE_PAYMENTS_APPROVED || env.DEMO_MODE)) {
    throw createError(403, "Withdrawals aren't open yet on this server.");
  }
  const { amount } = validate(z.object({ amount: z.coerce.number().positive() }), req.body);
  if (amount < env.MIN_WITHDRAWAL) throw createError(400, `The minimum withdrawal is ${env.MIN_WITHDRAWAL} DZD.`);
  const current = await User.findById(req.userId).select("payoutMethod");
  if (!current?.payoutMethod?.method) throw createError(400, "Add a payout method first.");

  // The withdrawal and its ledger debit are written together; the debit only succeeds when the
  // balance covers it, so concurrent requests can't overdraw.
  const w = await withTransaction(async (session) => {
    const [created] = await Withdrawal.create(
      [
        {
          userId: req.userId,
          amount: roundMoney(amount),
          method: current.payoutMethod.method,
          accountName: current.payoutMethod.accountName,
          accountNumber: current.payoutMethod.accountNumber,
        },
      ],
      { session }
    );
    try {
      await postEntry(
        {
          userId: req.userId,
          amount: -roundMoney(amount),
          type: "withdrawal",
          key: `withdrawal:${created._id}`,
          withdrawalId: String(created._id),
          description: `Withdrawal request (${created.method.toUpperCase()})`,
        },
        session
      );
    } catch (err) {
      if (!session) await Withdrawal.deleteOne({ _id: created._id });
      throw err;
    }
    return created;
  });
  res.status(201).json(w);
});
