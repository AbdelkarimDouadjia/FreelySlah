import { z } from "zod";
import Contact from "../models/contact.model.js";
import createError from "../utils/createError.js";
import { asyncHandler, assertId, paginate, validate } from "../utils/helpers.js";
import { sendMail, layout, escapeHtml } from "../services/mailer.js";
import env from "../config/env.js";

const schema = z.object({
  name: z.string().trim().min(2, "Please enter your name").max(120),
  email: z.string().trim().toLowerCase().email("Please enter a valid email"),
  subject: z.string().trim().max(200).optional().default(""),
  message: z.string().trim().min(10, "Message must be at least 10 characters").max(5000),
});

export const createContact = asyncHandler(async (req, res) => {
  const data = validate(schema, req.body);
  const contact = await Contact.create({ ...data, userId: req.userId });
  if (env.CONTACT_INBOX) {
    sendMail({
      to: env.CONTACT_INBOX,
      replyTo: data.email,
      subject: `[FreelySlah contact] ${data.subject || data.name}`,
      text: `${data.name} <${data.email}>\n\n${data.message}`,
      html: layout("New contact message", `<p><b>${escapeHtml(data.name)}</b> &lt;${escapeHtml(data.email)}&gt;</p><p>${escapeHtml(data.message).replace(/\n/g, "<br>")}</p>`),
    });
  }
  res.status(201).json({ message: "Thanks! We received your message and will get back to you soon.", id: contact._id });
});

export const listContacts = asyncHandler(async (req, res) => {
  const { limit, skip } = paginate(req.query, { defLimit: 50 });
  const filter = req.query.status ? { status: req.query.status } : {};
  const [items, total] = await Promise.all([
    Contact.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit),
    Contact.countDocuments(filter),
  ]);
  res.set("X-Total-Count", String(total));
  res.json(items);
});

export const updateContact = asyncHandler(async (req, res) => {
  assertId(req.params.id, "Message");
  const { status } = validate(z.object({ status: z.enum(["new", "read", "resolved"]) }), req.body);
  const item = await Contact.findByIdAndUpdate(req.params.id, { status }, { returnDocument: "after" });
  if (!item) throw createError(404, "Message not found");
  res.json(item);
});

export const deleteContact = asyncHandler(async (req, res) => {
  assertId(req.params.id, "Message");
  await Contact.findByIdAndDelete(req.params.id);
  res.json({ message: "Deleted" });
});
