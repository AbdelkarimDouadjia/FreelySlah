// Project workspace: who may do what, the task workflow and its dependency rules.
// No money moves here: milestone payments stay on contracts and orders.
import Project from "../models/project.model.js";
import { Activity, Task } from "../models/workspace.model.js";
import createError from "../utils/createError.js";
import { teamMembers } from "./teamChat.js";
import { notify } from "./notify.js";

/**
 * The caller's role on a project:
 * - client: the owner, who decides;
 * - supervisor: the independent supervisor hired by the client, who coordinates and reviews
 *   but never spends or releases money;
 * - member: a hired freelancer;
 * - admin: read-only, for support and moderation.
 */
export const workspaceRole = (project, userId, isAdmin = false) => {
  if (!project || !userId) return null;
  if (String(project.userId) === userId) return "client";
  if (project.supervisor?.userId === userId) return "supervisor";
  if (project.hiredFreelancerId === userId || (project.roles || []).some((r) => r.freelancerId === userId)) return "member";
  if (isAdmin) return "admin";
  return null;
};

export const PERMISSIONS = {
  client: ["view", "task.create", "task.manage", "task.review", "doc.write", "scope.propose", "scope.decide", "risk.write", "risk.manage", "report.ack", "accept"],
  supervisor: ["view", "task.create", "task.manage", "task.review", "doc.write", "scope.propose", "scope.advise", "risk.write", "risk.manage", "report.write"],
  member: ["view", "task.create", "doc.write", "scope.propose", "risk.write"],
  admin: ["view"],
};

export const can = (role, perm) => !!role && PERMISSIONS[role].includes(perm);

/** Load the project and the caller's workspace role; refuse if the caller isn't part of it. */
export const loadWorkspace = async (projectId, req, perm = "view") => {
  const project = await Project.findById(projectId);
  if (!project) throw createError(404, "Project not found.");
  const role = workspaceRole(project, req.userId, req.isAdmin);
  if (!role) throw createError(403, "Only the client, the hired freelancers and the supervisor can open this workspace.");
  if (!can(role, perm)) throw createError(403, "Your role on this project can't do that.");
  return { project, role };
};

export const log = (projectId, actorId, type, message, ref = null) =>
  Activity.create({ projectId: String(projectId), actorId, type, message, ...(ref && { ref }) }).catch(() => null);

/** Tell every other workspace member (client, supervisor, freelancers). */
export const notifyTeam = (project, actorId, payload) => {
  for (const id of new Set(teamMembers(project))) if (id !== actorId) notify(id, payload);
};

// ---------- dependencies ----------

/** Would adding `dependsOn` to `taskId` create a cycle? Breadth-first walk over the project's tasks. */
export const createsCycle = async (projectId, taskId, dependsOn) => {
  if (!taskId) return false;
  const tasks = await Task.find({ projectId: String(projectId) }).select("dependsOn").lean();
  const edges = new Map(tasks.map((t) => [String(t._id), t.dependsOn || []]));
  edges.set(String(taskId), dependsOn);
  const seen = new Set();
  const queue = [...dependsOn];
  while (queue.length) {
    const id = String(queue.shift());
    if (id === String(taskId)) return true;
    if (seen.has(id)) continue;
    seen.add(id);
    queue.push(...(edges.get(id) || []));
  }
  return false;
};

/** Dependencies that aren't done yet (cancelled ones don't block). */
export const openDependencies = async (task) => {
  if (!task.dependsOn?.length) return [];
  return Task.find({ _id: { $in: task.dependsOn }, status: { $nin: ["done", "cancelled"] } })
    .select("title status")
    .lean();
};

// ---------- workflow ----------

// Who may move a task between which states (submitting and reviewing have their own actions)
const MOVES = {
  todo: ["in_progress", "blocked", "cancelled"],
  in_progress: ["todo", "blocked", "cancelled"],
  blocked: ["todo", "in_progress", "cancelled"],
  review: ["cancelled"],
  done: ["in_progress"], // reopen, managers only
  cancelled: ["todo"], // restore, managers only
};

export const assertMove = (task, to, role, userId) => {
  if (!MOVES[task.status]?.includes(to)) throw createError(400, `A task that is ${task.status.replace("_", " ")} can't move to ${to.replace("_", " ")}.`);
  const manager = can(role, "task.manage");
  const assignee = task.assigneeId === userId;
  const managerOnly = to === "cancelled" || task.status === "done" || task.status === "cancelled";
  if (managerOnly ? !manager : !(manager || assignee)) {
    throw createError(403, managerOnly ? "Only the client or the supervisor can do that." : "Only the assignee, the client or the supervisor can move this task.");
  }
};

/** A freelancer leaving the project (contract ended, hire refunded): their open tasks go back to the pool. */
export const onMemberLeft = async (project, userId) => {
  if (!project || !userId || teamMembers(project).includes(userId)) return 0;
  const open = await Task.find({ projectId: String(project._id), assigneeId: userId, status: { $nin: ["done", "cancelled"] } });
  for (const t of open) {
    t.assigneeId = null;
    if (t.status === "in_progress" || t.status === "review") t.status = "todo";
    t.rev += 1;
    await t.save();
  }
  if (open.length) {
    log(project._id, null, "member.left", `A freelancer left the project. Open tasks that need a new assignee: ${open.length}.`);
    notify(String(project.userId), {
      type: "project",
      title: "Tasks need a new assignee",
      message: `A freelancer left "${project.title}". Open tasks that need a new assignee: ${open.length}.`,
      link: `/project/${project._id}/workspace`,
    });
  }
  return open.length;
};

/** Progress summary for the workspace header and the client's acceptance. */
export const progress = async (projectId) => {
  const tasks = await Task.find({ projectId: String(projectId), status: { $ne: "cancelled" } }).select("status dueDate").lean();
  const by = (s) => tasks.filter((t) => t.status === s).length;
  const now = Date.now();
  return {
    total: tasks.length,
    todo: by("todo"),
    inProgress: by("in_progress"),
    review: by("review"),
    blocked: by("blocked"),
    done: by("done"),
    overdue: tasks.filter((t) => t.dueDate && t.dueDate.getTime() < now && t.status !== "done").length,
  };
};
