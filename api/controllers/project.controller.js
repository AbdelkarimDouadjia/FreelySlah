import Project from "../models/project.model.js";
import Proposal from "../models/proposal.model.js";
import createError from "../utils/createError.js";
import { asyncHandler, assertId, escapeRegex, paginate, pick, toNumber } from "../utils/helpers.js";
import { storeFile } from "../services/storage.js";
import { attachUsers } from "../services/users.js";

const FIELDS = [
  "title",
  "description",
  "category",
  "subCategory",
  "skills",
  "budgetType",
  "hourlyRateFrom",
  "hourlyRateTo",
  "fixedPrice",
  "scopeDuration",
  "scopeLevel",
  "scopeHiring",
  "location",
];

/** Multipart forms send arrays as "a,b" or repeated keys and numbers as strings. */
const normalise = (body) => {
  const data = pick(body, FIELDS);
  if (typeof data.skills === "string") {
    try {
      const parsed = JSON.parse(data.skills);
      data.skills = Array.isArray(parsed) ? parsed : [String(parsed)];
    } catch {
      data.skills = data.skills.split(",").map((s) => s.trim()).filter(Boolean);
    }
  }
  for (const k of ["hourlyRateFrom", "hourlyRateTo", "fixedPrice"]) {
    if (k in data) data[k] = toNumber(data[k]) ?? null;
  }
  return data;
};

const keptAttachments = (body) => {
  if (body.keepAttachments === undefined) return undefined;
  try {
    const v = typeof body.keepAttachments === "string" ? JSON.parse(body.keepAttachments) : body.keepAttachments;
    return Array.isArray(v) ? v.map(String) : [];
  } catch {
    return [];
  }
};

export const createProject = asyncHandler(async (req, res) => {
  const attachments = await Promise.all((req.files || []).map((f) => storeFile(f, "projects")));
  const project = await Project.create({ ...normalise(req.body), attachments, userId: req.userId });
  res.status(201).json(project);
});

const loadOwn = async (req) => {
  assertId(req.params.id, "Project");
  const project = await Project.findById(req.params.id);
  if (!project) throw createError(404, "Project not found!");
  if (project.userId.toString() !== req.userId && !req.isAdmin) {
    throw createError(403, "You can only manage your own projects!");
  }
  return project;
};

export const deleteProject = asyncHandler(async (req, res) => {
  const project = await loadOwn(req);
  if (project.status === "in_progress") {
    throw createError(400, "This project is in progress. Complete or cancel the order first.");
  }
  await Proposal.deleteMany({ projectId: String(project._id), status: "pending" });
  await project.deleteOne();
  res.status(200).json({ message: "Project has been deleted!" });
});

export const updateProject = asyncHandler(async (req, res) => {
  const project = await loadOwn(req);
  project.set(normalise(req.body));
  if (["open", "closed"].includes(req.body.status) && ["open", "closed"].includes(project.status)) {
    project.status = req.body.status;
  }
  const keep = keptAttachments(req.body);
  if (keep) project.attachments = project.attachments.filter((a) => keep.includes(String(a._id)));
  if (req.files?.length) {
    const added = await Promise.all(req.files.map((f) => storeFile(f, "projects")));
    project.attachments.push(...added);
  }
  await project.save();
  res.status(200).json(project);
});

export const getProject = asyncHandler(async (req, res) => {
  assertId(req.params.id, "Project");
  const project = await Project.findByIdAndUpdate(req.params.id, { $inc: { views: 1 } }, { new: true });
  if (!project) throw createError(404, "Project not found!");
  res.status(200).json(await attachUsers(project, { as: "client" }));
});

export const getProjects = asyncHandler(async (req, res) => {
  const q = req.query;
  const { limit, skip } = paginate(q, { defLimit: 30 });
  const filter = {};
  if (q.userId) filter.userId = q.userId;
  // Public listing shows open projects only; owners see all of theirs
  if (q.status) filter.status = q.status;
  else if (!(q.userId && q.userId === req.userId)) filter.status = "open";
  const category = q.cat || q.category;
  if (category && category !== "All") filter.category = new RegExp(`^${escapeRegex(category)}$`, "i");
  if (q.subCat) filter.subCategory = q.subCat;
  if (q.skills) filter.skills = { $in: String(q.skills).split(",").map((s) => new RegExp(`^${escapeRegex(s.trim())}$`, "i")) };
  if (q.budgetType) filter.budgetType = q.budgetType;
  if (q.scopeDuration) filter.scopeDuration = q.scopeDuration;
  if (q.scopeLevel) filter.scopeLevel = q.scopeLevel;
  if (q.scopeHiring) filter.scopeHiring = q.scopeHiring;
  if (q.location) filter.location = new RegExp(escapeRegex(q.location), "i");
  const min = toNumber(q.min);
  const max = toNumber(q.max);
  if (min !== undefined || max !== undefined) {
    const range = { ...(min !== undefined && { $gte: min }), ...(max !== undefined && { $lte: max }) };
    filter.$or = [{ fixedPrice: range }, { hourlyRateTo: range }, { hourlyRateFrom: range }];
  }
  if (q.search) {
    const rx = new RegExp(escapeRegex(q.search), "i");
    filter.$and = [{ $or: [{ title: rx }, { description: rx }, { skills: rx }, { category: rx }] }];
  }

  const [projects, total] = await Promise.all([
    Project.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit),
    Project.countDocuments(filter),
  ]);
  res.set("X-Total-Count", String(total));
  res.status(200).json(await attachUsers(projects, { as: "client" }));
});
