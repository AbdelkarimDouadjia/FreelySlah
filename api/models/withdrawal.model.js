import mongoose from "mongoose";

const WithdrawalSchema = new mongoose.Schema(
  {
    userId: { type: String, required: true, index: true },
    amount: { type: Number, required: true, min: 1 },
    method: { type: String, enum: ["ccp", "baridimob", "bank"], required: true },
    accountName: { type: String, required: true },
    accountNumber: { type: String, required: true },
    status: { type: String, enum: ["pending", "paid", "rejected"], default: "pending", index: true },
    adminNote: String,
    processedAt: Date,
    processedBy: String,
  },
  { timestamps: true }
);

export default mongoose.model("Withdrawal", WithdrawalSchema);
