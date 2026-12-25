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
import { withTransaction } from "./db.js";

const SUGGEST_PER_ROLE = 6;

const assertDiscoverable = (project) => {
  if (!project.isTeam) throw createError(400, "Team discovery is for team projects.");
  if (project.status !== "open" && project.status !== "in_progress") throw createError(400, "This project is not looking for a team.");
  if (project.acceptance?.at) throw createError(400, "This project was accepted.");
};

const ended = (status, reason) => ({ status, reason, active: false });
const samePlan = (a = {}, b = {}) =>
  +(a.startDate ? new Date(a.startDate) : 0) === +(b.startDate ? new Date(b.startDate) : 0) &&
  (a.durationDays ?? null) === (b.durationDays ?? null) &&
  (a.weeklyHours ?? null) === (b.weeklyHours ?? null);
const termsOf = (interest) => ({
  price: interest.price,
  plan: { startDate: interest.plan?.startDate ?? null, durationDays: interest.plan?.durationDays ?? null, weeklyHours: interest.plan?.weeklyHours ?? null },
  note: interest.note,
});

/**
 * Can this freelancer (still) take this role? Checked when a team is proposed, answered,
 * reconfirmed and turned into proposals, because accounts, seats and roles change meanwhile.
 */
const assertEligible = async (project, freelancerId, roleId, { session = null, open = null } = {}) => {
  const user = await User.findById(freelancerId).select("isSeller isSuspended deletedAt").session(session).lean();
  if (!user || !user.isSeller || user.isSuspended || user.deletedAt) {
    throw createError(409, "A member of this team can no longer take work here.", { code: "MEMBER_INELIGIBLE", freelancerId });
  }
  if (String(project.userId) === String(freelancerId)) throw createError(400, "You can't join your own project.");
  if ([project.supervisor?.userId, ...project.roles.map((r) => r.freelancerId)].filter(Boolean).map(String).includes(String(freelancerId))) {
    throw createError(409, "A member already has a seat on this project.", { code: "MEMBER_SEATED", freelancerId });
  }
  const openIds = new Set((open || (await openRoles(project, session))).map((r) => String(r._id)));
  if (!openIds.has(String(roleId))) throw createError(409, "One of the roles is filled or being hired.", { code: "ROLE_NOT_OPEN", roleId });
};

/** A freelancer says they'd take a role (or updates what they said). */
export const expressInterest = async (project, userId, { roleId, price, plan = {}, note }) => {
  assertDiscoverable(project);
  if (String(project.userId) === userId) throw createError(400, "You can't join your own project.");
  const me = await User.findById(userId).select("isSeller isSuspended deletedAt").lean();
  if (!me?.isSeller || me.isSuspended || me.deletedAt) throw createError(403, "Only freelancers can join a team.");
  const role = project.roles.id(roleId);
  if (!role) throw createError(400, "Choose one of the project's roles.");
  if (role.freelancerId || role.agent) throw createError(400, `“${role.title}” is already filled.`);
  if ([project.supervisor?.userId, ...project.roles.map((r) => r.freelancerId)].includes(userId)) {
    throw createError(400, "You already have a seat on this project.");
  }
  // One role per freelancer here too: interest in another role is withdrawn
  await TeamInterest.updateMany({ projectId: String(project._id), freelancerId: userId, roleId: { $ne: String(roleId) }, status: "interested" }, { status: "withdrawn" });
  const interest = await TeamInterest.findOneAndUpdate(
    { projectId: String(project._id), roleId: String(roleId), freelancerId: userId },
    { $set: { status: "interested", price: roundMoney(price), plan, note }, $inc: { rev: 1 } },
    { upsert: true, returnDocument: "after", runValidators: true, setDefaultsOnInsert: true }
  );
  await cancelDraftsWith(project, userId, { exceptRole: String(roleId), reason: "a member changed role" });
  await retermDrafts(project, userId, interest);
  notify(project.userId, {
    type: "project",
    title: "A freelancer wants to join your team",
    message: `Someone is interested in the “${role.title}” role of "${project.title}".`,
    link: `/manageprojects/${project._id}?tab=discovery`,
  });
  return interest;
};

