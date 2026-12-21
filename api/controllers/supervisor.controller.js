// Supervisor marketplace: profiles, directory, invitations.
import { z } from "zod";
import User, { USER_CARD_FIELDS } from "../models/user.model.js";
import Project from "../models/project.model.js";
import Review from "../models/review.model.js";
import createError from "../utils/createError.js";
import { asyncHandler, assertId, escapeRegex, validate } from "../utils/helpers.js";
import { notify } from "../services/notify.js";
import { attachUsers } from "../services/users.js";
import { assertQualifiedFor, isQualified, qualifiedFilter, supervisorStats } from "../services/supervision.js";

const list = (max, len = 60) => z.array(z.string().trim().min(1).max(len)).max(max);

const profileSchema = z
  .object({
    enabled: z.boolean(),
    headline: z.string().trim().min(10, "Describe your offer in one line (10+ characters)").max(160),
    bio: z.string().trim().max(3000).optional().default(""),
    categories: list(10).min(1, "Pick at least one category you can supervise"),
    skills: list(30).optional().default([]),
    yearsExperience: z.coerce.number().int().min(0).max(60),
    minFeePercent: z.coerce.number().min(1).max(30),
    maxFeePercent: z.coerce.number().min(1).max(30),
    languages: list(10, 40).optional().default([]),
    certifications: list(10, 120).optional().default([]),
    available: z.boolean().optional().default(true),
  })
  .refine((p) => p.minFeePercent <= p.maxFeePercent, { message: "The minimum fee can't be above the maximum.", path: ["minFeePercent"] });

// Supervising someone else's project needs some experience to be credible
export const MIN_SUPERVISOR_YEARS = 2;

// PUT /supervisors/me
export const updateMyProfile = asyncHandler(async (req, res) => {
  const data = validate(profileSchema, req.body);
  const user = await User.findById(req.userId);
  if (!user) throw createError(404, "User not found.");
  if (data.enabled) {
    if (!user.isSeller) throw createError(400, "Become a freelancer first: supervisors are paid like freelancers.");
    if (!user.emailVerified) throw createError(403, "Verify your email address first.", { code: "EMAIL_NOT_VERIFIED" });
    if (data.yearsExperience < MIN_SUPERVISOR_YEARS) {
      throw createError(400, `Supervisors need at least ${MIN_SUPERVISOR_YEARS} years of experience managing projects.`);
    }
  }
  user.supervisorProfile = { ...data, updatedAt: new Date() };
  await user.save();
  res.json(user.supervisorProfile);
});

// GET /supervisors?category=&q=&wilaya=&maxFee=
export const listSupervisors = asyncHandler(async (req, res) => {
  const q = req.query;
  const filter = { "supervisorProfile.enabled": true, isSuspended: false, deletedAt: null };
  if (q.category) filter["supervisorProfile.categories"] = String(q.category);
  if (q.wilaya) filter.state = String(q.wilaya);
  if (q.maxFee) filter["supervisorProfile.minFeePercent"] = { $lte: Number(q.maxFee) };
  if (q.available === "true") filter["supervisorProfile.available"] = true;
  if (q.verified === "true") Object.assign(filter, qualifiedFilter());
  if (q.q) {
    const rx = new RegExp(escapeRegex(String(q.q).slice(0, 80)), "i");
    filter.$or = [{ "supervisorProfile.headline": rx }, { "supervisorProfile.skills": rx }, { fname: rx }, { lname: rx }];
  }
  const users = await User.find(filter)
    .select(`${USER_CARD_FIELDS} state supervisorProfile supervisorQualifications`)
    .limit(100)
    .lean();
  const stats = await supervisorStats(users.map((u) => u._id));
  // the order is the track record, as before; "verified" is shown and filterable, not ranked
  const out = users
    .map((u) => ({ ...u, verified: isQualified(u), stats: stats[String(u._id)] }))
    .sort((a, b) => b.stats.score - a.stats.score || b.supervisorProfile.yearsExperience - a.supervisorProfile.yearsExperience);
  res.json(out);
});

// GET /supervisors/:id – profile, track record and the clients' reviews of their supervision
export const getSupervisor = asyncHandler(async (req, res) => {
  assertId(req.params.id, "User");
  const user = await User.findOne({ _id: req.params.id, deletedAt: null, isSuspended: false })
    .select(`${USER_CARD_FIELDS} state desc supervisorProfile supervisorQualifications createdAt`)
    .lean();
  if (!user?.supervisorProfile?.enabled) throw createError(404, "This person doesn't offer supervision.");
  const [stats, reviews] = await Promise.all([
    supervisorStats([user._id]),
    Review.find({ sellerId: String(user._id), itemType: "hire", role: "supervisor" }).sort({ createdAt: -1 }).limit(20).lean(),
  ]);
  res.json({ ...user, verified: isQualified(user), stats: stats[String(user._id)], reviews: await attachUsers(reviews, { field: "userId", as: "client" }) });
});

// POST /supervisors/:id/invite { projectId, message } – the client invites a supervisor to apply
export const inviteSupervisor = asyncHandler(async (req, res) => {
  assertId(req.params.id, "User");
  assertId(req.body.projectId, "Project");
  const project = await Project.findById(req.body.projectId);
  if (!project) throw createError(404, "Project not found.");
  if (String(project.userId) !== req.userId) throw createError(403, "Only the client invites a supervisor.");
  if (!project.supervisor?.enabled) throw createError(400, "Turn on the supervisor seat for this project first (Edit project).");
  if (project.supervisor.userId) throw createError(400, "This project already has a supervisor.");
  if (!["open", "in_progress"].includes(project.status)) throw createError(400, "This project is not accepting proposals.");
  const sup = await User.findById(req.params.id).select("supervisorProfile supervisorQualifications isSuspended deletedAt");
  if (!sup?.supervisorProfile?.enabled || sup.isSuspended || sup.deletedAt) throw createError(400, "This person doesn't offer supervision.");
  assertQualifiedFor(project, sup);
  if (req.params.id === req.userId) throw createError(400, "You can't supervise your own project.");
  const workers = [project.hiredFreelancerId, ...project.roles.map((r) => r.freelancerId)];
  if (workers.includes(req.params.id)) throw createError(409, "This person works on the project, so they can't supervise it.", { code: "CONFLICT_OF_INTEREST" });
  if (!project.invited.includes(req.params.id)) project.invited.push(req.params.id);
  await project.save();
  const note = String(req.body.message || "").trim().slice(0, 300);
  notify(req.params.id, {
    type: "project",
    title: "You're invited to supervise a project",
    message: `The client of "${project.title}" invites you to apply as supervisor (${project.supervisor.feePercent}% of the budget).${note ? ` “${note}”` : ""}`,
    link: `/project/${project._id}?role=supervisor`,
  });
  res.json({ invited: true });
});
