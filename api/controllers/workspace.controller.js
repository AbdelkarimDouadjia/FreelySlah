import { z } from "zod";
import { claimFiles } from "../services/fileAccess.js";
import Project from "../models/project.model.js";
import { ACCEPTED_MESSAGE, projectLifecycle, workChange } from "../services/projectLifecycle.js";
import { maybeCompleteProject } from "../services/orders.js";
import User, { USER_CARD_FIELDS } from "../models/user.model.js";
import Contract from "../models/contract.model.js";
import Order from "../models/order.model.js";
import SupervisorReport from "../models/supervisorReport.model.js";
import { Activity, PRIORITIES, ProjectDocument, Risk, ScopeChange, Task } from "../models/workspace.model.js";
import createError from "../utils/createError.js";
import { asyncHandler, assertId, validate } from "../utils/helpers.js";
import { notify } from "../services/notify.js";
import { teamMembers } from "../services/teamChat.js";
import { seatView } from "../services/agents/seats.js";
import {
  PERMISSIONS,
  assertMove,
  can,
  createsCycle,
  loadWorkspace,
  log,
  notifyTeam,
  openDependencies,
  progress,
} from "../services/workspace.js";

const id = z.string().regex(/^[a-f0-9]{24}$/i, "Invalid id");

/** Tasks and scope are frozen once the client accepted the project. */
const assertNotAccepted = (project) => {
  if (project.acceptance?.at) throw createError(409, ACCEPTED_MESSAGE, { code: "PROJECT_ACCEPTED" });
};
const file = z.object({ fileName: z.string().max(300), fileType: z.string().max(100).optional(), url: z.string().url().max(2000), size: z.number().optional() });
const date = z.coerce.date().nullable().optional();
const wsLink = (project, tab = "") => `/project/${project._id}/workspace${tab ? `?tab=${tab}` : ""}`;

const findIn = async (Model, docId, project, what) => {
  assertId(docId, what);
  const doc = await Model.findOne({ _id: docId, projectId: String(project._id) });
  if (!doc) throw createError(404, `${what} not found.`);
  return doc;
};

// GET /workspace/:projectId
export const getWorkspace = asyncHandler(async (req, res) => {
  assertId(req.params.projectId, "Project");
  const { project, role } = await loadWorkspace(req.params.projectId, req);
  const pid = String(project._id);
  const [tasks, documents, scopeChanges, risks, contracts, summary, reports] = await Promise.all([
    Task.find({ projectId: pid }).sort({ order: 1, createdAt: 1 }).lean(),
    ProjectDocument.find({ projectId: pid, archived: false }).sort({ updatedAt: -1 }).lean(),
    ScopeChange.find({ projectId: pid }).sort({ createdAt: -1 }).lean(),
    Risk.find({ projectId: pid }).sort({ status: 1, updatedAt: -1 }).lean(),
    Contract.find({ projectId: pid, status: { $in: ["pending", "active", "completed"] } }).select("title freelancerId milestones status").lean(),
    progress(pid),
    SupervisorReport.find({ projectId: pid }).sort({ createdAt: -1 }).limit(50).lean(),
  ]);
  const memberIds = [...new Set(teamMembers(project))];
  const users = await User.find({ _id: { $in: memberIds } }).select(USER_CARD_FIELDS).lean();
  const memberRole = (uid) =>
    uid === String(project.userId)
      ? "client"
      : uid === project.supervisor?.userId
        ? "supervisor"
        : project.roles.find((r) => r.freelancerId === uid)?.title || "freelancer";
  res.json({
    project: {
      _id: pid,
      title: project.title,
      status: project.status,
      isTeam: project.isTeam,
      hasTeamChat: project.isTeam || !!project.supervisor?.userId,
      roles: project.roles.map((r) => ({ _id: r._id, title: r.title, freelancerId: r.freelancerId, agent: seatView(r.agent) })),
      supervisorSeat: project.supervisor?.enabled ? { filled: !!project.supervisor.userId } : null,
      acceptance: project.acceptance || null,
    },
    lifecycle: await projectLifecycle(project),
    role,
    permissions: PERMISSIONS[role],
    members: users.map((u) => ({ ...u, workspaceRole: memberRole(String(u._id)) })),
    tasks,
    documents,
    scopeChanges,
    risks: risks.map((r) => ({ ...r, score: r.likelihood * r.impact })),
    milestones: contracts.flatMap((c) =>
      c.milestones.filter((m) => !m.cancelled).map((m) => ({ contractId: String(c._id), milestoneId: String(m._id), title: `${c.title} · ${m.title}` }))
    ),
    progress: summary,
    reports,
  });
});