/**
 * A member of an active team changed their interest. A new pitch only refreshes the snapshot; a new
 * price or schedule is a material change: the team gets a new version, goes back to "proposed",
 * and the client and the other members must confirm it again. The member who changed it counts as
 * agreeing. The version they all agreed to before stays in the history.
 */
const retermDrafts = async (project, userId, interest) => {
  const drafts = await TeamDraft.find({ projectId: String(project._id), active: true, members: { $elemMatch: { freelancerId: userId, roleId: interest.roleId } } });
  for (const d of drafts) {
    const m = d.members.find((x) => x.freelancerId === userId);
    if (m.proposalId) continue; // already turned into a proposal: that proposal has its own terms
    const next = termsOf(interest);
    const material = (m.terms?.price ?? m.price) !== next.price || !samePlan(m.terms?.plan, next.plan);
    const query = { _id: d._id, version: d.version, active: true };
    if (!material) {
      await TeamDraft.updateOne({ ...query, "members.freelancerId": userId }, { $set: { "members.$.terms.note": next.note, "members.$.interestRev": interest.rev } });
      continue;
    }
    const version = d.version + 1;
    const members = d.members.map((x) => {
      const o = x.toObject();
      return x.freelancerId === userId
        ? { ...o, terms: next, price: next.price, interestRev: interest.rev, response: "accepted", acceptedVersion: version, respondedAt: new Date() }
        : { ...o, response: "pending" };
    });
    const done = await TeamDraft.findOneAndUpdate(
      query,
      {
        $set: { members, version, status: "proposed", reason: "a member changed their price or schedule", confirmedAt: null },
        $push: { history: { version: d.version, at: new Date(), reason: "terms changed", members: d.members.map((x) => ({ roleId: x.roleId, freelancerId: x.freelancerId, terms: x.terms, response: x.response })) } },
      },
      { returnDocument: "after" }
    );
    if (!done) continue; // changed meanwhile: the other change already made a new version
    const msg = `A member of the team for "${project.title}" changed their price or schedule. The team needs confirming again.`;
    notify(project.userId, { type: "project", title: "Team terms changed", message: msg, link: `/manageprojects/${project._id}?tab=discovery` });
    for (const x of d.members) if (x.freelancerId !== userId) notify(x.freelancerId, { type: "project", title: "Team terms changed", message: msg, link: `/project/${project._id}` });
  }
};

/** A freelancer withdraws: any team they were in stops being proposed or confirmed. */
export const withdrawInterest = async (project, userId) => {
  const r = await TeamInterest.updateMany({ projectId: String(project._id), freelancerId: userId, status: "interested" }, { status: "withdrawn" });
  await cancelDraftsWith(project, userId, { reason: "a member withdrew" });
  return { withdrawn: r.modifiedCount };
};

