import mongoose from "mongoose";

// Append-only wallet ledger (whole DZD, positive = credit, negative = debit).
// The ledger is the source of truth; User.balance is a cached sum kept in the same transaction
// and checked by `npm run reconcile`. `key` makes every posting idempotent: the same earning,
// withdrawal or reversal can never be posted twice.
const TransactionSchema = new mongoose.Schema(
  {
    userId: { type: String, required: true, index: true },
    type: { type: String, enum: ["earning", "withdrawal", "withdrawal_reversal", "refund", "adjustment"], required: true },
    amount: { type: Number, required: true, validate: Number.isInteger },
    key: { type: String, unique: true, sparse: true },
    orderId: { type: String, index: true },
    withdrawalId: String,
    description: String,
    balanceAfter: Number,
  },
  { timestamps: true }
);

export default mongoose.model("Transaction", TransactionSchema);
