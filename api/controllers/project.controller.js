import Project, { RECRUITING } from "../models/project.model.js";
import Proposal from "../models/proposal.model.js";
import User, { USER_CARD_FIELDS } from "../models/user.model.js";
import createError from "../utils/createError.js";
import { asyncHandler, assertId, escapeRegex, paginate, pick, toNumber } from "../utils/helpers.js";
import { storeFile } from "../services/storage.js";
import { bindFiles, unbindFiles } from "../services/fileAccess.js";
import { attachUsers } from "../services/users.js";
import { findMatchesDetailed, queueMatchNotifications, recommendProjects } from "../services/matching.js";
import { budgetSummary, committedFor } from "../services/projectBudget.js";
import { withTransaction } from "../services/db.js";
import { maybeCompleteProject } from "../services/orders.js";
import { notify } from "../services/notify.js";
import { applyTeam, teamOptions } from "../services/teamOptions.js";
import { roleIsOpen, seatView } from "../services/agents/seats.js";
import { takeRoleBack } from "../services/agents/teamWork.js";
import { topoOrder } from "../services/teamSchedule.js";
import { parseSearch, rankedPage, searchFilter } from "../services/search.js";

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
  "budget",
  "isTeam",
];

const parseJSON = (v, fallback) => {
  if (v === undefined) return undefined;
  if (typeof v !== "string") return v;
  try {
    return JSON.parse(v);
  } catch {
    return fallback;
  }
};
const bool = (v) => v === true || v === "true" || v === "1" || v === 1;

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
  for (const k of ["hourlyRateFrom", "hourlyRateTo", "fixedPrice", "budget"]) {
    if (k in data) data[k] = toNumber(data[k]) ?? null;
  }
  if ("isTeam" in data) data.isTeam = bool(data.isTeam);
  for (const k of ["startDate", "deadline"]) {
    if (!(k in body)) continue;
    const v = body[k] && body[k] !== "null" ? new Date(body[k]) : null;
    if (v && Number.isNaN(v.getTime())) throw createError(400, `The ${k === "deadline" ? "deadline" : "start date"} is not a valid date.`);
    data[k] = v;
  }
  const roles = parseJSON(body.roles, []);
  if (roles !== undefined) {
    if (!Array.isArray(roles)) throw createError(400, "Team roles are invalid.");
    data.roles = roles.slice(0, 12).map((r) => ({
      ...(r._id && { _id: String(r._id) }),
      title: String(r.title || "").trim().slice(0, 120),
      description: String(r.description || "").slice(0, 2000),
      skills: (Array.isArray(r.skills) ? r.skills : String(r.skills || "").split(","))
        .map((x) => String(x).trim())
        .filter(Boolean)
        .slice(0, 15),
      budget: toNumber(r.budget) ?? 0,
      // Role ids, or positions in this list for roles that are new ("0", "1", …)
      dependsOn: (Array.isArray(r.dependsOn) ? r.dependsOn : []).map(String).slice(0, 12),
    }));
  }
  const sup = parseJSON(body.supervisor, null);
  if (sup) {
    data.supervisor = {
      enabled: bool(sup.enabled),
      feePercent: Math.min(30, Math.max(1, toNumber(sup.feePercent) ?? 10)),
      requireVerified: bool(sup.requireVerified),
    };
  }
  return data;
};

/**
 * The client's budget is the hard limit: role shares plus the supervisor's percentage must fit in it.
 * Fixed-price projects use the fixed price as their budget unless a budget is given.
 */
const checkBudget = (project) => {
  if (project.budgetType === "fixed" && !project.budget && project.fixedPrice) project.budget = project.fixedPrice;
  if (!project.isTeam) project.roles = [];
  if ((project.isTeam || project.supervisor?.enabled) && !(project.budget > 0)) {
    throw createError(400, "Set a total budget to build a team or hire a supervisor.");
  }
  if (project.isTeam) {
    if (project.roles.length < 2) throw createError(400, "A team project needs at least 2 roles.");
    for (const r of project.roles) {
      if (!r.title) throw createError(400, "Every role needs a title.");
      if (!(r.budget > 0) && !r.agent) throw createError(400, `Give the role "${r.title}" a budget.`);
    }
    const planned = project.roles.reduce((sum, r) => sum + r.budget, 0) + project.supervisorFee;
    if (planned > project.budget) {
      throw createError(
        400,
        `Roles (${project.roles.reduce((a, r) => a + r.budget, 0)} DZD)${project.supervisorFee ? ` plus the supervisor fee (${project.supervisorFee} DZD)` : ""} exceed the budget of ${project.budget} DZD.`
      );
    }
  }
};

