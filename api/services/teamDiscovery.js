// Team discovery before proposals: suggested → interested → confirmed.
//   suggested  – the platform's matches for each open role (computed, never stored, never told to
//                the freelancer as a promise)
//   interested – a freelancer said they'd take a role, with an indicative price, their schedule and a
//                short pitch (TeamInterest)
//   confirmed  – the client proposed a team of interested freelancers and every member accepted
//                (TeamDraft). Nobody is hired and no money moves: each member then sends a proposal
//                built from their interest, and the client hires the usual, paid way.
import Order from "../models/order.model.js";
import Project from "../models/project.model.js";
import Proposal from "../models/proposal.model.js";
import User, { USER_CARD_FIELDS } from "../models/user.model.js";
import { TeamDraft, TeamInterest } from "../models/teamDiscovery.model.js";
import createError from "../utils/createError.js";
import { roundMoney } from "../utils/helpers.js";
import { notify } from "./notify.js";
import { findMatches, roleFit } from "./matching.js";
import { moneyFor, openRoles, qualityParts } from "./teamOptions.js";
import { formScheduledTeams } from "./teamSchedule.js";
import { DAY, capacityFor, candidateTiming } from "./availability.js";

const SUGGEST_PER_ROLE = 6;
const ACTIVE_DRAFT = ["proposed", "confirmed"];

const assertDiscoverable = (project) => {
  if (!project.isTeam) throw createError(400, "Team discovery is for team projects.");
  if (project.status !== "open" && project.status !== "in_progress") throw createError(400, "This project is not looking for a team.");
  if (project.acceptance?.at) throw createError(400, "This project was accepted.");
};

/** A freelancer says they'd take a role (or updates what they said). */
export const expressInterest = async (project, userId, { roleId, price, plan = {}, note }) => {
  assertDiscoverable(project);
  if (String(project.userId) === userId) throw createError(400, "You can't join your own project.");
  const me = await User.findById(userId).select("isSeller isSuspended").lean();
  if (!me?.isSeller || me.isSuspended) throw createError(403, "Only freelancers can join a team.");
  const role = project.roles.id(roleId);
  if (!role) throw createError(400, "Choose one of the project's roles.");
  if (role.freelancerId) throw createError(400, `“${role.title}” is already filled.`);
  if ([project.supervisor?.userId, ...project.roles.map((r) => r.freelancerId)].includes(userId)) {
    throw createError(400, "You already have a seat on this project.");
  }
  // One role per freelancer here too: interest in another role is withdrawn
  await TeamInterest.updateMany({ projectId: String(project._id), freelancerId: userId, roleId: { $ne: String(roleId) }, status: "interested" }, { status: "withdrawn" });
  const interest = await TeamInterest.findOneAndUpdate(
    { projectId: String(project._id), roleId: String(roleId), freelancerId: userId },
    { status: "interested", price: roundMoney(price), plan, note },
    { upsert: true, returnDocument: "after", runValidators: true, setDefaultsOnInsert: true }
  );
  await cancelDraftsWith(project, userId, { exceptRole: String(roleId), reason: "a member changed role" });
  notify(project.userId, {
    type: "project",
    title: "A freelancer wants to join your team",
    message: `Someone is interested in the “${role.title}” role of "${project.title}".`,
    link: `/manageprojects/${project._id}?tab=discovery`,
  });
  return interest;
};

/** A freelancer withdraws: any team they were in stops being proposed or confirmed. */
export const withdrawInterest = async (project, userId) => {
  const r = await TeamInterest.updateMany({ projectId: String(project._id), freelancerId: userId, status: "interested" }, { status: "withdrawn" });
  await cancelDraftsWith(project, userId, { reason: "a member withdrew" });
  return { withdrawn: r.modifiedCount };
};

const cancelDraftsWith = async (project, userId, { exceptRole = null, reason }) => {
  const drafts = await TeamDraft.find({ projectId: String(project._id), status: { $in: ACTIVE_DRAFT }, "members.freelancerId": userId });
  for (const d of drafts) {
    const m = d.members.find((x) => x.freelancerId === userId);
    if (exceptRole && m.roleId === exceptRole) continue;
    d.status = "cancelled";
    d.reason = reason;
    await d.save();
    for (const x of d.members) if (x.freelancerId !== userId) notify(x.freelancerId, { type: "project", title: "Team cancelled", message: `The team for "${project.title}" was cancelled: ${reason}.`, link: `/project/${project._id}` });
    notify(project.userId, { type: "project", title: "Team cancelled", message: `The team for "${project.title}" was cancelled: ${reason}.`, link: `/manageprojects/${project._id}?tab=discovery` });
  }
};