// GET /workspace/:projectId/activity?before=<iso>
export const getActivity = asyncHandler(async (req, res) => {
  assertId(req.params.projectId, "Project");
  const { project } = await loadWorkspace(req.params.projectId, req);
  const filter = { projectId: String(project._id) };
  if (req.query.before) filter.createdAt = { $lt: new Date(req.query.before) };
  const items = await Activity.find(filter).sort({ createdAt: -1 }).limit(50).lean();
  res.json(items);
});

// ---------- tasks ----------

const taskFields = {
  title: z.string().trim().min(2).max(200),
  description: z.string().trim().max(5000),
  acceptanceCriteria: z.array(z.string().trim().min(1).max(300)).max(20),
  assigneeId: z.string().nullable(),
  roleId: z.string().nullable(),
  dependsOn: z.array(id).max(30),
  priority: z.enum(PRIORITIES),
  dueDate: date,
  estimateHours: z.coerce.number().min(0).max(10000).nullable(),
  milestone: z.object({ contractId: id, milestoneId: id }).nullable(),
};

/** Checks shared by create and update: assignee, role, milestone and dependencies. */
const checkTask = async (project, role, userId, data, taskId = null) => {
  const members = teamMembers(project);
  if (data.assigneeId) {
    if (!members.includes(data.assigneeId) || data.assigneeId === String(project.userId)) {
      throw createError(400, "Tasks can be assigned to the hired freelancers or the supervisor.");
    }
    if (!can(role, "task.manage") && data.assigneeId !== userId) throw createError(403, "You can only assign tasks to yourself.");
  }
  if (data.roleId && !project.roles.id(data.roleId)) throw createError(400, "Unknown role.");
  if (data.milestone) {
    const c = await Contract.findOne({ _id: data.milestone.contractId, projectId: String(project._id) }).select("milestones").lean();
    if (!c?.milestones.some((m) => String(m._id) === data.milestone.milestoneId)) throw createError(400, "Unknown milestone.");
  }
  if (data.dependsOn?.length) {
    const deps = [...new Set(data.dependsOn)];
    if (taskId && deps.includes(String(taskId))) throw createError(400, "A task can't depend on itself.");
    const found = await Task.countDocuments({ _id: { $in: deps }, projectId: String(project._id) });
    if (found !== deps.length) throw createError(400, "A dependency is not a task of this project.");
    if (await createsCycle(project._id, taskId, deps)) throw createError(400, "These dependencies would create a cycle.");
    data.dependsOn = deps;
  }
};

const applyMilestone = (data) => {
  if (data.milestone === undefined) return data;
  const { milestone, ...rest } = data;
  return { ...rest, contractId: milestone?.contractId || null, milestoneId: milestone?.milestoneId || null };
};

