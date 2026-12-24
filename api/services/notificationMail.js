// Emails for what happened while someone was away: a seller who closed the site still hears about a
// new order. Each run gathers a person's unread notifications into one email, so a busy hour is one
// message and the mail service's daily limit is kept for password resets.
import { readFileSync } from "node:fs";
import jwt from "jsonwebtoken";
import env from "../config/env.js";
import MailCount from "../models/mailCount.model.js";
import Notification from "../models/notification.model.js";
import User from "../models/user.model.js";
import { log } from "./log.js";
import { escapeHtml, mailWorks, reachable, sendMail } from "./mailer.js";
import { isOnline } from "./socket.js";

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const WAIT = 5 * MINUTE; // time to see it on the site first
const TOO_OLD = 24 * HOUR; // after this the news is stale: the bell keeps it
const PAUSE = HOUR; // between two emails to the same person
const LINES = 10;

/** What a person can switch off, and the notification types behind each choice. News is never emailed. */
export const MAIL_GROUPS = {
  orders: ["order", "payment", "withdrawal"],
  projects: ["project", "proposal"],
  messages: ["message", "review"],
  account: ["system", "info"],
};
const GROUP_OF = Object.fromEntries(Object.entries(MAIL_GROUPS).flatMap(([group, types]) => types.map((type) => [type, group])));

/** The person's choices; what was never chosen is on. */
export const mailPrefs = (user) => Object.fromEntries(Object.keys(MAIL_GROUPS).map((g) => [g, user?.mailPrefs?.[g] !== false]));

// Titles are written in English by the API; the same translations as on the site (made by frontend/scripts/server-texts.mjs --titles)
const BOOKS = JSON.parse(readFileSync(new URL("../i18n/notifications.json", import.meta.url), "utf8"));
const patterns = Object.fromEntries(Object.entries(BOOKS).map(([lang, { texts }]) => [lang, Object.keys(texts).filter((k) => k.includes("{{"))
  .sort((a, b) => b.length - a.length)
  .map((k) => ({ to: texts[k], rx: new RegExp(`^${k.replace(/[.*+?^$()|[\]\\]/g, "\\$&").replace(/\{\{\d\}\}/g, "(.+?)")}$`, "s") }))]));
export const titleIn = (lang, title) => {
  const book = BOOKS[lang];
  if (!book) return title;
  if (Object.hasOwn(book.texts, title)) return book.texts[title];
  for (const { rx, to } of patterns[lang]) {
    const m = rx.exec(title);
    if (m) return to.replace(/\{\{(\d)\}\}/g, (_, n) => (Object.hasOwn(book.values, m[n]) ? book.values[m[n]] : m[n]));
  }
  return title;
};

const COPY = {
  en: {
    many: (n) => `${n} new updates on FreelySlah`, hello: (name) => `Hello ${name},`, intro: "This happened while you were away:",
    more: (n) => `and ${n} more`, open: "Open FreelySlah", why: "You get this email because you have an account on FreelySlah.",
    choose: "Choose your emails", stop: "Stop these emails",
  },
  fr: {
    many: (n) => `${n} nouveautés sur FreelySlah`, hello: (name) => `Bonjour ${name},`, intro: "Voici ce qui s’est passé en votre absence :",
    more: (n) => `et ${n} de plus`, open: "Ouvrir FreelySlah", why: "Vous recevez cet e-mail car vous avez un compte sur FreelySlah.",
    choose: "Choisir mes e-mails", stop: "Ne plus recevoir ces e-mails",
  },
  ar: {
    many: (n) => `مستجدات على FreelySlah (${n})`, hello: (name) => `مرحبًا ${name}،`, intro: "هذا ما حدث أثناء غيابك:",
    more: (n) => `ومستجدات أخرى (${n})`, open: "افتح FreelySlah", why: "تصلك هذه الرسالة لأن لديك حسابًا على FreelySlah.",
    choose: "اختر رسائلك", stop: "إيقاف هذه الرسائل",
  },
};

