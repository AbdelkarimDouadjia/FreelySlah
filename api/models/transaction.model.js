import mongoose from "mongoose";

// Wallet ledger for sellers (amounts in DZD, positive = credit, negative = debit)
const TransactionSchema = new mongoose.Schema(
  {
    userId: { type: String, required: true, index: true },
    type: { type: String, enum: ["earning", "withdrawal", "withdrawal_reversal", "refund", "adjustment"], required: true },
    amount: { type: Number, required: true },
    orderId: String,
    withdrawalId: String,
    description: String,
    balanceAfter: Number,
  },
  { timestamps: true }
);

export default mongoose.model("Transaction", TransactionSchema);
