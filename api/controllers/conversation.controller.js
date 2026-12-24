import Conversation from "../models/conversation.model.js";
import Message from "../models/message.model.js";
import Notification from "../models/notification.model.js";
import User, { USER_CARD_FIELDS } from "../models/user.model.js";
import createError from "../utils/createError.js";
import { asyncHandler, assertId } from "../utils/helpers.js";

const withOtherUser = async (conversations, me) => {
  const list = Array.isArray(conversations) ? conversations : [conversations];
  const otherIds = list.map((c) => c.participants.find((p) => p !== me) || me);
  // Group chats list every member
  const ids = [...new Set([...otherIds, ...list.filter((c) => c.isGroup).flatMap((c) => c.participants)])];
  const users = await User.find({ _id: { $in: ids } }).select(USER_CARD_FIELDS + " lastSeenAt").lean();
  const byId = new Map(users.map((u) => [String(u._id), u]));
  const out = list.map((c, i) => {
    const obj = c.toObject ? c.toObject({ flattenMaps: true }) : c;
    return {
      ...obj,
      otherUser: obj.isGroup ? null : byId.get(otherIds[i]) || null,
      members: obj.isGroup ? obj.participants.map((p) => byId.get(p)).filter(Boolean) : undefined,
      unreadCount: obj.unread?.[me] || 0,
    };
  });
  return Array.isArray(conversations) ? out : out[0];
};

export const findOrCreate = async (me, other) => {
  const id = Conversation.idFor(me, other);
  let conv = await Conversation.findOne({ id });
  if (!conv) {
    conv = await Conversation.create({
      id,
      participants: [String(me), String(other)],
      buyerId: String(me),
      sellerId: String(other),
    });
  } else if (conv.hiddenFor.includes(String(me))) {
    conv.hiddenFor = conv.hiddenFor.filter((u) => u !== String(me));
    await conv.save();
  }
  return conv;
};

// POST /conversations { to }
export const createConversation = asyncHandler(async (req, res) => {
  const to = String(req.body.to || "");
  assertId(to, "User");
  if (to === req.userId) throw createError(400, "You can't message yourself.");
  if (!(await User.exists({ _id: to, deletedAt: null }))) throw createError(404, "User not found");
  const conv = await findOrCreate(req.userId, to);
  res.status(201).json(await withOtherUser(conv, req.userId));
});

// GET /conversations
export const getConversations = asyncHandler(async (req, res) => {
  const list = await Conversation.find({ participants: req.userId, hiddenFor: { $ne: req.userId } })
    .sort({ lastMessageAt: -1 })
    .limit(200);
  res.status(200).json(await withOtherUser(list, req.userId));
});

const loadOwn = async (req) => {
  const conv = await Conversation.findOne({ id: req.params.id });
  if (!conv || !conv.participants.includes(req.userId)) throw createError(404, "Conversation not found!");
  return conv;
};

export const getSingleConversation = asyncHandler(async (req, res) => {
  res.status(200).json(await withOtherUser(await loadOwn(req), req.userId));
});

// PUT /conversations/:id – mark as read
export const updateConversation = asyncHandler(async (req, res) => {
  const conv = await loadOwn(req);
  conv.unread.set(req.userId, 0);
  if (conv.buyerId === req.userId) conv.readByBuyer = true;
  if (conv.sellerId === req.userId) conv.readBySeller = true;
  await conv.save();
  // its "new message" notice is read too: no badge, and no email, about something already seen
  await Notification.updateMany({ userId: req.userId, link: `/message?c=${conv.id}`, read: false }, { read: true });
  res.status(200).json(await withOtherUser(conv, req.userId));
});

// DELETE /conversations/:id – hide for me (deleted for good when both hid it)
export const deleteConversation = asyncHandler(async (req, res) => {
  const conv = await loadOwn(req);
  if (!conv.hiddenFor.includes(req.userId)) conv.hiddenFor.push(req.userId);
  if (conv.participants.every((p) => conv.hiddenFor.includes(p))) {
    await Message.deleteMany({ conversationId: conv.id });
    await conv.deleteOne();
  } else {
    conv.unread.set(req.userId, 0);
    await conv.save();
  }
  res.json({ message: "Conversation deleted" });
});

export const getUnreadTotal = asyncHandler(async (req, res) => {
  const list = await Conversation.find({ participants: req.userId, hiddenFor: { $ne: req.userId } }).select("unread");
  const total = list.reduce((s, c) => s + (c.unread?.get(req.userId) || 0), 0);
  res.json({ total });
});
