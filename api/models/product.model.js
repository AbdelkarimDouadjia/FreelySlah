import mongoose from "mongoose";
const { Schema } = mongoose;

const ProductSchema = new Schema(
  {
    userId: { type: String, required: true, index: true },
    title: { type: String, required: true, trim: true, maxlength: 200 },
    description: { type: String, default: "" },
    images: { type: [String], default: [] },
    category: { type: String, required: true, index: true },
    subCategory: { type: String, default: "" },
    price: { type: Number, required: true, min: 0, index: true },
    stock: { type: Number, default: 1, min: 0 },
    condition: { type: String, enum: ["new", "used", "handmade"], default: "new" },
    location: { type: String, default: "" },
    deliveryDays: { type: Number, default: 3 },
    shippingFee: { type: Number, default: 0, min: 0 },
    isActive: { type: Boolean, default: true, index: true },
    totalStars: { type: Number, default: 0 },
    starNumber: { type: Number, default: 0 },
    sales: { type: Number, default: 0 },
    views: { type: Number, default: 0 },
  },
  { timestamps: true }
);

ProductSchema.index({ title: "text", description: "text", category: "text" });

export default mongoose.model("Product", ProductSchema);