export const createTask = asyncHandler(async (req, res) => {
  const { project, role } = await loadWorkspace(req.params.projectId, req, "task.create");
  const data = validate(
    z.object({ ...taskFields, description: taskFields.description.optional().default("") }).partial().required({ title: true }),
    req.body
  );
  assertNotAccepted(project);
  if (!can(role, "task.manage") && data.assigneeId === undefined) data.assigneeId = req.userId; // freelancers create their own tasks
  await checkTask(project, role, req.userId, data);
  const count = await Task.countDocuments({ projectId: String(project._id) });
  if (count >= 500) throw createError(400, "A project can have at most 500 tasks.");
  const task = await workChange(project._id, async (session) => {
    const [t] = await Task.create([{ ...applyMilestone(data), projectId: String(project._id), createdBy: req.userId, order: count }], { session });
    return t;
  });
  log(project._id, req.userId, "task.created", `created the task “${task.title}”`, { kind: "task", id: String(task._id) });
  if (task.assigneeId && task.assigneeId !== req.userId) {
    notify(task.assigneeId, { type: "project", title: "New task for you", message: `“${task.title}” on ${project.title}`, link: wsLink(project) });
  }
  res.status(201).json(task);
});

export const updateTask = asyncHandler(async (req, res) => {
  const { project, role } = await loadWorkspace(req.params.projectId, req, "task.create");
  const task = await findIn(Task, req.params.taskId, project, "Task");
  const manager = can(role, "task.manage");
  if (!manager && task.createdBy !== req.userId && task.assigneeId !== req.userId) throw createError(403, "You can only edit your own tasks.");
  assertNotAccepted(project);
  if (["done", "cancelled"].includes(task.status) && !manager) throw createError(400, `This task is ${task.status}.`);
  const data = validate(z.object(taskFields).partial(), req.body);
  if (data.assigneeId !== undefined && !manager && data.assigneeId !== req.userId && data.assigneeId !== task.assigneeId) {
    throw createError(403, "Only the client or the supervisor can reassign tasks.");
  }
  await checkTask(project, role, req.userId, data, task._id);
  const before = task.assigneeId;
  const updated = await Task.findOneAndUpdate({ _id: task._id, rev: task.rev }, { $set: applyMilestone(data), $inc: { rev: 1 } }, { returnDocument: "after" });
  if (!updated) throw createError(409, "This task changed meanwhile. Reload and try again.");
  if (data.assigneeId !== undefined && data.assigneeId !== before) {
    log(project._id, req.userId, "task.assigned", `assigned “${updated.title}”${updated.assigneeId ? "" : " to nobody"}`, { kind: "task", id: String(task._id) });
    if (updated.assigneeId && updated.assigneeId !== req.userId) {
      notify(updated.assigneeId, { type: "project", title: "Task assigned to you", message: `“${updated.title}” on ${project.title}`, link: wsLink(project) });
    }
  } else {
    log(project._id, req.userId, "task.updated", `updated the task “${updated.title}”`, { kind: "task", id: String(task._id) });
  }
  res.json(updated);
});

// POST /tasks/:taskId/move { to, reason }
export const moveTask = asyncHandler(async (req, res) => {
  const { project, role } = await loadWorkspace(req.params.projectId, req);
  const task = await findIn(Task, req.params.taskId, project, "Task");
  const { to, reason } = validate(
    z.object({ to: z.enum(["todo", "in_progress", "blocked", "cancelled", "done"]), reason: z.string().trim().max(1000).optional().default("") }),
    req.body
  );
  if (to === "done") throw createError(400, "A task is done when its submitted work is approved.");
  assertNotAccepted(project);
  assertMove(task, to, role, req.userId);
  if (to === "in_progress") {
    const open = await openDependencies(task);
    if (open.length) throw createError(400, `Waiting for: ${open.map((t) => `“${t.title}”`).join(", ")}.`);
  }
  if (to === "blocked" && !reason) throw createError(400, "Say what blocks this task.");
  const set = { status: to, blockedReason: to === "blocked" ? reason : "", ...(to !== "done" && { completedAt: null }) };
  // one transaction with the work counter: a task can't be reopened behind an acceptance
  const updated = await workChange(project._id, async (session) => {
    const u = await Task.findOneAndUpdate({ _id: task._id, status: task.status, rev: task.rev }, { $set: set, $inc: { rev: 1 } }, { returnDocument: "after", session });
    if (!u) throw createError(409, "This task changed meanwhile. Reload and try again.");
    return u;
  });
  log(project._id, req.userId, `task.${to}`, `moved “${task.title}” to ${to.replace("_", " ")}${reason ? `: ${reason}` : ""}`, { kind: "task", id: String(task._id) });
  if (to === "blocked") notifyTeam(project, req.userId, { type: "project", title: "Task blocked", message: `“${task.title}”: ${reason}`, link: wsLink(project) });
  res.json(updated);
});

