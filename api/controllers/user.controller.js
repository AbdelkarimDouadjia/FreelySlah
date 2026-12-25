import { z } from "zod";
import { findNear } from "../services/geoSearch.js";
import { parseSearch, rankedPage, searchFilter, tradeWords, withPlace } from "../services/search.js";
import { publicCredentials } from "./credential.controller.js";
import User, { PUBLIC_USER_FIELDS } from "../models/user.model.js";
import Gig from "../models/gig.model.js";
import Product from "../models/product.model.js";
import Project from "../models/project.model.js";
import Order from "../models/order.model.js";
import createError from "../utils/createError.js";
import bcrypt from "bcryptjs";
import { deleteAccount, deletionBlockers, exportAccount } from "../services/accounts.js";
import { clearAuthCookie } from "../middleware/jwt.js";
import { asyncHandler, assertId, escapeRegex, idList, isValidId, paginate, pick, toNumber, validate } from "../utils/helpers.js";
import { sellerChanged } from "../services/sellerIndex.js";
import { waitingFor } from "../services/waiting.js";
import { countryMatchFilter, resolveCountry } from "../config/countries.js";
import { resolveTimeZone } from "../config/timezones.js";

// Fields a user may change on their own profile
export const EDITABLE_USER_FIELDS = [
  "username",
  "displayName",
  "fname",
  "lname",
  "dob",
  "gender",
  "img",
  "country",
  "countryCode",
  "city",
  "state",
  "address",
  "zipCode",
  "timezone",
  "phone",
  "desc",
  "userIdType",
  "userIdNumber",
  "userIssuedD",
  "userExpiredD",
  "userOccupation",
  "isSeller",
  "freelancerType",
  "profileTitle",
  "hourlyRateFrom",
  "hourlyRateTo",
  "availability",
  "workPlan",
  "experienceLevel",
  "linkedAccounts",
  "userProfile",
  "userStore",
  "payoutMethod",
  "isOnline",
];

// Self-declared availability. Leaving a field empty means "not said", never "unlimited".
const workPlanSchema = z
  .object({
    weeklyHours: z.coerce.number().min(0).max(80).nullable().optional(),
    earliestStart: z.coerce.date().nullable().optional(),
    maxConcurrentJobs: z.coerce.number().int().min(1).max(20).nullable().optional(),
    absences: z
      .array(z.object({ from: z.coerce.date(), to: z.coerce.date() }).refine((a) => a.to >= a.from, "An absence must end after it starts."))
      .max(20)
      .optional(),
  })
  .strict();

const cleanString = (v) => (v === "undefined" || v === "null" ? "" : v);

const TEXT_LENGTHS = { profileTitle: 120, userOccupation: 120, availability: 200, country: 80, city: 80, state: 80, address: 200, zipCode: 20, phone: 30, desc: 5000, img: 1000 };

