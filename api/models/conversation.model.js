import mongoose from "mongoose";
const { Schema } = mongoose;

const ConversationSchema = new Schema(
  {
    // Deterministic id built from the two sorted participant ids (kept for URL compatibility)
    id: { type: String, required: true, unique: true },
    participants: { type: [String], required: true, index: true },
    // Legacy role fields (the first participant who opened the chat is the "buyer")
    sellerId: String,
    buyerId: String,
    readBySeller: { type: Boolean, default: true },
    readByBuyer: { type: Boolean, default: true },
    unread: { type: Map, of: Number, default: {} },
    hiddenFor: { type: [String], default: [] },
    // Team project group chat
    isGroup: { type: Boolean, default: false },
    title: { type: String, default: "" },
    projectId: { type: String, default: null, index: true },
    lastMessage: { type: String, default: "" },
    lastMessageAt: { type: Date, default: Date.now },
    lastSenderId: String,
  },
  { timestamps: true }
);

ConversationSchema.statics.idFor = (a, b) => [String(a), String(b)].sort().join("_");

export default mongoose.model("Conversation", ConversationSchema);