/**
 * The client's discovery view: per open role, suggested and interested freelancers with timing and
 * capacity; candidate teams from everyone (prices estimated where nobody gave one) and from the
 * interested only (teams that can be proposed now); and the teams proposed so far.
 */
export const discovery = async (project) => {
  if (!project.isTeam) throw createError(400, "Team discovery is for team projects.");
  const pid = String(project._id);
  const open = await openRoles(project);
  const { available } = project.budget ? await moneyFor(project, open) : { available: Infinity };
  const [interests, drafts] = await Promise.all([
    TeamInterest.find({ projectId: pid, status: "interested" }).lean(),
    TeamDraft.find({ projectId: pid }).sort({ createdAt: -1 }).limit(20).lean(),
  ]);
  const seated = [project.supervisor?.userId, ...project.roles.map((r) => r.freelancerId)].filter(Boolean);
  const confirmed = drafts.find((d) => d.status === "confirmed");
  const confirmedIds = new Set(confirmed ? confirmed.members.map((m) => `${m.roleId}:${m.freelancerId}`) : []);

  const people = new Map(); // `${roleId}:${freelancerId}` -> entry
  for (const role of open) {
    const rid = String(role._id);
    const matches = await findMatches(project, { roleId: rid, limit: SUGGEST_PER_ROLE, excludeIds: seated });
    for (const m of matches) people.set(`${rid}:${m.freelancer._id}`, { roleId: rid, freelancerId: String(m.freelancer._id), suggested: true, matchedSkills: m.matchedSkills, reasons: m.reasons });
    for (const i of interests.filter((x) => x.roleId === rid)) {
      const key = `${rid}:${i.freelancerId}`;
      people.set(key, { ...(people.get(key) || { roleId: rid, freelancerId: i.freelancerId, suggested: false }), interest: i });
    }
  }
  const entries = [...people.values()].filter((e) => !seated.includes(e.freelancerId));
  const ids = [...new Set(entries.map((e) => e.freelancerId))];
  const [users, done] = await Promise.all([
    User.find({ _id: { $in: ids }, isSuspended: { $ne: true } }).select(USER_CARD_FIELDS).lean(),
    Order.aggregate([{ $match: { sellerId: { $in: ids }, status: "completed" } }, { $group: { _id: "$sellerId", n: { $sum: 1 } } }]),
  ]);
  const userBy = new Map(users.map((u) => [String(u._id), u]));
  const doneBy = new Map(done.map((d) => [d._id, d.n]));
  const fits = new Map();
  for (const role of open) fits.set(String(role._id), await roleFit(project, role._id, entries.filter((e) => e.roleId === String(role._id)).map((e) => e.freelancerId)));

  const today = new Date(new Date().toISOString().slice(0, 10));
  const day0 = project.startDate && project.startDate > today ? new Date(new Date(project.startDate).toISOString().slice(0, 10)) : today;
  const deadline = project.deadline ? Math.floor((new Date(project.deadline).getTime() - day0.getTime()) / DAY) + 1 : Infinity;
  const capacity = await capacityFor(ids, { from: day0 });

  const candidates = [];
  for (const e of entries) {
    const u = userBy.get(e.freelancerId);
    if (!u) continue;
    const role = open.find((r) => String(r._id) === e.roleId);
    const f = fits.get(e.roleId).get(e.freelancerId) || { fit: 0, matchedSkills: [] };
    const { quality, parts } = qualityParts({ fit: f.fit, ratingSum: u.ratingSum, ratingCount: u.ratingCount, completed: doneBy.get(e.freelancerId) || 0 });
    const cap = capacity.get(e.freelancerId);
    const timing = candidateTiming({ plan: e.interest?.plan || {}, hours: null, capacity: cap, day0 });
    candidates.push({
      id: `${e.roleId}:${e.freelancerId}`,
      roleId: e.roleId,
      freelancerId: e.freelancerId,
      status: confirmedIds.has(`${e.roleId}:${e.freelancerId}`) ? "confirmed" : e.interest ? "interested" : "suggested",
      suggested: e.suggested,
      // Nobody quoted yet: the role's planned budget stands in, and says so
      price: e.interest ? e.interest.price : role.budget,
      priceEstimated: !e.interest,
      note: e.interest?.note || "",
      quality,
      parts,
      matchedSkills: f.matchedSkills,
      reasons: e.reasons || [],
      release: timing.release,
      duration: timing.duration,
      absences: timing.absences,
      risk: timing.risk,
      schedulable: timing.schedulable,
      timing: { basis: timing.basis, issues: timing.issues, blocked: timing.blocked },
      capacity: { declared: cap.declared, confirmed: cap.confirmed, tentative: cap.tentative, estimated: cap.estimated, free: cap.free, status: cap.status },
      freelancer: u,
    });
  }
  const openIds = new Set(open.map((r) => String(r._id)));
  const roles = open.map((r) => ({ id: String(r._id), title: r.title, plannedBudget: r.budget, dependsOn: (r.dependsOn || []).filter((d) => openIds.has(String(d))) }));
  const usable = candidates.filter((c) => !c.timing.blocked);
  const date = (d) => (d == null ? null : new Date(day0.getTime() + d * DAY).toISOString().slice(0, 10));
  const solve = (pool) => {
    if (!roles.length) return { options: [], infeasible: null };
    const r = formScheduledTeams({ roles, candidates: pool, budget: available, deadline });
    for (const o of r.options) {
      o.finishDate = o.finish == null ? null : date(o.finish - 1);
      for (const p of o.picks) Object.assign(p, { startDate: date(p.start), finishDate: p.finish == null ? null : date(p.finish - 1), status: pool.find((c) => c.id === p.candidateId)?.status });
      o.estimatedPrices = o.picks.some((p) => pool.find((c) => c.id === p.candidateId)?.priceEstimated);
    }
    return { options: r.options, infeasible: r.infeasible };
  };
  return {
    budget: Number.isFinite(available) ? available : null,
    deadlineDate: project.deadline ? new Date(project.deadline).toISOString().slice(0, 10) : null,
    roles,
    candidates: candidates.map(({ absences: _a, ...c }) => c),
    suggestedTeams: solve(usable),
    interestedTeams: solve(usable.filter((c) => c.status !== "suggested")),
    drafts,
  };
};