/** The link that stops these emails without signing in. It can do nothing else. */
export const stopToken = (userId) => jwt.sign({ id: String(userId), purpose: "stop-mail" }, env.JWT_KEY, { expiresIn: "90d" });
export const stopTokenUser = (token) => {
  try {
    const p = jwt.verify(token, env.JWT_KEY);
    return p.purpose === "stop-mail" ? p.id : null;
  } catch {
    return null;
  }
};

/**
 * Titles and greetings hold names people chose. The email comes from the site's own address, so what
 * they wrote must not bring a link of its own (mail apps make "evil.com" clickable), hidden
 * characters that reorder the line, or a whole message.
 */
const LONGEST = 120;
export const tame = (s) => {
  const flat = String(s ?? "").normalize("NFKC").replace(/\p{Default_Ignorable_Code_Point}+/gu, "").replace(/[\p{Cc}\p{Cf}\s]+/gu, " ")
    .replace(/[a-z][a-z\d+.-]*:\/+/gi, "").replace(/@/g, " ")
    // a dot stays at the end of a word ("Amina B.") and in one decimal number ("4.5★"), nowhere else
    .replace(/[.。](?=\S)/gu, (dot, at, all) => (/(^|[^\d.])\d+$/.test(all.slice(0, at)) && /^\d+(?![\d.]*[.。]|\d)/.test(all.slice(at + 1)) ? dot : " "))
    .replace(/ +/g, " ").trim();
  return flat.length > LONGEST ? `${flat.slice(0, LONGEST - 1).trimEnd()}…` : flat;
};

// links are written by the API as paths; anything else leads to the list
const address = (link) => `${env.FRONTEND_URL}${/^\/(?!\/)/.test(link || "") ? link : "/notifications"}`;

export const renderNotificationMail = (user, items) => {
  const lang = COPY[user.lang] ? user.lang : "en";
  const c = COPY[lang];
  const said = items.slice(0, LINES).map((n) => ({ title: tame(titleIn(lang, n.title)), url: address(n.link) }));
  const rest = items.length - said.length;
  const token = stopToken(user._id);
  const stop = `${env.FRONTEND_URL}/stop-emails?token=${token}`;
  const choose = `${env.FRONTEND_URL}/settings/notifications`;
  const hello = c.hello(tame(user.displayName || user.fname));
  const line = "padding:12px 0;border-bottom:1px solid #e3ebe7";
  return {
    to: user.email,
    subject: (items.length === 1 ? said[0].title : c.many(items.length)),
    text: [hello, c.intro, said.map((x) => `- ${x.title}\n  ${x.url}`).join("\n"), rest > 0 ? c.more(rest) : "", `${c.why}\n${c.choose}: ${choose}\n${c.stop}: ${stop}`].filter(Boolean).join("\n\n"),
    html: `<div lang="${lang}" dir="${lang === "ar" ? "rtl" : "ltr"}" style="font:16px/1.7 Arial,sans-serif;color:#14352c;max-width:560px;margin:auto;padding:24px">
<p>${escapeHtml(hello)}<br>${c.intro}</p>
<div style="border-top:1px solid #e3ebe7">${said.map((x) => `<div style="${line}"><a href="${escapeHtml(x.url)}" style="color:#0b7a55;font-weight:bold"><bdi>${escapeHtml(x.title)}</bdi></a></div>`).join("")}${rest > 0 ? `<div style="${line}">${c.more(rest)}</div>` : ""}</div>
<p style="margin:28px 0"><a href="${env.FRONTEND_URL}/notifications" style="background:#0b7a55;color:#fff;padding:12px 22px;border-radius:8px;text-decoration:none;font-weight:bold">${c.open}</a></p>
<p style="color:#5d6f68;font-size:13px">${c.why}<br><a href="${choose}" style="color:#5d6f68">${c.choose}</a> · <a href="${stop}" style="color:#5d6f68">${c.stop}</a></p></div>`,
    // the "Unsubscribe" button mail apps show next to the sender (RFC 8058)
    headers: { "List-Unsubscribe": `<${env.API_PUBLIC_URL}/api/notifications/stop-emails?token=${token}>`, "List-Unsubscribe-Post": "List-Unsubscribe=One-Click" },
  };
};

