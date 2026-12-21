// One ranking document per eligible seller (services/sellerIndex.js): the profile as matching sees it,
// with its BM25 terms, so candidates are retrieved by the database instead of loading every seller.
import mongoose from "mongoose";

const { Schema } = mongoose;

const sellerIndexSchema = new Schema(
  {
    userId: { type: String, required: true, unique: true },
    version: { type: Number, required: true },
    profile: {
      title: String,
      bio: String,
      skills: [String],
      gigs: [{ _id: false, title: String, category: String, subCategory: String, tags: [String] }],
      wilaya: String,
      ratingSum: Number,
      ratingCount: Number,
      verified: Boolean,
    },
    // Distinct terms (words and `§concept` tokens) for retrieval, and their frequencies for BM25
    terms: [String],
    tf: [{ _id: false, t: String, f: Number }],
    len: Number,
    categories: [String], // lower-cased gig categories
    sourceUpdatedAt: Date,
  },
  { timestamps: true }
);

sellerIndexSchema.index({ terms: 1 });
sellerIndexSchema.index({ categories: 1 });

export default mongoose.model("SellerIndex", sellerIndexSchema);