// POST /tasks/:taskId/submit { note, files, links }
export const submitTask = asyncHandler(async (req, res) => {
  const { project } = await loadWorkspace(req.params.projectId, req);
  const task = await findIn(Task, req.params.taskId, project, "Task");
  if (task.assigneeId !== req.userId) throw createError(403, "Only the assignee submits the work.");
  if (!["todo", "in_progress"].includes(task.status)) throw createError(400, `A task that is ${task.status.replace("_", " ")} can't be submitted.`);
  const open = await openDependencies(task);
  if (open.length) throw createError(400, `Finish the dependencies first: ${open.map((t) => `“${t.title}”`).join(", ")}.`);
  const sub = validate(
    z.object({
      note: z.string().trim().max(5000).optional().default(""),
      files: z.array(file).max(20).optional().default([]),
      links: z.array(z.string().url().max(2000)).max(20).optional().default([]),
    }),
    req.body
  );
  if (!sub.note && !sub.files.length && !sub.links.length) throw createError(400, "Describe the work or attach a file or link.");
  sub.files = await claimFiles(sub.files, req.userId, { kind: "workspace", id: project._id });
  const updated = await Task.findOneAndUpdate(
    { _id: task._id, status: task.status, rev: task.rev },
    { $set: { status: "review" }, $push: { submissions: { ...sub, by: req.userId } }, $inc: { rev: 1 } },
    { returnDocument: "after" }
  );
  if (!updated) throw createError(409, "This task changed meanwhile. Reload and try again.");
  log(project._id, req.userId, "task.submitted", `submitted “${task.title}” for review`, { kind: "task", id: String(task._id) });
  const reviewers = [String(project.userId), project.supervisor?.userId].filter(Boolean);
  for (const r of reviewers) notify(r, { type: "project", title: "Work submitted for review", message: `“${task.title}” on ${project.title}`, link: wsLink(project) });
  res.json(updated);
});

// POST /tasks/:taskId/review { decision: approve | changes, note }
export const reviewTask = asyncHandler(async (req, res) => {
  const { project } = await loadWorkspace(req.params.projectId, req, "task.review");
  const task = await findIn(Task, req.params.taskId, project, "Task");
  if (task.status !== "review") throw createError(400, "This task isn't waiting for a review.");
  const { decision, note } = validate(z.object({ decision: z.enum(["approve", "changes"]), note: z.string().trim().max(3000).optional().default("") }), req.body);
  if (decision === "changes" && note.length < 3) throw createError(400, "Explain what should change.");
  if (task.submissions.at(-1)?.by === req.userId) throw createError(403, "You can't review your own submission.");
  const last = task.submissions.length - 1;
  const approved = decision === "approve";
  const updated = await Task.findOneAndUpdate(
    { _id: task._id, status: "review", rev: task.rev },
    {
      $set: {
        status: approved ? "done" : "in_progress",
        completedAt: approved ? new Date() : null,
        [`submissions.${last}.review`]: { decision: approved ? "approved" : "changes_requested", by: req.userId, note, at: new Date() },
      },
      $inc: { rev: 1, ...(approved ? {} : { revisionCount: 1 }) },
    },
    { returnDocument: "after" }
  );
  if (!updated) throw createError(409, "This task changed meanwhile. Reload and try again.");
  log(project._id, req.userId, approved ? "task.approved" : "task.changes_requested", `${approved ? "approved" : "asked for changes on"} “${task.title}”${note ? `: ${note}` : ""}`, {
    kind: "task",
    id: String(task._id),
  });
  if (task.assigneeId) {
    notify(task.assigneeId, {
      type: "project",
      title: approved ? "Work approved" : "Changes requested",
      message: `“${task.title}”${note ? `: ${note}` : ""}`,
      link: wsLink(project),
    });
  }
  res.json(updated);
});