/** The client proposes a team made only of interested freelancers. */
export const proposeTeam = async (project, userId, members) => {
  assertDiscoverable(project);
  if (!Array.isArray(members) || members.length < 1) throw createError(400, "Choose at least one member.");
  const open = await openRoles(project);
  const openIds = new Set(open.map((r) => String(r._id)));
  const roles = new Set();
  const people = new Set();
  const out = [];
  for (const m of members) {
    const roleId = String(m.roleId || "");
    const freelancerId = String(m.freelancerId || "");
    if (!openIds.has(roleId)) throw createError(400, "One of the roles is filled or being hired.");
    if (roles.has(roleId)) throw createError(400, "One member per role.");
    if (people.has(freelancerId)) throw createError(400, "A freelancer can hold only one role.");
    const interest = await TeamInterest.findOne({ projectId: String(project._id), roleId, freelancerId, status: "interested" }).lean();
    if (!interest) throw createError(400, "Only freelancers who said they are interested can be put in a team.", { code: "NOT_INTERESTED" });
    roles.add(roleId);
    people.add(freelancerId);
    out.push({ roleId, freelancerId, price: interest.price });
  }
  if (project.budget) {
    const { available } = await moneyFor(project, open);
    const total = out.reduce((s, m) => s + m.price, 0);
    if (total > available) throw createError(400, `This team asks ${total} DZD but only ${available} DZD is free for the open roles.`, { code: "OVER_BUDGET" });
  }
  // One active team at a time: a new one replaces a team still waiting for answers
  const active = await TeamDraft.find({ projectId: String(project._id), status: { $in: ACTIVE_DRAFT } });
  if (active.some((d) => d.status === "confirmed")) throw createError(409, "A team is already confirmed. Cancel it before proposing another.", { code: "TEAM_CONFIRMED" });
  for (const d of active) {
    d.status = "cancelled";
    d.reason = "replaced by a new team";
    await d.save();
  }
  const draft = await TeamDraft.create({ projectId: String(project._id), createdBy: userId, members: out });
  for (const m of out) {
    notify(m.freelancerId, {
      type: "project",
      title: "You're proposed for a team",
      message: `The client of "${project.title}" proposes a team with you. Accept or decline.`,
      link: `/project/${project._id}`,
    });
  }
  return draft;
};

const loadDraft = async (id) => {
  const draft = await TeamDraft.findById(id);
  if (!draft) throw createError(404, "Team not found.");
  const project = await Project.findById(draft.projectId);
  if (!project) throw createError(404, "Project not found.");
  return { draft, project };
};

