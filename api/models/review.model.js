import mongoose from "mongoose";
const { Schema } = mongoose;

const ReviewSchema = new Schema(
  {
    // id of the reviewed gig or product (field name kept for backwards compatibility)
    gigId: { type: String, required: true, index: true },
    itemType: { type: String, enum: ["gig", "product"], default: "gig" },
    sellerId: { type: String, index: true },
    orderId: String,
    userId: { type: String, required: true },
    star: { type: Number, required: true, enum: [1, 2, 3, 4, 5] },
    desc: { type: String, required: true, maxlength: 3000 },
    helpful: { type: [String], default: [] },
    notHelpful: { type: [String], default: [] },
  },
  { timestamps: true }
);

ReviewSchema.index({ gigId: 1, userId: 1 }, { unique: true });

export default mongoose.model("Review", ReviewSchema);
