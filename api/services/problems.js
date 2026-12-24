// What broke for visitors: pages that crashed in their browser and requests the server failed.
// Kept without a name, an address or an account, and with secrets and email addresses removed, so
// an administrator can see what to fix (Admin → Errors). See models/problem.model.js.
import crypto from "node:crypto";
import mongoose from "mongoose";
import Problem from "../models/problem.model.js";
import { claimOnce } from "../models/once.model.js";
import env from "../config/env.js";
import { log } from "./log.js";
import { notifyAdmins } from "./notify.js";
import { redactText } from "./redact.js";

export const MAX_PER_KIND = 200; // page reports need no account: they can't fill the database
export const PROBLEMS_LINK = "/admin?tab=errors";
const NOTICE_EVERY_MS = 6 * 3600_000;

const scrub = (text, max) =>
  redactText(String(text ?? "").slice(0, max * 2))
    .replace(/[^\s@<>"'()]+@[^\s@<>"'()]+\.[^\s@<>"'()]+/g, "[email]")
    .replace(/[^\P{C}\n]/gu, "") // hidden and control characters
    .slice(0, max);

/** "/orders/64f0…?token=x" → "/orders/:id": one page is one place, and nobody's address is kept. */
export const placeOf = (path) =>
  String(path ?? "")
    .split(/[?#]/)[0]
    .slice(0, 200)
    .split("/")
    .map((part) => (/^[0-9a-f]{24}$/i.test(part) || /^\d+$/.test(part) || (part.length > 15 && /\d/.test(part)) ? ":id" : part))
    .join("/");

const BROWSERS = [["Edge", /Edg\w*\/(\d+)/], ["Samsung Internet", /SamsungBrowser\/(\d+)/], ["Opera", /OPR\/(\d+)/], ["Firefox", /(?:Firefox|FxiOS)\/(\d+)/], ["Chrome", /(?:Chrome|CriOS)\/(\d+)/], ["Safari", /Version\/(\d+).*Safari/]];
const SYSTEMS = [["Android", /Android/], ["iOS", /iPhone|iPad/], ["Windows", /Windows/], ["macOS", /Mac OS X/], ["Linux", /Linux/]];
/** "Chrome 140 · Android": enough to reproduce, too little to recognise anyone. */
export const browserOf = (ua) => {
  const browser = BROWSERS.find(([, rx]) => rx.test(ua));
  const system = SYSTEMS.find(([, rx]) => rx.test(ua));
  return [browser && `${browser[0]} ${ua.match(browser[1])[1]}`, system?.[0]].filter(Boolean).join(" · ");
};

/** Tell the administrators, a few times a day at most however much breaks. */
const announce = async (kind, now) => {
  if (!(await claimOnce("errors-notice", NOTICE_EVERY_MS, now))) return;
  await notifyAdmins({ title: "Something broke on the site", message: kind === "page" ? "A page crashed for a visitor." : "The server failed to answer a request.", link: PROBLEMS_LINK });
};

/**
 * Keep the most repeated and most recent, drop what ranks below the limit: made-up reports push each other out
 * before a real, repeated error. Read in one query, so several at once never drop more than what is too much.
 */
const trim = async (kind, added) => {
  const extra = await Problem.find({ kind, _id: { $ne: added } }).sort({ count: -1, lastAt: -1, _id: 1 }).skip(MAX_PER_KIND - 1).select("_id").lean();
  if (extra.length) await Problem.deleteMany({ _id: { $in: extra.map((p) => p._id) } });
};

/** Count one error. Never throws: reporting a failure must not cause another. */
export const recordProblem = async ({ kind, place, message, stack = "", userAgent = "" }, now = new Date()) => {
  if (mongoose.connection.readyState !== 1) return; // the database itself is down: the log has it
  try {
    const at = scrub(place, 200);
    const text = scrub(message, 300) || "—";
    const alike = text.replace(/[0-9a-f]{8,}|\d+/gi, "#"); // the same error with another id is the same error
    const _id = crypto.createHash("sha256").update(`${kind}|${at}|${alike}`).digest("hex").slice(0, 24);
    const before = await Problem.findOneAndUpdate(
      { _id },
      {
        $inc: { count: 1 },
        $set: { lastAt: now, fixedAt: null, version: env.APP_VERSION || "", browser: browserOf(String(userAgent)) },
        $setOnInsert: { kind, place: at, message: text, stack: scrub(stack, 1500), firstAt: now },
      },
      { upsert: true, returnDocument: "before" }
    ).lean();
    if (!before) await trim(kind, _id); // only a kind of error not seen yet takes a place
    if (!before || before.fixedAt) await announce(kind, now);
  } catch (err) {
    log.warn("an error could not be recorded", { err });
  }
};