/** Takes one email from the day's allowance, in one step; null when none is left. */
const takeOne = async (now) => {
  const _id = now.toISOString().slice(0, 10);
  if (env.NOTIFICATION_MAIL_DAILY_LIMIT <= 0) return null;
  await MailCount.updateOne({ _id }, { $setOnInsert: { day: now, sent: 0 } }, { upsert: true }).catch((e) => {
    if (e.code !== 11000) throw e; // another server made the day's count at the same moment
  });
  const { modifiedCount } = await MailCount.updateOne({ _id, sent: { $lt: env.NOTIFICATION_MAIL_DAILY_LIMIT } }, { $inc: { sent: 1 } });
  return modifiedCount ? { putBack: () => MailCount.updateOne({ _id }, { $inc: { sent: -1 } }) } : null;
};

/** Sends what is due and returns how many emails left. Run by a background job (server.js). */
export const sendNotificationMail = async (now = new Date()) => {
  if (!mailWorks() && !env.MAIL_CAPTURE) return 0;
  const due = { read: false, emailedAt: null, type: { $in: Object.keys(GROUP_OF) }, createdAt: { $gte: new Date(now - TOO_OLD) } };
  // the person who has waited longest first, in case the day's limit is reached
  const waiting = await Notification.aggregate([
    { $match: { ...due, createdAt: { ...due.createdAt, $lte: new Date(now - WAIT) } } },
    { $group: { _id: "$userId", since: { $min: "$createdAt" } } },
    { $sort: { since: 1 } },
  ]);
  let sent = 0;
  for (const { _id: id } of waiting) {
    if (isOnline(id)) continue;
    // Taken in one step: two servers running side by side during a deployment send one email
    const user = await User.findOneAndUpdate(
      { _id: id, emailVerified: true, deletedAt: null, isSuspended: { $ne: true }, $or: [{ notificationMailAt: null }, { notificationMailAt: { $lte: new Date(now - PAUSE) } }] },
      { $set: { notificationMailAt: now } },
      { projection: "email fname displayName lang mailPrefs +notificationMailAt", returnDocument: "before", timestamps: false }
    ).lean();
    if (!user) continue;
    const giveBack = () => User.updateOne({ _id: id }, user.notificationMailAt ? { $set: { notificationMailAt: user.notificationMailAt } } : { $unset: { notificationMailAt: 1 } }, { timestamps: false });
    const prefs = mailPrefs(user);
    const types = Object.keys(GROUP_OF).filter((type) => prefs[GROUP_OF[type]]);
    const items = reachable(user.email) ? await Notification.find({ ...due, userId: String(id), type: { $in: types } }).sort({ createdAt: -1 }).lean() : [];
    // something they want by email has to have waited; what is newer then travels with it
    if (!items.some((n) => n.createdAt <= new Date(now - WAIT))) {
      await giveBack();
      continue;
    }
    const taken = await takeOne(now);
    if (!taken) {
      await giveBack();
      break; // tomorrow
    }
    const { delivered, error } = await sendMail(renderNotificationMail(user, items));
    if (!delivered && !(env.MAIL_CAPTURE && !error)) {
      await Promise.all([giveBack(), taken.putBack()]); // tried again at the next run
      log.warn("notification email not sent", { error });
      if (!mailWorks()) break;
      continue;
    }
    await Notification.updateMany({ _id: { $in: items.map((n) => n._id) } }, { $set: { emailedAt: now } }, { timestamps: false });
    sent += 1;
  }
  return sent;
};
