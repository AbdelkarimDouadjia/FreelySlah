import mongoose from "mongoose";
const { Schema } = mongoose;

/**
 * A variant (size, colour, capacity…) with its own stock and, optionally, its own price. When a
 * product has variants, buyers choose one, and product.stock is the sum of the variants' stock
 * (kept in step by every stock change: see services/stock.js).
 */
const variantSchema = new Schema({
  label: { type: String, required: true, trim: true, maxlength: 80 },
  sku: { type: String, default: "", trim: true, maxlength: 60 },
  price: { type: Number, default: null, min: 0 }, // null: the product's price
  stock: { type: Number, default: 0, min: 0 },
});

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
    variants: { type: [variantSchema], default: [] },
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

ProductSchema.pre("save", function sumVariantStock() {
  if (this.variants?.length) this.stock = this.variants.reduce((s, v) => s + (v.stock || 0), 0);
});

export default mongoose.model("Product", ProductSchema);
