import mongoose from "mongoose";
const { Schema } = mongoose;

const MessageSchema = new Schema(
  {
    conversationId: { type: String, required: true, index: true },
    userId: { type: String, required: true },
    desc: { type: String, default: "", maxlength: 5000 },
    attachments: [{ fileName: String, fileType: String, url: String, size: Number }],
  },
  { timestamps: true }
);

MessageSchema.index({ conversationId: 1, createdAt: 1 });

export default mongoose.model("Message", MessageSchema);