/** A member answers. All yes → confirmed; one no → declined. Conditional update: answers can't race. */
export const respondToTeam = async (draftId, userId, accept) => {
  const { draft, project } = await loadDraft(draftId);
  const member = draft.members.find((m) => m.freelancerId === userId);
  if (!member) throw createError(403, "You are not in this team.");
  if (draft.status !== "proposed") throw createError(409, `This team is ${draft.status}.`);
  if (member.response !== "pending") throw createError(409, "You already answered.");
  const updated = await TeamDraft.findOneAndUpdate(
    { _id: draft._id, status: "proposed", members: { $elemMatch: { freelancerId: userId, response: "pending" } } },
    { $set: { "members.$.response": accept ? "accepted" : "declined", "members.$.respondedAt": new Date(), ...(!accept && { status: "declined", reason: "a member declined" }) } },
    { returnDocument: "after" }
  );
  if (!updated) throw createError(409, "This team changed meanwhile. Reload.");
  let final = updated;
  if (accept && updated.members.every((m) => m.response === "accepted")) {
    final = (await TeamDraft.findOneAndUpdate({ _id: draft._id, status: "proposed" }, { status: "confirmed", confirmedAt: new Date() }, { returnDocument: "after" })) || updated;
  }
  if (final.status !== "proposed") {
    const msg = final.status === "confirmed" ? "Every member accepted. Each will now send a proposal you can hire." : "A member declined the team.";
    notify(project.userId, { type: "project", title: final.status === "confirmed" ? "Team confirmed" : "Team declined", message: `"${project.title}": ${msg}`, link: `/manageprojects/${project._id}?tab=discovery` });
    if (final.status === "confirmed") {
      for (const m of final.members) notify(m.freelancerId, { type: "project", title: "Team confirmed", message: `Everyone accepted the team for "${project.title}". Send your proposal to be hired.`, link: `/project/${project._id}` });
    }
  }
  return final;
};

/** The client cancels a proposed or confirmed team (no money is involved). */
export const cancelTeam = async (draftId, userId) => {
  const { draft, project } = await loadDraft(draftId);
  if (String(project.userId) !== userId) throw createError(403, "Only the client can cancel the team.");
  const done = await TeamDraft.findOneAndUpdate({ _id: draft._id, status: { $in: ACTIVE_DRAFT } }, { status: "cancelled", reason: "cancelled by the client" }, { returnDocument: "after" });
  if (!done) throw createError(409, `This team is ${draft.status}.`);
  for (const m of done.members) notify(m.freelancerId, { type: "project", title: "Team cancelled", message: `The client cancelled the team for "${project.title}".`, link: `/project/${project._id}` });
  return done;
};

/**
 * A member of a confirmed team turns their interest into a real proposal (same price, schedule and
 * pitch). The client then hires them through the usual paid flow, which re-checks every limit.
 */
export const proposeFromTeam = async (draftId, userId) => {
  const { draft, project } = await loadDraft(draftId);
  if (draft.status !== "confirmed") throw createError(409, "The team is not confirmed.");
  const member = draft.members.find((m) => m.freelancerId === userId);
  if (!member) throw createError(403, "You are not in this team.");
  if (member.proposalId) return Proposal.findById(member.proposalId);
  const interest = await TeamInterest.findOne({ projectId: draft.projectId, roleId: member.roleId, freelancerId: userId, status: "interested" }).lean();
  if (!interest) throw createError(409, "You withdrew your interest.");
  const role = project.roles.id(member.roleId);
  if (!role || role.freelancerId) throw createError(409, "This role is no longer open.");
  if (await Proposal.exists({ projectId: draft.projectId, sellerId: userId, kind: "work", status: { $in: ["pending", "accepted"] } })) {
    throw createError(409, "You already have a proposal on this project.");
  }
  await Proposal.deleteOne({ projectId: draft.projectId, sellerId: userId, kind: "work", roleId: member.roleId, status: "withdrawn" });
  const proposal = await Proposal.create({
    projectId: draft.projectId,
    sellerId: userId,
    buyerId: String(project.userId),
    kind: "work",
    roleId: member.roleId,
    coverLetter: interest.note,
    hourlyPrice: interest.price,
    estimatedHours: 1,
    totalPrice: interest.price,
    plan: interest.plan,
  });
  await TeamDraft.updateOne({ _id: draft._id, "members.freelancerId": userId }, { $set: { "members.$.proposalId": String(proposal._id) } });
  await Project.updateOne({ _id: project._id }, { $inc: { proposalsCount: 1 } });
  notify(project.userId, { type: "proposal", title: "Team member's proposal", message: `A member of your confirmed team sent their proposal for "${project.title}".`, link: `/manageprojects/${project._id}` });
  return proposal;
};

/** What a freelancer sees on a project: their interest and any team they are in. */
export const myDiscovery = async (project, userId) => {
  const [interest, drafts] = await Promise.all([
    TeamInterest.findOne({ projectId: String(project._id), freelancerId: userId, status: "interested" }).lean(),
    TeamDraft.find({ projectId: String(project._id), "members.freelancerId": userId, status: { $in: ACTIVE_DRAFT } }).lean(),
  ]);
  return { interest, teams: drafts };
};