// ---------- documents ----------

export const createDocument = asyncHandler(async (req, res) => {
  const { project } = await loadWorkspace(req.params.projectId, req, "doc.write");
  const data = validate(
    z.object({
      title: z.string().trim().min(2).max(200),
      kind: z.enum(["brief", "spec", "design", "contract", "report", "deliverable", "other"]).optional().default("other"),
      taskId: id.nullable().optional(),
      file,
      note: z.string().trim().max(1000).optional().default(""),
    }),
    req.body
  );
  if (data.taskId) await findIn(Task, data.taskId, project, "Task");
  [data.file] = await claimFiles([data.file], req.userId, { kind: "workspace", id: project._id });
  const doc = await ProjectDocument.create({
    projectId: String(project._id),
    title: data.title,
    kind: data.kind,
    taskId: data.taskId || null,
    createdBy: req.userId,
    versions: [{ file: data.file, note: data.note, by: req.userId }],
  });
  log(project._id, req.userId, "doc.added", `added the document “${doc.title}”`, { kind: "document", id: String(doc._id) });
  res.status(201).json(doc);
});

export const addVersion = asyncHandler(async (req, res) => {
  const { project } = await loadWorkspace(req.params.projectId, req, "doc.write");
  const doc = await findIn(ProjectDocument, req.params.docId, project, "Document");
  if (doc.archived) throw createError(400, "This document is archived.");
  const v = validate(z.object({ file, note: z.string().trim().max(1000).optional().default("") }), req.body);
  if (doc.versions.length >= 50) throw createError(400, "A document keeps at most 50 versions.");
  [v.file] = await claimFiles([v.file], req.userId, { kind: "workspace", id: project._id });
  doc.versions.push({ ...v, by: req.userId });
  await doc.save();
  log(project._id, req.userId, "doc.version", `uploaded version ${doc.versions.length} of “${doc.title}”${v.note ? `: ${v.note}` : ""}`, {
    kind: "document",
    id: String(doc._id),
  });
  res.json(doc);
});

export const archiveDocument = asyncHandler(async (req, res) => {
  const { project, role } = await loadWorkspace(req.params.projectId, req, "doc.write");
  const doc = await findIn(ProjectDocument, req.params.docId, project, "Document");
  if (doc.createdBy !== req.userId && role !== "client") throw createError(403, "Only who added it or the client can archive a document.");
  doc.archived = true;
  await doc.save();
  log(project._id, req.userId, "doc.archived", `archived “${doc.title}”`, { kind: "document", id: String(doc._id) });
  res.json(doc);
});

// ---------- scope changes ----------

export const proposeScope = asyncHandler(async (req, res) => {
  const { project } = await loadWorkspace(req.params.projectId, req, "scope.propose");
  const data = validate(
    z.object({
      title: z.string().trim().min(3).max(200),
      description: z.string().trim().max(5000).optional().default(""),
      costImpact: z.coerce.number().int().min(-10_000_000).max(10_000_000).optional().default(0),
      daysImpact: z.coerce.number().int().min(-365).max(365).optional().default(0),
      // Removing a seat nobody holds: once the team is at work this is the only way to drop a
      // role (or the supervisor seat), so the change is visible to the team and decided by the client
      action: z
        .object({ kind: z.enum(["remove_role", "remove_supervisor"]), roleId: z.string().trim().max(40).optional() })
        .optional(),
    }),
    req.body
  );
  assertNotAccepted(project);
  if (data.action) data.action = { ...data.action, ...seatToRemove(project, data.action) };
  const sc = await workChange(project._id, async (session) => {
    const [created] = await ScopeChange.create([{ ...data, projectId: String(project._id), proposedBy: req.userId }], { session });
    return created;
  });
  log(project._id, req.userId, "scope.proposed", `proposed a scope change: “${sc.title}”`, { kind: "scope", id: String(sc._id) });
  notifyTeam(project, req.userId, { type: "project", title: "Scope change proposed", message: `“${sc.title}” on ${project.title}`, link: wsLink(project, "scope") });
  res.status(201).json(sc);
});

