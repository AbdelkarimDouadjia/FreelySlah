import mongoose from "mongoose";

const NewsSchema = new mongoose.Schema(
  {
    title: { type: String, required: true, trim: true, maxlength: 200 },
    content: { type: String, required: true },
    image: { type: String, default: "" },
    isPublished: { type: Boolean, default: true, index: true },
    authorId: String,
  },
  { timestamps: true }
);

export default mongoose.model("News", NewsSchema);