/** Normalise values sent by the frontend (it sometimes stringifies everything). */
export const normaliseUserInput = (input) => {
  const data = pick(input, EDITABLE_USER_FIELDS);
  for (const [k, v] of Object.entries(data)) if (typeof v === "string") data[k] = cleanString(v).trim?.() ?? v;
  // The forms stop at these lengths too. Without them here, one oversized name breaks every card it is on.
  for (const k of ["fname", "lname", "displayName"]) if (typeof data[k] === "string") data[k] = data[k].replace(/[\p{Cc}\s]+/gu, " ").trim().slice(0, 60).trim();
  for (const [k, max] of Object.entries(TEXT_LENGTHS)) if (typeof data[k] === "string") data[k] = data[k].slice(0, max);
  if (data.isSeller !== undefined) data.isSeller = data.isSeller === true || data.isSeller === "true";
  if (data.isOnline !== undefined) data.isOnline = data.isOnline === true || data.isOnline === "true";
  if (data.freelancerType && !["service", "product"].includes(data.freelancerType)) data.freelancerType = "";
  if (data.userStore && typeof data.userStore === "object") {
    for (const [k, v] of Object.entries(data.userStore)) data.userStore[k] = cleanString(v);
  }
  if (data.username !== undefined) {
    data.username = String(data.username).trim().replace(/\s+/g, "_").slice(0, 40);
    if (!data.username) delete data.username;
  }
  for (const k of ["hourlyRateFrom", "hourlyRateTo"]) if (k in data) data[k] = toNumber(data[k]) ?? null;
  if ("workPlan" in data) {
    let raw = data.workPlan || {};
    if (typeof raw === "string") {
      try {
        raw = JSON.parse(raw || "{}");
      } catch {
        throw createError(400, "The availability settings are invalid.");
      }
    }
    for (const k of ["weeklyHours", "earliestStart", "maxConcurrentJobs"]) if (raw[k] === "") raw[k] = null;
    data.workPlan = { weeklyHours: null, earliestStart: null, maxConcurrentJobs: null, absences: [], ...validate(workPlanSchema, raw), updatedAt: new Date() };
  }
  if ("country" in data || "countryCode" in data) {
    const raw = data.countryCode || data.country;
    if (raw) {
      const resolved = resolveCountry(raw);
      if (!resolved) throw createError(400, "Choose a valid country.");
      data.country = resolved.name;
      data.countryCode = resolved.code;
    } else {
      delete data.country;
      delete data.countryCode;
    }
  }
  if ("timezone" in data) {
    if (!data.timezone) {
      data.timezone = "";
    } else {
      const tz = resolveTimeZone(data.timezone);
      if (!tz) throw createError(400, "Choose a valid time zone.");
      data.timezone = tz;
    }
  }
  if (data.phone) {
    const digits = data.phone.replace(/\D/g, "");
    if (!/^[+]?[0-9 .\-()]{7,30}$/.test(data.phone) || digits.length < 7 || digits.length > 15) {
      throw createError(400, "Please enter a valid phone number.");
    }
  }
  if ("experienceLevel" in data && !["", "entry", "intermediate", "expert"].includes(data.experienceLevel)) {
    throw createError(400, "Choose an experience level from the list.");
  }
  if ("linkedAccounts" in data) {
    const raw = data.linkedAccounts && typeof data.linkedAccounts === "object" ? data.linkedAccounts : {};
    const links = {};
    for (const k of LINKED_ACCOUNTS) {
      const v = typeof raw[k] === "string" ? raw[k].trim() : "";
      if (v && (v.length > 200 || !/^https:\/\/[^\s<>"']+$/i.test(v))) throw createError(400, "Each linked account must be a full https:// address.");
      links[k] = v;
    }
    data.linkedAccounts = links;
  }
  return data;
};

const LINKED_ACCOUNTS = ["github", "stackoverflow", "dribbble", "twitter", "linkedin"];
const IDENTITY_FIELDS = ["userIdType", "userIdNumber", "userIssuedD", "userExpiredD"];

/** A verified identity stays as the admin checked it: only an admin can change it afterwards.
 *  Every endpoint that writes profile fields calls this (PUT /users/:id, POST /stepper/welcome). */
export async function assertIdentityUnchanged(userId, data, isAdmin) {
  if (isAdmin || !IDENTITY_FIELDS.some((k) => k in data)) return;
  const before = await User.findById(userId).select(IDENTITY_FIELDS.join(" ") + " isIdVerified").lean();
  if (before?.isIdVerified && IDENTITY_FIELDS.some((k) => k in data && String(data[k] ?? "") !== String(before[k] ?? ""))) {
    throw createError(409, "Your identity is verified. Contact support to change these details.");
  }
}

const isSelfOrAdmin = (req, id) => req.userId === String(id) || req.isAdmin;

// GET /users  – public talent directory
export const getUsers = asyncHandler(async (req, res) => {
  const parsed = parseSearch(req.query.search);
  const q = withPlace(req.query, parsed);
  const { limit, skip } = paginate(q, { defLimit: 24 });
  const filter = { isSuspended: { $ne: true }, role: { $ne: "admin" }, deletedAt: null };
  if (q.isSeller !== "all") filter.isSeller = q.isSeller === "false" ? false : true;
  // sellers who have not said what they do yet are not listed: a client could not judge them
  if (filter.isSeller) filter.$nor = [{ profileTitle: { $in: [null, ""] }, userOccupation: { $in: [null, ""] }, "userStore.storeName": { $in: [null, ""] } }];
  if (q.freelancerType) filter.freelancerType = q.freelancerType;
  if (q.country) filter.$and = [...(filter.$and || []), countryMatchFilter(q.country)];
  if (q.city) filter.$or = [{ city: new RegExp(escapeRegex(q.city), "i") }, { state: new RegExp(escapeRegex(q.city), "i") }];
  if (q.skill) filter["userProfile.userSkills.skill"] = new RegExp(escapeRegex(q.skill), "i");
  if (parsed) {
    // someone is also found by the trade of the services they publish
    const trades = parsed.trades.map(({ category, subCategory }) => (subCategory ? { subCategory } : { category }));
    const sellers = trades.length ? await Gig.distinct("userId", { isActive: true, $or: trades }) : [];
    const known = tradeWords(parsed);
    filter.$and = [
      ...(filter.$and || []),
      searchFilter(parsed, "users", {
        fields: ["fname", "lname", "username", "displayName", "userOccupation", "profileTitle", "userProfile.userSkills.skill"],
        location: ["state", "city"],
        extra: [
          ...(sellers.length ? [{ _id: { $in: sellers } }] : []),
          ...(known ? [{ userOccupation: known }, { profileTitle: known }, { "userProfile.userSkills.skill": known }] : []),
        ],
      }),
    ];
  }
  if (q.ids !== undefined) filter._id = { $in: idList(q.ids) };
  const maxRate = toNumber(q.maxRate);
  if (maxRate !== undefined) filter.hourlyRateFrom = { $lte: maxRate };

  const sort = q.sort === "rating" ? { ratingCount: -1, ratingSum: -1 } : { isOnline: -1, createdAt: -1 };
  const near = await findNear(User, filter, q, { fields: ["state", "city"], sort, skip, limit, select: PUBLIC_USER_FIELDS });
  if (near) {
    res.set("X-Total-Count", String(near.total));
    return res.json(near.docs);
  }
  const [users, total] = await Promise.all([
    parsed && (!q.sort || q.sort === "relevance")
      ? rankedPage(User, filter, parsed, { title: "profileTitle", sort, skip, limit, select: PUBLIC_USER_FIELDS })
      : User.find(filter).select(PUBLIC_USER_FIELDS).sort(sort).skip(skip).limit(limit),
    User.countDocuments(filter),
  ]);
  res.set("X-Total-Count", String(total));
  res.json(users);
});

// GET /users/me/waiting – what waits on this person, across the site (services/waiting.js)
export const getWaiting = asyncHandler(async (req, res) => res.json({ items: await waitingFor(req.userId) }));

// GET /users/:id – public profile (full private data for self/admin)
export const getUser = asyncHandler(async (req, res) => {
  assertId(req.params.id, "User");
  // Deleted accounts are gone for everyone but admins
  const query = User.findOne({ _id: req.params.id, ...(!req.isAdmin && { deletedAt: null }) });
  // isSuspended is selected so that the check below works for visitors too (it is not returned)
  if (!isSelfOrAdmin(req, req.params.id)) query.select(`${PUBLIC_USER_FIELDS} isSuspended +credentials`);
  else query.select("+credentials");
  const user = await query;
  if (!user || ((user.isSuspended || user.deletedAt) && !req.isAdmin)) throw createError(404, "User not found");
  const out = user.toJSON();
  // Others see verified credentials only, without number or document
  if (!isSelfOrAdmin(req, req.params.id)) {
    out.credentials = publicCredentials(user.credentials);
    delete out.isSuspended;
  }
  res.json(out);
});

export const getMe = asyncHandler(async (req, res) => {
  res.json(await User.findById(req.userId));
});

// PUT /users/:id
export const updateUser = asyncHandler(async (req, res) => {
  const id = req.params.id;
  assertId(id, "User");
  if (!isSelfOrAdmin(req, id)) throw createError(403, "Not Authorized!");

  const data = normaliseUserInput(req.body);
  await assertIdentityUnchanged(id, data, req.isAdmin);
  if (data.username) {
    const taken = await User.exists({ username: data.username, _id: { $ne: id } });
    if (taken) throw createError(409, "This username is already taken.");
  }
  const user = await User.findByIdAndUpdate(id, { $set: data }, { returnDocument: "after", runValidators: true });
  if (!user) throw createError(404, "User not found");
  if (user.isSeller || "isSeller" in data) await sellerChanged(user._id);
  res.json(user);
});

// PUT /users/me/mode  { isSeller, freelancerType }
export const switchMode = asyncHandler(async (req, res) => {
  const isSeller = req.body.isSeller === true || req.body.isSeller === "true";
  const update = { isSeller };
  if (isSeller && ["service", "product"].includes(req.body.freelancerType)) {
    update.freelancerType = req.body.freelancerType;
  }
  const user = await User.findByIdAndUpdate(req.userId, update, { returnDocument: "after" });
  await sellerChanged(req.userId);
  res.json(user);
});

// GET /users/me/deletion-check: what (if anything) prevents deleting the account
export const deletionCheck = asyncHandler(async (req, res) => {
  res.json({ blockers: await deletionBlockers(req.userId) });
});

// DELETE /users/me  { password } (or { confirm: "DELETE" } for accounts without a password)
// DELETE /users/:id  the same, or an admin
export const deleteUser = asyncHandler(async (req, res) => {
  const id = req.params.id === "me" || !req.params.id ? req.userId : req.params.id;
  assertId(id, "User");
  const self = req.userId === String(id);
  if (!self && !req.isAdmin) throw createError(403, "Not Authorized!");
  if (self) {
    const me = await User.findById(id).select("+password");
    if (me.role === "admin") throw createError(400, "An administrator account must be removed by another administrator.");
    const ok =
      me.hasPassword === false ? req.body?.confirm === "DELETE" : bcrypt.compareSync(String(req.body?.password || ""), me.password);
    if (!ok) throw createError(400, me.hasPassword === false ? 'Type DELETE to confirm.' : "Your password is incorrect.");
  }
  await deleteAccount(id, { by: self ? "self" : req.userId });
  if (self) clearAuthCookie(res);
  res.json({ message: "The account was deleted. Personal data was removed; order and payment records are kept for accounting." });
});

// GET /users/me/export: download everything we hold about the user
export const exportMe = asyncHandler(async (req, res) => {
  const data = await exportAccount(req.userId);
  res.set("Content-Disposition", `attachment; filename="freelyslah-data-${req.userId}.json"`);
  res.json(data);
});

// Saved services, products and professionals: ids only, the pages load the cards with ?ids=
const SAVED = { gigs: Gig, products: Product, users: User };
const SAVED_MAX = 200;
const savedOf = (user) => Object.fromEntries(Object.keys(SAVED).map((k) => [k, (user?.saved?.[k] || []).map(String)]));

export const getSaved = asyncHandler(async (req, res) => res.json(savedOf(await User.findById(req.userId).select("saved"))));

export const saveItem = asyncHandler(async (req, res) => {
  const { kind, id } = req.params;
  if (!Object.hasOwn(SAVED, kind)) throw createError(404, "Not found");
  assertId(id, "Item");
  if (!(await SAVED[kind].exists({ _id: id }))) throw createError(404, "Not found");
  await User.updateOne({ _id: req.userId, [`saved.${kind}`]: { $ne: id } }, { $push: { [`saved.${kind}`]: { $each: [id], $slice: -SAVED_MAX } } });
  res.json(savedOf(await User.findById(req.userId).select("saved")));
});

export const unsaveItem = asyncHandler(async (req, res) => {
  const { kind, id } = req.params;
  if (!Object.hasOwn(SAVED, kind)) throw createError(404, "Not found");
  assertId(id, "Item");
  const user = await User.findByIdAndUpdate(req.userId, { $pull: { [`saved.${kind}`]: id } }, { returnDocument: "after" }).select("saved");
  res.json(savedOf(user));
});

// POST /users/me/saved: what a visitor saved before signing in joins the account
export const mergeSaved = asyncHandler(async (req, res) => {
  const user = await User.findById(req.userId).select("saved");
  const now = savedOf(user);
  for (const kind of Object.keys(SAVED)) {
    const given = Array.isArray(req.body?.[kind]) ? req.body[kind].filter((id) => typeof id === "string" && isValidId(id)).slice(0, SAVED_MAX) : [];
    const fresh = given.filter((id) => !now[kind].includes(id));
    if (!fresh.length) continue;
    const real = (await SAVED[kind].find({ _id: { $in: fresh } }).select("_id").lean()).map((d) => String(d._id));
    now[kind] = [...now[kind], ...real].slice(-SAVED_MAX);
  }
  await User.updateOne({ _id: req.userId }, { $set: { saved: now } });
  res.json(now);
});

// Saved projects (freelancer bookmarks)
export const getSavedProjects = asyncHandler(async (req, res) => {
  const user = await User.findById(req.userId).select("savedProjects");
  const projects = await Project.find({ _id: { $in: user?.savedProjects || [] } }).sort({ createdAt: -1 });
  res.json(projects);
});

export const saveProject = asyncHandler(async (req, res) => {
  assertId(req.params.projectId, "Project");
  if (!(await Project.exists({ _id: req.params.projectId }))) throw createError(404, "Project not found");
  const user = await User.findByIdAndUpdate(
    req.userId,
    { $addToSet: { savedProjects: req.params.projectId } },
    { returnDocument: "after" }
  ).select("savedProjects");
  res.json(user.savedProjects);
});

export const unsaveProject = asyncHandler(async (req, res) => {
  const user = await User.findByIdAndUpdate(
    req.userId,
    { $pull: { savedProjects: req.params.projectId } },
    { returnDocument: "after" }
  ).select("savedProjects");
  res.json(user.savedProjects);
});
