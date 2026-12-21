import { z } from "zod";
import mongoose from "mongoose";
import Report, { REPORT_REASONS, REPORT_TARGETS } from "../models/report.model.js";
import User from "../models/user.model.js";
import Gig from "../models/gig.model.js";
import Product from "../models/product.model.js";
import Project from "../models/project.model.js";
import Review from "../models/review.model.js";
import Message from "../models/message.model.js";
import Conversation from "../models/conversation.model.js";
import createError from "../utils/createError.js";
import { asyncHandler, validate } from "../utils/helpers.js";
import { notifyAdmins } from "../services/notify.js";

const schema = z.object({
  targetType: z.enum(REPORT_TARGETS),
  targetId: z.string().refine((v) => mongoose.isValidObjectId(v), "Invalid target"),
  reason: z.enum(REPORT_REASONS),
  details: z.string().trim().max(1000).optional().default(""),
});

/** Find who owns the reported thing; null when it doesn't exist (or the reporter can't see it). */
const ownerOf = async (type, id, reporterId) => {
  switch (type) {
    case "user":
      return (await User.exists({ _id: id, deletedAt: null })) ? id : null;
    case "gig":
      return (await Gig.findById(id).select("userId").lean())?.userId ?? null;
    case "product":
      return (await Product.findById(id).select("userId").lean())?.userId ?? null;
    case "project":
      return (await Project.findById(id).select("userId").lean())?.userId ?? null;
    case "review":
      return (await Review.findById(id).select("userId").lean())?.userId ?? null;
    case "message": {
      // Only a member of the conversation can report one of its messages
      const msg = await Message.findById(id).select("userId conversationId").lean();
      if (!msg) return null;
      const member = await Conversation.exists({ id: msg.conversationId, participants: String(reporterId) });
      return member ? msg.userId : null;
    }
    default:
      return null;
  }
};

// POST /reports
export const createReport = asyncHandler(async (req, res) => {
  const data = validate(schema, req.body);
  const owner = await ownerOf(data.targetType, data.targetId, req.userId);
  if (!owner) throw createError(404, "We couldn't find what you are reporting.");
  if (String(owner) === req.userId) throw createError(400, "You can't report your own content.");
  try {
    const report = await Report.create({ ...data, reporterId: req.userId, targetOwnerId: String(owner) });
    await notifyAdmins({ title: "New report", message: `${data.targetType} reported for ${data.reason.replace(/_/g, " ")}`, link: "/admin?tab=reports" });
    res.status(201).json({ _id: report._id, message: "Thank you. Our team will review your report." });
  } catch (err) {
    if (err.code === 11000) throw createError(409, "You already reported this. Our team will review it.");
    throw err;
  }
});