const cancelDraftsWith = async (project, userId, { exceptRole = null, reason }) => {
  const drafts = await TeamDraft.find({ projectId: String(project._id), active: true, "members.freelancerId": userId });
  for (const d of drafts) {
    const m = d.members.find((x) => x.freelancerId === userId);
    if (exceptRole && m.roleId === exceptRole) continue;
    const done = await TeamDraft.updateOne({ _id: d._id, active: true }, ended("cancelled", reason));
    if (!done.modifiedCount) continue;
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
  const draft = await withTransaction(async (session) => {
    // The project's lock (as for hiring): two teams proposed at once can't both become active
    await Project.updateOne({ _id: project._id }, { $inc: { hireSeq: 1 } }, { session });
    const fresh = await Project.findById(project._id).session(session);
    assertDiscoverable(fresh);
    const open = await openRoles(fresh, session);
    const roles = new Set();
    const people = new Set();
    const out = [];
    for (const m of members) {
      const roleId = String(m.roleId || "");
      const freelancerId = String(m.freelancerId || "");
      if (roles.has(roleId)) throw createError(400, "One member per role.");
      if (people.has(freelancerId)) throw createError(400, "A freelancer can hold only one role.");
      if (!open.some((r) => String(r._id) === roleId)) throw createError(400, "One of the roles is filled or being hired.");
      const interest = await TeamInterest.findOne({ projectId: String(fresh._id), roleId, freelancerId, status: "interested" }).session(session).lean();
      if (!interest) throw createError(400, "Only freelancers who said they are interested can be put in a team.", { code: "NOT_INTERESTED" });
      await assertEligible(fresh, freelancerId, roleId, { session, open });
      roles.add(roleId);
      people.add(freelancerId);
      const terms = termsOf(interest);
      out.push({ roleId, freelancerId, price: terms.price, terms, interestRev: interest.rev || 0 });
    }
    if (fresh.budget) {
      const { available } = await moneyFor(fresh, open, session);
      const total = out.reduce((s, m) => s + m.price, 0);
      if (total > available) throw createError(400, `This team asks ${total} DZD but only ${available} DZD is free for the open roles.`, { code: "OVER_BUDGET" });
    }
    // One active team at a time: a new one replaces a team still waiting for answers
    const active = await TeamDraft.find({ projectId: String(fresh._id), active: true }).session(session);
    if (active.some((d) => d.status === "confirmed")) throw createError(409, "A team is already confirmed. Cancel it before proposing another.", { code: "TEAM_CONFIRMED" });
    await TeamDraft.updateMany({ projectId: String(fresh._id), active: true }, ended("cancelled", "replaced by a new team"), { session });
    const [created] = await TeamDraft.create([{ projectId: String(fresh._id), createdBy: userId, members: out }], { session });
    return created;
  });
  for (const m of draft.members) {
    notify(m.freelancerId, {
      type: "project",
      title: "You're proposed for a team",
      message: `The client of "${project.title}" proposes a team with you. Accept or decline.`,
      link: `/project/${project._id}`,
    });
  }
  return draft;
};

const loadDraft = async (id, session = null) => {
  const draft = await TeamDraft.findById(id).session(session);
  if (!draft) throw createError(404, "Team not found.");
  const project = await Project.findById(draft.projectId).session(session);
  if (!project) throw createError(404, "Project not found.");
  return { draft, project };
};

const allAgreed = (d) => d.clientVersion === d.version && d.members.every((m) => m.response === "accepted" && m.acceptedVersion === d.version);

const announce = (project, final) => {
  const msg = final.status === "confirmed" ? "Every member accepted. Each will now send a proposal you can hire." : "A member declined the team.";
  notify(project.userId, { type: "project", title: final.status === "confirmed" ? "Team confirmed" : "Team declined", message: `"${project.title}": ${msg}`, link: `/manageprojects/${project._id}?tab=discovery` });
  if (final.status === "confirmed") {
    for (const m of final.members) notify(m.freelancerId, { type: "project", title: "Team confirmed", message: `Everyone accepted the team for "${project.title}". Send your proposal to be hired.`, link: `/project/${project._id}` });
  }
};

/**
 * A member answers the version of the team they were shown. All yes (and the client confirmed this
 * version) → confirmed; one no → declined. Conditional updates: answers can't race each other or a
 * change of terms.
 */
export const respondToTeam = async (draftId, userId, accept, version = null) => {
  const { draft, project } = await loadDraft(draftId);
  const member = draft.members.find((m) => m.freelancerId === userId);
  if (!member) throw createError(403, "You are not in this team.");
  if (draft.status !== "proposed") throw createError(409, `This team is ${draft.status}.`);
  const v = version ?? draft.version;
  if (v !== draft.version) throw createError(409, "The team's terms changed since you saw them. Reload.", { code: "TEAM_CHANGED", version: draft.version });
  if (member.response !== "pending") throw createError(409, "You already answered.");
  if (accept) {
    assertDiscoverable(project);
    await assertEligible(project, userId, member.roleId);
  }
  const updated = await TeamDraft.findOneAndUpdate(
    { _id: draft._id, status: "proposed", active: true, version: v, members: { $elemMatch: { freelancerId: userId, response: "pending" } } },
    {
      $set: {
        "members.$.response": accept ? "accepted" : "declined",
        "members.$.respondedAt": new Date(),
        ...(accept ? { "members.$.acceptedVersion": v } : ended("declined", "a member declined")),
      },
    },
    { returnDocument: "after" }
  );
  if (!updated) throw createError(409, "This team changed meanwhile. Reload.", { code: "TEAM_CHANGED" });
  let final = updated;
  if (accept && allAgreed(updated)) {
    final = (await TeamDraft.findOneAndUpdate({ _id: draft._id, status: "proposed", version: v }, { status: "confirmed", confirmedAt: new Date() }, { returnDocument: "after" })) || updated;
  }
  if (final.status !== "proposed") announce(project, final);
  return final;
};

/**
 * The client confirms the current version of a team after a member changed their terms. Every member
 * is checked again (still a freelancer, no seat, role open) and so is the money.
 */
export const reconfirmTeam = async (draftId, userId, version) => {
  const final = await withTransaction(async (session) => {
    const { draft, project } = await loadDraft(draftId, session);
    if (String(project.userId) !== userId) throw createError(403, "Only the client can confirm the team.");
    if (!draft.active || draft.status !== "proposed") throw createError(409, `This team is ${draft.status}.`);
    if (version !== draft.version) throw createError(409, "The team's terms changed since you saw them. Reload.", { code: "TEAM_CHANGED", version: draft.version });
    if (draft.clientVersion === draft.version) throw createError(409, "You already confirmed this version.");
    await Project.updateOne({ _id: project._id }, { $inc: { hireSeq: 1 } }, { session });
    assertDiscoverable(project);
    const open = await openRoles(project, session);
    for (const m of draft.members) await assertEligible(project, m.freelancerId, m.roleId, { session, open });
    if (project.budget) {
      const { available } = await moneyFor(project, open, session);
      const total = draft.members.reduce((s, m) => s + (m.terms?.price ?? m.price), 0);
      if (total > available) throw createError(400, `This team now asks ${total} DZD but only ${available} DZD is free for the open roles.`, { code: "OVER_BUDGET" });
    }
    draft.clientVersion = draft.version;
    if (allAgreed(draft)) Object.assign(draft, { status: "confirmed", confirmedAt: new Date() });
    await draft.save({ session });
    return { draft, project };
  });
  if (final.draft.status === "confirmed") announce(final.project, final.draft);
  return final.draft;
};

/** The client cancels a proposed or confirmed team (no money is involved). */
export const cancelTeam = async (draftId, userId) => {
  const { draft, project } = await loadDraft(draftId);
  if (String(project.userId) !== userId) throw createError(403, "Only the client can cancel the team.");
  const done = await TeamDraft.findOneAndUpdate({ _id: draft._id, active: true }, ended("cancelled", "cancelled by the client"), { returnDocument: "after" });
  if (!done) throw createError(409, `This team is ${draft.status}.`);
  for (const m of done.members) notify(m.freelancerId, { type: "project", title: "Team cancelled", message: `The client cancelled the team for "${project.title}".`, link: `/project/${project._id}` });
  return done;
};

/**
 * A member of a confirmed team turns the terms everyone agreed to into a real proposal, in one
 * transaction with the checks. The client then hires them through the usual paid flow, which
 * re-checks every limit.
 */
export const proposeFromTeam = async (draftId, userId) => {
  const out = await withTransaction(async (session) => {
    const { draft, project } = await loadDraft(draftId, session);
    if (draft.status !== "confirmed" || !draft.active) throw createError(409, "The team is not confirmed.");
    const member = draft.members.find((m) => m.freelancerId === userId);
    if (!member) throw createError(403, "You are not in this team.");
    if (member.proposalId) return { proposal: await Proposal.findById(member.proposalId).session(session), project, created: false };
    if (!allAgreed(draft)) throw createError(409, "The team's terms changed and are waiting for confirmation.", { code: "TEAM_CHANGED" });
    // Same lock as hiring: a conversion can't interleave with a hire or another conversion
    await Project.updateOne({ _id: project._id }, { $inc: { hireSeq: 1 } }, { session });
    const interest = await TeamInterest.findOne({ projectId: draft.projectId, roleId: member.roleId, freelancerId: userId, status: "interested" }).session(session).lean();
    if (!interest) throw createError(409, "You withdrew your interest.");
    if ((interest.rev || 0) !== member.interestRev) throw createError(409, "Your terms changed since the team agreed to them.", { code: "TERMS_CHANGED" });
    assertDiscoverable(project);
    await assertEligible(project, userId, member.roleId, { session });
    if (await Proposal.exists({ projectId: draft.projectId, sellerId: userId, kind: "work", status: { $in: ["pending", "accepted"] } }).session(session)) {
      throw createError(409, "You already have a proposal on this project.");
    }
    await Proposal.deleteOne({ projectId: draft.projectId, sellerId: userId, kind: "work", roleId: member.roleId, status: "withdrawn" }, { session });
    const terms = member.terms?.price != null ? member.terms : termsOf(interest);
    const [proposal] = await Proposal.create(
      [
        {
          projectId: draft.projectId,
          sellerId: userId,
          buyerId: String(project.userId),
          kind: "work",
          roleId: member.roleId,
          coverLetter: terms.note || interest.note,
          hourlyPrice: terms.price,
          estimatedHours: 1,
          totalPrice: terms.price,
          plan: terms.plan,
        },
      ],
      { session }
    );
    const linked = await TeamDraft.updateOne(
      { _id: draft._id, version: draft.version, status: "confirmed", members: { $elemMatch: { freelancerId: userId, proposalId: null } } },
      { $set: { "members.$.proposalId": String(proposal._id) } },
      { session }
    );
    if (!linked.modifiedCount) throw createError(409, "This team changed meanwhile. Reload.", { code: "TEAM_CHANGED" });
    await Project.updateOne({ _id: project._id }, { $inc: { proposalsCount: 1 } }, { session });
    return { proposal, project, created: true };
  });
  if (out.created) {
    notify(out.project.userId, { type: "proposal", title: "Team member's proposal", message: `A member of your confirmed team sent their proposal for "${out.project.title}".`, link: `/manageprojects/${out.project._id}` });
  }
  return out.proposal;
};

/** What a freelancer sees on a project: their interest and any team they are in. */
export const myDiscovery = async (project, userId) => {
  const [interest, drafts] = await Promise.all([
    TeamInterest.findOne({ projectId: String(project._id), freelancerId: userId, status: "interested" }).lean(),
    TeamDraft.find({ projectId: String(project._id), "members.freelancerId": userId, active: true }).lean(),
  ]);
  return { interest, teams: drafts };
};

/** Teams saved before versions existed: active flag, version 1, and each yes counted for version 1. */
export const migrateTeamDrafts = async () => {
  const r = await TeamDraft.updateMany({ active: { $exists: false } }, [
    {
      $set: {
        active: { $in: ["$status", ["proposed", "confirmed"]] },
        version: 1,
        clientVersion: 1,
        members: {
          $map: {
            input: "$members",
            as: "m",
            in: { $mergeObjects: ["$$m", { acceptedVersion: { $cond: [{ $eq: ["$$m.response", "accepted"] }, 1, 0] }, terms: { $ifNull: ["$$m.terms", { price: "$$m.price" }] } }] },
          },
        },
      },
    },
  ], { updatePipeline: true });
  return r.modifiedCount;
};