export const adviseScope = asyncHandler(async (req, res) => {
  const { project } = await loadWorkspace(req.params.projectId, req, "scope.advise");
  const sc = await findIn(ScopeChange, req.params.scopeId, project, "Scope change");
  if (sc.status !== "proposed") throw createError(400, `This change is already ${sc.status}.`);
  const { recommendation, note } = validate(z.object({ recommendation: z.enum(["approve", "reject"]), note: z.string().trim().max(2000).optional().default("") }), req.body);
  sc.supervisorAdvice = { by: req.userId, recommendation, note, at: new Date() };
  await sc.save();
  log(project._id, req.userId, "scope.advised", `recommends to ${recommendation} “${sc.title}”${note ? `: ${note}` : ""}`, { kind: "scope", id: String(sc._id) });
  notify(String(project.userId), {
    type: "project",
    title: "Your supervisor advises on a scope change",
    message: `Recommendation: ${recommendation} “${sc.title}”`,
    link: wsLink(project, "scope"),
  });
  res.json(sc);
});

/** The unfilled seat a removal refers to (and its title), or a 400. */
const seatToRemove = (project, action) => {
  if (action.kind === "remove_supervisor") {
    if (!project.supervisor?.enabled) throw createError(400, "This project has no supervisor seat.");
    if (project.supervisor.userId) throw createError(400, "The supervisor seat is held. End their order or contract instead.");
    return { roleId: null, roleTitle: "Supervisor" };
  }
  const role = (project.roles || []).find((r) => String(r._id) === String(action.roleId || ""));
  if (!role) throw createError(400, "Choose the role to remove.");
  if (role.agent) throw createError(400, `An agent holds “${role.title}”. Give the role back to people first.`);
  if (role.freelancerId) throw createError(400, `“${role.title}” is filled. End that freelancer's order or contract instead.`);
  return { roleId: String(role._id), roleTitle: role.title };
};

/** Apply an approved seat removal inside the decision's transaction. */
const removeSeat = async (projectId, action, session) => {
  const project = await Project.findById(projectId).session(session);
  const seat = action.kind === "remove_supervisor" ? { "seat.kind": "supervisor" } : { "seat.kind": "work", "seat.roleId": action.roleId };
  const busy =
    (await Order.exists({ projectId: String(projectId), status: "pending_payment", ...seat }).session(session)) ||
    (await Contract.exists({ projectId: String(projectId), status: "pending", ...seat }).session(session));
  if (busy) throw createError(409, "A hire for this seat is being paid right now. Wait for it to finish or be cancelled.");
  if (action.kind === "remove_supervisor") {
    if (project.supervisor?.userId) throw createError(409, "The supervisor seat was filled meanwhile.");
    project.supervisor.enabled = false;
  } else {
    const role = project.roles.id(action.roleId);
    if (!role) throw createError(409, "This role no longer exists.");
    if (role.freelancerId || role.agent) throw createError(409, `“${role.title}” was filled meanwhile.`);
    project.roles.pull(role._id);
  }
  await project.save({ session });
};