/**
 * Resolves role dependencies (positions become ids, unknown ones are dropped), refuses cycles, and
 * checks the dates: the deadline comes after the start, and a new project's deadline isn't past.
 */
const checkSchedule = (project, { creating = false } = {}) => {
  const ids = project.roles.map((r) => String(r._id));
  project.roles.forEach((r, i) => {
    const deps = (r.dependsOn || []).map((d) => (/^\d+$/.test(d) && Number(d) < ids.length ? ids[Number(d)] : String(d)));
    r.dependsOn = [...new Set(deps.filter((d) => ids.includes(d) && d !== ids[i]))];
  });
  const { order, cycle } = topoOrder(project.roles.map((r) => ({ id: String(r._id), dependsOn: r.dependsOn })));
  if (!order) {
    const names = project.roles.filter((r) => cycle.includes(String(r._id))).map((r) => r.title);
    throw createError(400, `These roles wait for each other in a circle: ${names.join(", ")}.`, { code: "DEPENDENCY_CYCLE", roles: cycle });
  }
  if (project.deadline && project.startDate && project.deadline < project.startDate) {
    throw createError(400, "The deadline must come after the start date.", { code: "DEADLINE_BEFORE_START" });
  }
  const today = new Date(new Date().toISOString().slice(0, 10));
  if (creating && project.deadline && project.deadline < today) throw createError(400, "The deadline is already past.", { code: "DEADLINE_PAST" });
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
  const attachments = await Promise.all((req.files || []).map((f) => storeFile(f, "projects", { ownerId: req.userId })));
  const project = new Project({ ...normalise(req.body), attachments, userId: req.userId });
  checkBudget(project);
  checkSchedule(project, { creating: true });
  await project.save();
  // Private brief attachments become readable by the brief's audience (see fileAccess.js);
  // if the save above failed they stay unattached and the orphan sweep removes them.
  await bindFiles(attachments.map((a) => a.url), { kind: "project", id: project._id });
  // Present the requirements to the freelancers who can do the job
  queueMatchNotifications(project);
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
  await unbindFiles(project.attachments.map((a) => a.url), { kind: "project", id: project._id });
  res.status(200).json({ message: "Project has been deleted!" });
});

export const updateProject = asyncHandler(async (req, res) => {
  const project = await loadOwn(req);
  const data = normalise(req.body);
  const hired = project.roles.filter((r) => !roleIsOpen(r));
  // Once the team is at work, a seat (even one nobody holds) is part of the agreed scope: it is
  // removed only through a scope change the client approves in the workspace, which the team sees
  if (project.status !== "open") {
    const keptIds = new Set((data.roles || []).filter((r) => r._id).map((r) => String(r._id)));
    const dropped = data.roles ? project.roles.filter((r) => roleIsOpen(r) && !keptIds.has(String(r._id))) : [];
    const seatOff = data.supervisor && project.supervisor?.enabled && !project.supervisor?.userId && data.supervisor.enabled === false;
    if (dropped.length || seatOff) {
      throw createError(400, `To remove ${seatOff && !dropped.length ? "the supervisor seat" : `“${(dropped[0] || {}).title}”`} now that work has started, propose a scope change in the workspace and approve it.`, {
        code: "SEAT_REMOVAL_NEEDS_SCOPE_CHANGE",
      });
    }
  }
  if (data.roles) {
    // Filled roles can't be removed or re-priced; keep them as they are
    const incoming = new Map(data.roles.filter((r) => r._id).map((r) => [String(r._id), r]));
    for (const r of hired) {
      const next = incoming.get(String(r._id));
      if (!next && r.agent) throw createError(400, `An agent holds “${r.title}”. Give the role back to people first.`);
      if (!next) throw createError(400, `"${r.title}" is already filled and can't be removed.`);
      if (r.agent) Object.assign(next, { agent: r.agent, skills: r.skills }); // the agent was chosen for these skills
      next.budget = r.budget;
      next.freelancerId = r.freelancerId;
      next.orderId = r.orderId;
    }
  }
  if (data.supervisor && project.supervisor?.userId) delete data.supervisor;
  if ("isTeam" in data && !data.isTeam && hired.length) throw createError(400, "This team already has members.");
  if (data.supervisor) {
    data.supervisor = { userId: project.supervisor?.userId || null, orderId: project.supervisor?.orderId || null, ...data.supervisor };
  }
  project.set(data);
  checkBudget(project);
  checkSchedule(project);
  if (["open", "closed"].includes(req.body.status) && ["open", "closed"].includes(project.status)) {
    project.status = req.body.status;
  }
  const keep = keptAttachments(req.body);
  const dropped = keep ? project.attachments.filter((a) => !keep.includes(String(a._id))) : [];
  if (keep) project.attachments = project.attachments.filter((a) => keep.includes(String(a._id)));
  const added = req.files?.length ? await Promise.all(req.files.map((f) => storeFile(f, "projects", { ownerId: req.userId }))) : [];
  project.attachments.push(...added);
  // Save under the same per-project lock as hiring, so the budget can't drop below what is
  // already committed or reserved by a hire happening at the same moment.
  await withTransaction(async (session) => {
    await Project.updateOne({ _id: project._id }, { $inc: { hireSeq: 1, workRev: 1 } }, { session });
    const used = await committedFor(project._id, session);
    if (project.budget && project.budget < used) {
      throw createError(400, `${used} DZD is already committed to hires, so the budget can't be lower than that.`);
    }
    await project.save({ session });
  });
  await bindFiles(added.map((a) => a.url), { kind: "project", id: project._id });
  await unbindFiles(dropped.map((a) => a.url), { kind: "project", id: project._id });
  // Turning off an unfilled supervisor seat may be the last thing the project was waiting for
  if (project.status === "in_progress") await maybeCompleteProject(project._id);
  res.status(200).json(await Project.findById(project._id));
});

