import mongoose from "mongoose";

const NotificationSchema = new mongoose.Schema(
  {
    userId: { type: String, required: true, index: true },
    type: { type: String, default: "info" }, // order, proposal, message, review, payment, system, news
    title: { type: String, required: true },
    message: { type: String, default: "" },
    link: { type: String, default: "" },
    read: { type: Boolean, default: false, index: true },
    emailedAt: { type: Date, default: null }, // sent by email while its reader was away
  },
  { timestamps: true }
);

NotificationSchema.index({ userId: 1, createdAt: -1 });
NotificationSchema.index({ createdAt: 1 }); // what to email: the last day, whoever it is for
NotificationSchema.index({ emailedAt: 1 }, { partialFilterExpression: { emailedAt: { $type: "date" } } }); // how many emails left today

export default mongoose.model("Notification", NotificationSchema);
