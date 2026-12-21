import { z } from "zod";
import Message from "../models/message.model.js";
import Conversation from "../models/conversation.model.js";
import User from "../models/user.model.js";
import createError from "../utils/createError.js";
import { asyncHandler, assertId, validate } from "../utils/helpers.js";
import { emitToUser } from "../services/socket.js";
import { notify } from "../services/notify.js";
import { findOrCreate } from "./conversation.controller.js";
import { assertOwnFiles, claimFiles } from "../services/fileAccess.js";

const schema = z
  .object({
    conversationId: z.string().optional(),
    to: z.string().optional(),
    desc: z.string().trim().max(5000).optional().default(""),
    attachments: z
      .array(z.object({ fileName: z.string(), fileType: z.string().optional(), url: z.string().url(), size: z.number().optional() }))
      .max(10)
      .optional()
      .default([]),
  })
  .refine((d) => d.desc || d.attachments.length, { message: "Message can't be empty" })
  .refine((d) => d.conversationId || d.to, { message: "conversationId or to is required" });

// POST /messages { conversationId | to, desc, attachments }
export const createMessage = asyncHandler(async (req, res) => {
  const data = validate(schema, req.body);
  let conv;
  if (data.conversationId) {
    conv = await Conversation.findOne({ id: data.conversationId });
    if (!conv || !conv.participants.includes(req.userId)) throw createError(404, "Conversation not found!");
  } else {
    assertId(data.to, "User");
    if (data.to === req.userId) throw createError(400, "You can't message yourself.");
    if (!(await User.exists({ _id: data.to, deletedAt: null }))) throw createError(404, "User not found");
    conv = await findOrCreate(req.userId, data.to);
  }

  await assertOwnFiles(data.attachments, req.userId, "message");
  const message = await Message.create({
    conversationId: conv.id,
    userId: req.userId,
    desc: data.desc,
    attachments: data.attachments,
  });
  if (data.attachments.length) {
    message.attachments = await claimFiles(data.attachments, req.userId, { kind: "message", id: message._id });
    await message.save();
  }

  const others = conv.participants.filter((p) => p !== req.userId);
  const preview = data.desc || `📎 ${data.attachments.length} attachment(s)`;
  conv.lastMessage = preview.slice(0, 200);
  conv.lastMessageAt = new Date();
  conv.lastSenderId = req.userId;
  for (const other of others) conv.unread.set(other, (conv.unread.get(other) || 0) + 1);
  conv.unread.set(req.userId, 0);
  conv.hiddenFor = [];
  if (others.includes(conv.buyerId)) conv.readByBuyer = false;
  if (others.includes(conv.sellerId)) conv.readBySeller = false;
  await conv.save();

  for (const uid of conv.participants) emitToUser(uid, "message:new", { message, conversationId: conv.id });
  // Only notify on the first unread message, to avoid flooding the bell
  const toNotify = others.filter((o) => conv.unread.get(o) === 1);
  if (toNotify.length) {
    const sender = await User.findById(req.userId).select("fname displayName username");
    const name = sender?.displayName || sender?.fname || sender?.username || "a user";
    for (const other of toNotify) {
      notify(other, {
        type: "message",
        title: conv.isGroup ? `${name} wrote in ${conv.title}` : `New message from ${name}`,
        message: preview.slice(0, 120),
        link: `/message?c=${conv.id}`,
      });
    }
  }
  res.status(201).json(message);
});

// GET /messages/:id  (conversation id)
export const getMessages = asyncHandler(async (req, res) => {
  const conv = await Conversation.findOne({ id: req.params.id });
  if (!conv || !conv.participants.includes(req.userId)) throw createError(404, "Conversation not found!");
  const before = req.query.before ? new Date(req.query.before) : null;
  const messages = await Message.find({
    conversationId: conv.id,
    ...(before && !Number.isNaN(before.getTime()) ? { createdAt: { $lt: before } } : {}),
  })
    .sort({ createdAt: -1 })
    .limit(Math.min(Number(req.query.limit) || 100, 300));
  res.status(200).json(messages.reverse());
});