export const getProject = asyncHandler(async (req, res) => {
  assertId(req.params.id, "Project");
  const project = await Project.findByIdAndUpdate(req.params.id, { $inc: { views: 1 } }, { returnDocument: "after" });
  if (!project) throw createError(404, "Project not found!");
  const out = await attachUsers(project, { as: "client" });
  // Team members (and supervisor) shown on the project page
  const memberIds = [...project.roles.map((r) => r.freelancerId), project.supervisor?.userId, project.hiredFreelancerId].filter(Boolean);
  const members = memberIds.length ? await User.find({ _id: { $in: memberIds } }).select(USER_CARD_FIELDS).lean() : [];
  out.members = Object.fromEntries(members.map((m) => [String(m._id), m]));
  out.budgetSummary = await budgetSummary(project);
  out.roles = (out.roles || []).map((r) => ({ ...r, agent: seatView(r.agent) }));
  res.status(200).json(out);
});

const loadForTeam = async (req) => {
  assertId(req.params.id, "Project");
  const project = await Project.findById(req.params.id);
  if (!project) throw createError(404, "Project not found!");
  const isOwner = project.userId.toString() === req.userId;
  const isSupervisor = project.supervisor?.userId === req.userId;
  if (!isOwner && !isSupervisor && !req.isAdmin) throw createError(403, "Only the client or the project supervisor can do this.");
  return { project, isOwner, isSupervisor };
};

// GET /projects/:id/matches?roleId= – freelancers the platform recommends for the project (or one role)
export const getMatches = asyncHandler(async (req, res) => {
  const { project } = await loadForTeam(req);
  const exclude = [project.supervisor?.userId, ...project.roles.map((r) => r.freelancerId)].filter(Boolean);
  const { matches, coverage } = await findMatchesDetailed(project, { roleId: req.query.roleId || undefined, limit: 12, excludeIds: exclude });
  // "exact": provably the best 12 among every eligible seller; "approximate": the candidate pool was
  // truncated and the result can't be proven complete (docs/AI_EVALUATION.md, truncation)
  res.set("X-Match-Coverage", coverage.exactTopK ? "exact" : "approximate");
  const proposals = await Proposal.find({ projectId: String(project._id) }).select("sellerId").lean();
  const applied = new Set(proposals.map((p) => p.sellerId));
  res.json(
    matches.map((m) => ({
      ...m,
      applied: applied.has(String(m.freelancer._id)),
      invited: project.invited.includes(String(m.freelancer._id)),
    }))
  );
});

