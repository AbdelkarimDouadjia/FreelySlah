import User, { PUBLIC_USER_FIELDS } from "../models/user.model.js";
import Gig from "../models/gig.model.js";
import Product from "../models/product.model.js";
import Project from "../models/project.model.js";
import Order from "../models/order.model.js";
import createError from "../utils/createError.js";
import { asyncHandler, assertId, escapeRegex, paginate, pick, toNumber } from "../utils/helpers.js";

// Fields a user may change on their own profile
export const EDITABLE_USER_FIELDS = [
  "username",
  "displayName",
  "fname",
  "lname",
  "email",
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
  "experienceLevel",
  "linkedAccounts",
  "userProfile",
  "userStore",
  "payoutMethod",
  "isOnline",
];

const cleanString = (v) => (v === "undefined" || v === "null" ? "" : v);

/** Normalise values sent by the frontend (it sometimes stringifies everything). */
export const normaliseUserInput = (input) => {
  const data = pick(input, EDITABLE_USER_FIELDS);
  for (const [k, v] of Object.entries(data)) if (typeof v === "string") data[k] = cleanString(v).trim?.() ?? v;
  if (data.isSeller !== undefined) data.isSeller = data.isSeller === true || data.isSeller === "true";
  if (data.isOnline !== undefined) data.isOnline = data.isOnline === true || data.isOnline === "true";
  if (data.email) data.email = String(data.email).toLowerCase();
  if (data.freelancerType && !["service", "product"].includes(data.freelancerType)) data.freelancerType = "";
  if (data.userStore && typeof data.userStore === "object") {
    for (const [k, v] of Object.entries(data.userStore)) data.userStore[k] = cleanString(v);
  }
  if (data.username !== undefined) {
    data.username = String(data.username).trim().replace(/\s+/g, "_").slice(0, 40);
    if (!data.username) delete data.username;
  }
  for (const k of ["hourlyRateFrom", "hourlyRateTo"]) if (k in data) data[k] = toNumber(data[k]) ?? null;
  // Identity number is only editable while not verified by an admin
  return data;
};

const isSelfOrAdmin = (req, id) => req.userId === String(id) || req.isAdmin;

// GET /users  – public talent directory
export const getUsers = asyncHandler(async (req, res) => {
  const q = req.query;
  const { limit, skip } = paginate(q, { defLimit: 24 });
  const filter = { isSuspended: { $ne: true }, role: { $ne: "admin" } };
  if (q.isSeller !== "all") filter.isSeller = q.isSeller === "false" ? false : true;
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
  const query = User.findById(req.params.id);
  if (!isSelfOrAdmin(req, req.params.id)) query.select(PUBLIC_USER_FIELDS);
  const user = await query;
  if (!user || (user.isSuspended && !req.isAdmin)) throw createError(404, "User not found");
  res.json(user);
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
  if (data.username) {
    const taken = await User.exists({ username: data.username, _id: { $ne: id } });
    if (taken) throw createError(409, "This username is already taken.");
  }
  if (data.email) {
    const taken = await User.exists({ email: data.email, _id: { $ne: id } });
    if (taken) throw createError(409, "This email is already in use.");
  }
  const user = await User.findByIdAndUpdate(id, { $set: data }, { new: true, runValidators: true });
  if (!user) throw createError(404, "User not found");
  res.json(user);
});

// PUT /users/me/mode  { isSeller, freelancerType }
export const switchMode = asyncHandler(async (req, res) => {
  const isSeller = req.body.isSeller === true || req.body.isSeller === "true";
  const update = { isSeller };
  if (isSeller && ["service", "product"].includes(req.body.freelancerType)) {
    update.freelancerType = req.body.freelancerType;
  }
  const user = await User.findByIdAndUpdate(req.userId, update, { new: true });
  res.json(user);
});

// DELETE /users/:id
export const deleteUser = asyncHandler(async (req, res) => {
  const id = req.params.id;
  assertId(id, "User");
  if (!isSelfOrAdmin(req, id)) throw createError(403, "Not Authorized!");

  const openOrders = await Order.countDocuments({
    $or: [{ buyerId: id }, { sellerId: id }],
    status: { $in: ["active", "delivered", "disputed"] },
  });
  if (openOrders && !req.isAdmin) {
    throw createError(400, "You have orders in progress. Complete or cancel them before deleting your account.");
  }
  await Promise.all([
    Gig.deleteMany({ userId: id }),
    Product.deleteMany({ userId: id }),
    Project.updateMany({ userId: id, status: "open" }, { status: "closed" }),
    User.findByIdAndDelete(id),
  ]);
  if (req.userId === id) res.clearCookie("accessToken");
  res.json({ message: "User deleted" });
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
    { new: true }
  ).select("savedProjects");
  res.json(user.savedProjects);
});

export const unsaveProject = asyncHandler(async (req, res) => {
  const user = await User.findByIdAndUpdate(
    req.userId,
    { $pull: { savedProjects: req.params.projectId } },
    { new: true }
  ).select("savedProjects");
  res.json(user.savedProjects);
});