export const decideScope = asyncHandler(async (req, res) => {
  const { project, role } = await loadWorkspace(req.params.projectId, req);
  const sc = await findIn(ScopeChange, req.params.scopeId, project, "Scope change");
  const { decision, note } = validate(z.object({ decision: z.enum(["approve", "reject", "withdraw"]), note: z.string().trim().max(2000).optional().default("") }), req.body);
  if (decision === "withdraw" ? sc.proposedBy !== req.userId : !can(role, "scope.decide")) {
    throw createError(403, decision === "withdraw" ? "Only who proposed it can withdraw it." : "Only the client decides on scope changes.");
  }
  const status = { approve: "approved", reject: "rejected", withdraw: "withdrawn" }[decision];
  const decide = async (session = null) => {
    const u = await ScopeChange.findOneAndUpdate(
      { _id: sc._id, status: "proposed" },
      { $set: { status, decidedBy: req.userId, decidedAt: new Date(), decisionNote: note } },
      { returnDocument: "after", session }
    );
    if (!u) throw createError(409, "This change was already decided.");
    if (status === "approved" && u.action?.kind) await removeSeat(project._id, u.action, session);
    return u;
  };
  // An approved seat removal changes the team: same transaction, same work counter as acceptance
  const updated = status === "approved" && sc.action?.kind ? await workChange(project._id, decide) : await decide();
  if (updated.action?.kind && status === "approved") {
    log(project._id, req.userId, "scope.seat_removed", `removed the unfilled seat “${updated.action.roleTitle}”`, { kind: "scope", id: String(sc._id) });
    await maybeCompleteProject(project._id);
  }
  log(project._id, req.userId, `scope.${status}`, `${status} the scope change “${sc.title}”${note ? `: ${note}` : ""}`, { kind: "scope", id: String(sc._id) });
  notifyTeam(project, req.userId, {
    type: "project",
    title: `Scope change ${status}`,
    message: `“${sc.title}”${status === "approved" && sc.costImpact > 0 ? `. Extra cost (${sc.costImpact} DZD) is agreed through a contract change or a new hire.` : ""}`,
    link: wsLink(project, "scope"),
  });
  res.json(updated);
});

// ---------- risks ----------

const riskFields = {
  title: z.string().trim().min(3).max(200),
  description: z.string().trim().max(3000),
  likelihood: z.coerce.number().int().min(1).max(5),
  impact: z.coerce.number().int().min(1).max(5),
  mitigation: z.string().trim().max(3000),
  ownerId: z.string().nullable(),
  status: z.enum(["open", "mitigating", "closed"]),
  taskId: id.nullable(),
};

const checkRisk = async (project, data) => {
  if (data.ownerId && !teamMembers(project).includes(data.ownerId)) throw createError(400, "The owner must be part of the project.");
  if (data.taskId) await findIn(Task, data.taskId, project, "Task");
};

export const createRisk = asyncHandler(async (req, res) => {
  const { project } = await loadWorkspace(req.params.projectId, req, "risk.write");
  const data = validate(z.object(riskFields).partial().required({ title: true }), req.body);
  await checkRisk(project, data);
  const risk = await Risk.create({ ...data, projectId: String(project._id), raisedBy: req.userId });
  const score = risk.likelihood * risk.impact;
  log(project._id, req.userId, "risk.raised", `raised the risk “${risk.title}” (score ${score}/25)`, { kind: "risk", id: String(risk._id) });
  if (score >= 15) notifyTeam(project, req.userId, { type: "project", title: "High risk raised", message: `“${risk.title}” on ${project.title}`, link: wsLink(project, "risks") });
  res.status(201).json(risk);
});

export const updateRisk = asyncHandler(async (req, res) => {
  const { project, role } = await loadWorkspace(req.params.projectId, req, "risk.write");
  const risk = await findIn(Risk, req.params.riskId, project, "Risk");
  if (!can(role, "risk.manage") && ![risk.raisedBy, risk.ownerId].includes(req.userId)) throw createError(403, "Only who raised it, its owner, the client or the supervisor can update this risk.");
  const data = validate(z.object(riskFields).partial(), req.body);
  await checkRisk(project, data);
  Object.assign(risk, data);
  await risk.save();
  log(project._id, req.userId, "risk.updated", `updated the risk “${risk.title}” (${risk.status})`, { kind: "risk", id: String(risk._id) });
  res.json(risk);
});

// ---------- final acceptance ----------

