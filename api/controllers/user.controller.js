import { z } from "zod";
import { findNear } from "../services/geoSearch.js";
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
import { asyncHandler, assertId, escapeRegex, paginate, pick, toNumber, validate } from "../utils/helpers.js";
import { sellerChanged } from "../services/sellerIndex.js";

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

/** Normalise values sent by the frontend (it sometimes stringifies everything). */
export const normaliseUserInput = (input) => {
  const data = pick(input, EDITABLE_USER_FIELDS);
  for (const [k, v] of Object.entries(data)) if (typeof v === "string") data[k] = cleanString(v).trim?.() ?? v;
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
  const q = req.query;
  const { limit, skip } = paginate(q, { defLimit: 24 });
  const filter = { isSuspended: { $ne: true }, role: { $ne: "admin" }, deletedAt: null };
  if (q.isSeller !== "all") filter.isSeller = q.isSeller === "false" ? false : true;
  // sellers who have not said what they do yet are not listed: a client could not judge them
  if (filter.isSeller) filter.$nor = [{ profileTitle: { $in: [null, ""] }, userOccupation: { $in: [null, ""] }, "userStore.storeName": { $in: [null, ""] } }];
  if (q.freelancerType) filter.freelancerType = q.freelancerType;
  if (q.country) filter.country = new RegExp(`^${escapeRegex(q.country)}$`, "i");
  if (q.city) filter.$or = [{ city: new RegExp(escapeRegex(q.city), "i") }, { state: new RegExp(escapeRegex(q.city), "i") }];
  if (q.skill) filter["userProfile.userSkills.skill"] = new RegExp(escapeRegex(q.skill), "i");
  if (q.search) {
    const rx = new RegExp(escapeRegex(q.search), "i");
    filter.$and = [
      {
        $or: [
          { fname: rx },
          { lname: rx },
          { username: rx },
          { displayName: rx },
          { userOccupation: rx },
          { profileTitle: rx },
          { "userProfile.userSkills.skill": rx },
        ],
      },
    ];
  }
  const maxRate = toNumber(q.maxRate);
  if (maxRate !== undefined) filter.hourlyRateFrom = { $lte: maxRate };

  const sort = q.sort === "rating" ? { ratingCount: -1, ratingSum: -1 } : { isOnline: -1, createdAt: -1 };
  const near = await findNear(User, filter, q, { fields: ["state", "city"], sort, skip, limit, select: PUBLIC_USER_FIELDS });
  if (near) {
    res.set("X-Total-Count", String(near.total));
    return res.json(near.docs);
  }
  const [users, total] = await Promise.all([
    User.find(filter).select(PUBLIC_USER_FIELDS).sort(sort).skip(skip).limit(limit),
    User.countDocuments(filter),
  ]);
  res.set("X-Total-Count", String(total));
  res.json(users);
});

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
