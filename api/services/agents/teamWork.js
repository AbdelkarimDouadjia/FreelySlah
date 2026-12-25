// What happens on a project while an agent holds one of its roles: the client takes the role back,
// accepts a result (which finishes the role and is shown to the team), or a member reads that result.
import AgentRun from "../../models/agentRun.model.js";
import Project from "../../models/project.model.js";
import Proposal from "../../models/proposal.model.js";
import createError from "../../utils/createError.js";
import { withTransaction } from "../db.js";
import { notify } from "../notify.js";
import { maybeCompleteProject } from "../orders.js";
import { teamMembers } from "../teamChat.js";
import { log, notifyTeam } from "../workspace.js";
import { agentAtWork, seatView } from "./seats.js";

/** The role a new run works for: the client's own project, and the role must be held by this agent. */
export const roleForRun = async (userId, code, { projectId, roleId }) => {
  const project = await Project.findOne({ _id: projectId, userId }).select("roles");
  const role = project?.roles.id(roleId);
  if (!role) throw createError(404, "Project not found.");
  if (!agentAtWork(role) || role.agent.code !== code) throw createError(409, "This agent doesn't hold that role any more.");
  return role;
};

/**
 * The client gives a role back to people. The role gets its share of the budget again, or what is
 * left of it. A result already accepted stays in the client's runs, and the role is open to hire.
 */
export const takeRoleBack = async (projectId, actorId, roleId) => {
  let title;
  const project = await withTransaction(async (session) => {
    const p = await Project.findOneAndUpdate({ _id: projectId, "acceptance.at": null }, { $inc: { hireSeq: 1, workRev: 1 } }, { returnDocument: "after", session });
    if (!p || !["open", "in_progress"].includes(p.status)) throw createError(409, "This project can no longer change its team.");
    const role = p.roles.id(roleId);
    if (!role?.agent) throw createError(409, "No agent holds this role.");
    const others = p.roles.reduce((s, r) => s + (r === role ? 0 : r.budget), 0) + p.supervisorFee;
    const budget = Math.min(role.agent.budgetBefore || p.budget, p.budget - others);
    if (budget < 1) throw createError(400, `No budget is left for “${role.title}”. Raise the project's budget first.`, { code: "NO_BUDGET_LEFT" });
    role.agent = null;
    role.budget = budget;
    title = role.title;
    await p.save({ session });
    return p;
  });
  log(project._id, actorId, "agent.removed", `gave the role “${title}” back to people`, { kind: "role", id: String(roleId) });
  return project;
};

/**
 * Inside the review's transaction: an accepted result finishes the agent's role. Returns what is left
 * to tell people once the transaction is saved, or null when the role changed hands meanwhile (the
 * result is then simply the client's own run).
 */
export const finishRole = async (run, session) => {
  const at = new Date();
  const project = await Project.findOneAndUpdate(
    { _id: run.project, userId: run.owner, "acceptance.at": null, roles: { $elemMatch: { _id: run.role, "agent.code": run.agent, "agent.doneAt": null } } },
    { $set: { "roles.$.agent.doneAt": at, "roles.$.agent.runId": String(run._id) }, $inc: { workRev: 1 } },
    { returnDocument: "after", session }
  );
  if (!project) return null;
  const role = project.roles.id(run.role);
  // Applicants stay available until here, in case the client preferred a person after all
  const applicants = await Proposal.find({ projectId: String(project._id), kind: "work", roleId: run.role, status: "pending" }).session(session);
  for (const p of applicants) {
    p.status = "rejected";
    await p.save({ session });
  }
  return async () => {
    const { name } = seatView(role.agent);
    for (const p of applicants) {
      notify(p.sellerId, { type: "proposal", title: "Proposal not selected", message: `The work for "${role.title}" on "${project.title}" is done: the client used an AI agent.`, link: `/project/${project._id}` });
    }
    log(project._id, String(run.owner), "agent.done", `accepted the ${name} agent's result for “${role.title}”`, { kind: "role", id: run.role });
    notifyTeam(project, String(run.owner), {
      type: "project",
      title: "An agent's result is ready",
      message: `The client accepted the ${name} agent's result for "${role.title}" on "${project.title}".`,
      link: `/agents/runs/${run._id}`,
    });
    await maybeCompleteProject(project._id);
  };
};

/** The accepted result of a role, for the people on that project: the output only, never the client's input or note. */
export const resultForTeam = async (runId, userId) => {
  const run = await AgentRun.findOne({ _id: runId, status: "completed", role: { $ne: null } });
  if (!run) return null;
  const project = await Project.findOne({ _id: run.project, roles: { $elemMatch: { _id: run.role, "agent.runId": String(run._id) } } });
  if (!project || !teamMembers(project).includes(String(userId))) return null;
  return run;
};