// POST /workspace/:projectId/accept { note } – the client signs off the delivered project
export const acceptProject = asyncHandler(async (req, res) => {
  const { project } = await loadWorkspace(req.params.projectId, req, "accept");
  if (project.acceptance?.at) throw createError(400, "The project was already accepted.");
  const { note } = validate(z.object({ note: z.string().trim().max(3000).optional().default("") }), req.body);
  // Read the work counter first: if a task, scope change or amendment appears while the checks
  // run, the conditional update below fails instead of accepting unfinished work.
  const rev = project.workRev || 0;
  const state = await projectLifecycle(project);
  if (state.blockers.length) {
    throw createError(400, state.blockers.map((b) => b.message).join(" "), { code: "ACCEPTANCE_BLOCKED", blockers: state.blockers });
  }
  const acceptance = { at: new Date(), by: req.userId, note, tasks: state.progress.total };
  const updated = await Project.findOneAndUpdate(
    { _id: project._id, "acceptance.at": null, workRev: rev },
    { $set: { acceptance } },
    { returnDocument: "after" }
  );
  if (!updated) throw createError(409, "The project changed while you were accepting it. Reload and check again.");
  log(project._id, req.userId, "project.accepted", `accepted the project (${state.progress.total} tasks done)${note ? `: ${note}` : ""}`);
  const left = state.pending.map((x) => x.message).join(" ");
  notifyTeam(updated, req.userId, {
    type: "project",
    title: "Project accepted",
    message: `The client accepted “${project.title}”.${left ? ` Still open: ${left}` : ""}`,
    link: wsLink(project),
  });
  await maybeCompleteProject(project._id);
  res.json({ ...updated.acceptance.toObject(), pending: state.pending });
});

// ---------- supervisor reports ----------

// POST /workspace/:projectId/reports – the supervisor's status report to the client
export const createReport = asyncHandler(async (req, res) => {
  const { project } = await loadWorkspace(req.params.projectId, req, "report.write");
  const data = validate(
    z.object({
      health: z.enum(["on_track", "at_risk", "off_track"]),
      progressPercent: z.coerce.number().int().min(0).max(100),
      summary: z.string().trim().min(20, "Summarise the period (20+ characters)").max(5000),
      done: z.string().trim().max(3000).optional().default(""),
      next: z.string().trim().max(3000).optional().default(""),
      blockers: z.string().trim().max(3000).optional().default(""),
      recommendations: z.string().trim().max(3000).optional().default(""),
    }),
    req.body
  );
  const report = await SupervisorReport.create({ ...data, projectId: String(project._id), supervisorId: req.userId });
  const label = { on_track: "on track", at_risk: "at risk", off_track: "off track" }[data.health];
  log(project._id, req.userId, "report.sent", `sent a status report: ${label}, ${data.progressPercent}% done`, { kind: "report", id: String(report._id) });
  notify(String(project.userId), {
    type: "project",
    title: `Status report: ${label}`,
    message: `Your supervisor reports "${project.title}" ${label} (${data.progressPercent}% done).`,
    link: wsLink(project, "reports"),
  });
  res.status(201).json(report);
});

// POST /workspace/:projectId/reports/:reportId/ack { note }
export const acknowledgeReport = asyncHandler(async (req, res) => {
  const { project } = await loadWorkspace(req.params.projectId, req, "report.ack");
  const report = await findIn(SupervisorReport, req.params.reportId, project, "Report");
  if (report.acknowledgedAt) throw createError(400, "Already acknowledged.");
  report.acknowledgedAt = new Date();
  report.clientNote = String(req.body.note || "").trim().slice(0, 2000);
  await report.save();
  log(project._id, req.userId, "report.acknowledged", `acknowledged the status report${report.clientNote ? `: ${report.clientNote}` : ""}`, {
    kind: "report",
    id: String(report._id),
  });
  notify(report.supervisorId, { type: "project", title: "Report read by the client", message: report.clientNote || project.title, link: wsLink(project, "reports") });
  res.json(report);
});