// POST /projects/:id/invite { userId, roleId?, message? } – ask a freelancer to send a proposal
export const inviteFreelancer = asyncHandler(async (req, res) => {
  const { project } = await loadForTeam(req);
  const userId = String(req.body.userId || "");
  assertId(userId, "User");
  if (!["open", "in_progress"].includes(project.status)) throw createError(400, "This project is not accepting proposals.");
  const freelancer = await User.findById(userId).select("isSeller isSuspended");
  if (!freelancer?.isSeller || freelancer.isSuspended) throw createError(400, "This user can't be invited.");
  const role = req.body.roleId ? project.roles.id(req.body.roleId) : null;
  if (!project.invited.includes(userId)) project.invited.push(userId);
  await project.save();
  const note = String(req.body.message || "").trim().slice(0, 300);
  notify(userId, {
    type: "project",
    title: "You're invited to a project",
    message: `You were invited to apply${role ? ` as ${role.title}` : ""} for "${project.title}".${note ? ` “${note}”` : ""}`,
    link: `/project/${project._id}${role ? `?role=${role._id}` : ""}`,
  });
  res.json({ invited: project.invited });
});

// GET /projects/:id/team-options – best teams from the pending proposals within the money left
export const getTeamOptions = asyncHandler(async (req, res) => {
  const { project } = await loadForTeam(req);
  const keepForPeople = String(req.query.people || "").split(",").filter(Boolean).slice(0, 12);
  res.json(await teamOptions(project, { policy: typeof req.query.policy === "string" && req.query.policy ? req.query.policy : "standard", keepForPeople }));
});

// POST /projects/:id/team-options/apply { picks: [{ proposalId } | { roleId, agent }] } – re-split role
// budgets for a team, and give the chosen roles to agents
export const applyTeamOption = asyncHandler(async (req, res) => {
  const project = await loadOwn(req);
  const picks = (Array.isArray(req.body.picks) ? req.body.picks : [])
    .slice(0, 50)
    .map((p) => (p?.agent ? { roleId: String(p.roleId || ""), agent: String(p.agent) } : { proposalId: String(p?.proposalId || "") }));
  for (const p of picks) if (!p.agent) assertId(p.proposalId, "Proposal");
  const { project: saved, changes, schedules, agents } = await applyTeam(project, picks, req.userId);
  res.json({ project: saved, changes, schedules, agents });
});

// DELETE /projects/:id/roles/:roleId/agent – the client takes a role back from an agent
export const removeRoleAgent = asyncHandler(async (req, res) => {
  const project = await loadOwn(req);
  res.json(await takeRoleBack(project._id, req.userId, req.params.roleId));
});

// GET /projects/recommended – "Best matches" for the logged-in freelancer
export const getRecommended = asyncHandler(async (req, res) => {
  const recs = await recommendProjects(req.userId, { limit: Math.min(Number(req.query.limit) || 20, 50) });
  const withClients = await attachUsers(
    recs.map((r) => r.project),
    { as: "client" }
  );
  res.json(withClients.map((p, i) => ({ ...p, match: { score: recs[i].score, matchedSkills: recs[i].matchedSkills, reasons: recs[i].reasons } })));
});

export const getProjects = asyncHandler(async (req, res) => {
  const q = req.query;
  const { limit, skip } = paginate(q, { defLimit: 30 });
  const filter = {};
  if (q.userId) filter.userId = q.userId;
  // Public listing shows open projects only; owners see all of theirs
  if (q.status) filter.status = q.status;
  else if (!(q.userId && q.userId === req.userId)) {
    filter.$and = [RECRUITING];
  }
  if (q.team === "true") filter.isTeam = true;
  if (q.supervisor === "true") filter["supervisor.enabled"] = true;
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
    filter.$and = [...(filter.$and || []), { $or: [{ budget: range }, { fixedPrice: range }, { hourlyRateTo: range }, { hourlyRateFrom: range }] }];
  }
  const parsed = parseSearch(q.search);
  if (parsed) {
    filter.$and = [...(filter.$and || []), searchFilter(parsed, "projects", { fields: ["title", "description", "skills", "roles.skills"], location: "location" })];
  }

  const [projects, total] = await Promise.all([
    parsed && !(q.sort && q.sort !== "relevance")
      ? rankedPage(Project, filter, parsed, { title: "title", body: "description", sort: { createdAt: -1 }, skip, limit })
      : Project.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit),
    Project.countDocuments(filter),
  ]);
  res.set("X-Total-Count", String(total));
  res.status(200).json(await attachUsers(projects, { as: "client" }));
});
