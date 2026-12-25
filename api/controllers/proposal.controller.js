import { z } from "zod";
import { assertOwnFiles, claimFiles } from "../services/fileAccess.js";
import Proposal from "../models/proposal.model.js";
import Project from "../models/project.model.js";
import Order from "../models/order.model.js";
import createError from "../utils/createError.js";
import { asyncHandler, assertId, roundMoney, validate } from "../utils/helpers.js";
import { notify } from "../services/notify.js";
import { attachUsers } from "../services/users.js";
import Payment from "../models/payment.model.js";
import { calcFees, closePayment, reservationEnd, startPayment } from "../services/orders.js";
import { withTransaction } from "../services/db.js";
import { budgetSummary } from "../services/projectBudget.js";
import Contract from "../models/contract.model.js";
import User from "../models/user.model.js";
import { assertNoSeatConflict, assertQualifiedFor, relationships } from "../services/supervision.js";
import { createContractHire, validatePlan } from "../services/contracts.js";
import { DAY, hirePlan, prerequisiteStatus, reserveCapacity } from "../services/availability.js";
import { AGENT_DAYS, agentAtWork } from "../services/agents/seats.js";

/** Which seat a proposal targets on a project, and whether it is still free. */
const seatFor = (project, { kind, roleId }) => {
  if (kind === "supervisor") {
    if (!project.supervisor?.enabled) throw createError(400, "This project doesn't use a supervisor.");
    return { label: "Supervisor", filled: Boolean(project.supervisor.userId) };
  }
  if (project.isTeam) {
    const role = roleId && project.roles.id(roleId);
    if (!role) throw createError(400, "Choose the role you are applying for.");
    return { role, label: role.title, filled: Boolean(role.freelancerId || role.agent) };
  }
  return { label: "Freelancer", filled: Boolean(project.hiredFreelancerId) };
};

const acceptingProposals = (project) => ["open", "in_progress"].includes(project.status) && !project.acceptance?.at;

const totalFor = (project, hourlyPrice, estimatedHours) =>
  roundMoney(project.budgetType === "hourly" ? hourlyPrice * (estimatedHours || 1) : hourlyPrice);

const createSchema = z.object({
  projectId: z.string().min(1),
  kind: z.enum(["work", "supervisor"]).optional().default("work"),
  roleId: z.string().optional(),
  coverLetter: z.string().trim().min(20, "Cover letter must be at least 20 characters").max(5000),
  hourlyPrice: z.coerce.number().positive("Price must be greater than 0").optional(),
  estimatedHours: z.coerce.number().min(0).optional().default(1),
  attachments: z.array(z.object({ fileName: z.string(), fileType: z.string().optional(), url: z.string(), size: z.number().optional() })).optional(),
  // Supervisor applicants: anything the client should know (earlier work with them or the team)
  conflictDeclaration: z.string().trim().max(1000).optional().default(""),
  // The freelancer's own schedule for this job; each part may be left out (then it is unknown)
  plan: z
    .object({
      startDate: z.coerce.date().nullable().optional(),
      durationDays: z.coerce.number().int().min(1).max(730).nullable().optional(),
      weeklyHours: z.coerce.number().min(1).max(80).nullable().optional(),
    })
    .optional(),
});

export const createProposal = asyncHandler(async (req, res) => {
  const data = validate(createSchema, req.body);
  assertId(data.projectId, "Project");
  const project = await Project.findById(data.projectId);
  if (!project) throw createError(404, "Project not found!");
  if (project.userId.toString() === req.userId) throw createError(400, "You can't send a proposal to your own project.");
  const seat = seatFor(project, data);
  if (!acceptingProposals(project) || seat.filled) {
    throw createError(400, `This ${data.kind === "supervisor" ? "supervisor seat" : project.isTeam ? "role" : "project"} is no longer accepting proposals.`);
  }
  const roleId = data.kind === "work" && project.isTeam ? String(seat.role._id) : null;
  if (data.kind === "work" && project.isTeam) {
    const taken = await Proposal.exists({ projectId: data.projectId, sellerId: req.userId, kind: "work", status: { $in: ["pending", "accepted"] } });
    if (taken) throw createError(400, "You already applied for a role in this team. Withdraw it to apply for another one.");
  }
  if (data.kind === "work" && !data.hourlyPrice) throw createError(400, "Price must be greater than 0");
  await assertNoSeatConflict(project, req.userId, data.kind);
  if (data.kind === "supervisor") {
    const me = await User.findById(req.userId).select("supervisorProfile supervisorQualifications").lean();
    if (!me?.supervisorProfile?.enabled) {
      throw createError(400, "Publish your supervisor profile first (Settings → Supervisor profile), so the client can judge your experience.", {
        code: "SUPERVISOR_PROFILE_REQUIRED",
      });
    }
    assertQualifiedFor(project, me);
  } else {
    data.conflictDeclaration = "";
  }

  const existing = await Proposal.findOne({ projectId: data.projectId, sellerId: req.userId, kind: data.kind, roleId });
  if (existing && existing.status !== "withdrawn") {
    throw createError(400, "You have already submitted this proposal.");
  }
  if (existing) await existing.deleteOne();

  await assertOwnFiles(data.attachments, req.userId, "proposal");
  // The supervisor's price is the percentage the client set, not a bid
  const supervisorFee = data.kind === "supervisor" ? project.supervisorFee : 0;
  const proposal = await Proposal.create({
    ...data,
    roleId,
    hourlyPrice: data.kind === "supervisor" ? supervisorFee : data.hourlyPrice,
    estimatedHours: data.kind === "supervisor" ? 1 : data.estimatedHours,
    sellerId: req.userId,
    buyerId: project.userId.toString(),
    totalPrice: data.kind === "supervisor" ? supervisorFee : totalFor(project, data.hourlyPrice, data.estimatedHours),
  });
  if (data.attachments?.length) {
    proposal.attachments = await claimFiles(data.attachments, req.userId, { kind: "proposal", id: proposal._id });
    await proposal.save();
  }
  await Project.updateOne({ _id: project._id }, { $inc: { proposalsCount: 1 } });
  const notice = {
    type: "proposal",
    title: data.kind === "supervisor" ? "New supervisor application" : "New proposal received",
    message: `A freelancer applied${project.isTeam || data.kind === "supervisor" ? ` as ${seat.label}` : ""} for "${project.title}".`,
    link: `/manageprojects/${project._id}`,
  };
  notify(project.userId, notice);
  if (project.supervisor?.userId && project.supervisor.userId !== req.userId) notify(project.supervisor.userId, notice);
  res.status(201).json(proposal);
});

const load = async (id) => {
  assertId(id, "Proposal");
  const p = await Proposal.findById(id);
  if (!p) throw createError(404, "Proposal not found!");
  return p;
};

// Freelancer edits a pending proposal
export const updateProposal = asyncHandler(async (req, res) => {
  const proposal = await load(req.params.id);
  if (proposal.sellerId !== req.userId) throw createError(403, "You can update only your proposal!");
  if (proposal.status !== "pending") throw createError(400, "Only pending proposals can be edited.");
  const data = validate(createSchema.partial().omit({ projectId: true, kind: true, roleId: true }), req.body);
  const project = await Project.findById(proposal.projectId);
  if (data.attachments) data.attachments = await claimFiles(data.attachments, req.userId, { kind: "proposal", id: proposal._id });
  let set;
  if (proposal.kind === "supervisor") {
    set = { coverLetter: data.coverLetter ?? proposal.coverLetter, ...(data.attachments ? { attachments: data.attachments } : {}) };
  } else {
    set = { ...data };
    const hourly = data.hourlyPrice ?? proposal.hourlyPrice;
    const hours = data.estimatedHours ?? proposal.estimatedHours;
    if (project) set.totalPrice = totalFor(project, hourly, hours);
    // New terms: a schedule the client chose for the old ones no longer stands
    if (proposal.schedule?.status && proposal.schedule.status !== "none") set.schedule = { status: "none", rev: (proposal.schedule.rev || 0) + 1 };
  }
  // Only while still pending, and never interleaved with a hire (which bumps termsSeq)
  const saved = await Proposal.findOneAndUpdate(
    { _id: proposal._id, status: "pending", termsSeq: proposal.termsSeq || 0 },
    { $set: set, $inc: { termsSeq: 1 } },
    { returnDocument: "after", runValidators: true }
  );
  if (!saved) throw createError(409, "This proposal changed meanwhile (a hire may be in progress). Reload and try again.");
  res.json(saved);
});

// POST /proposals/:id/schedule { rev, accept } – the freelancer agrees to (or declines) the schedule
// the client chose in team options. rev must be the schedule they were shown.
export const answerSchedule = asyncHandler(async (req, res) => {
  const { rev, accept } = validate(z.object({ rev: z.number().int().min(0), accept: z.boolean() }).strict(), req.body);
  const proposal = await load(req.params.id);
  if (proposal.sellerId !== req.userId) throw createError(403, "Only the freelancer who sent this proposal can answer.");
  const saved = await Proposal.findOneAndUpdate(
    { _id: proposal._id, status: "pending", "schedule.status": "proposed", "schedule.rev": rev },
    { $set: { "schedule.status": accept ? "agreed" : "declined", "schedule.respondedAt": new Date() }, $inc: { termsSeq: 1 } },
    { returnDocument: "after" }
  );
  if (!saved) throw createError(409, "This schedule is no longer the one waiting for your answer. Reload the page.", { code: "SCHEDULE_CHANGED" });
  notify(saved.buyerId, {
    type: "proposal",
    title: accept ? "Schedule agreed" : "Schedule declined",
    message: accept ? "The freelancer agreed to the schedule you chose. You can hire them now." : "The freelancer declined the schedule you chose. Pick another option or discuss the dates.",
    link: `/project/${saved.projectId}`,
  });
  res.json(saved);
});

// Freelancer withdraws (soft) / client rejects
export const deleteProposal = asyncHandler(async (req, res) => {
  const proposal = await load(req.params.id);
  if (proposal.sellerId !== req.userId && !req.isAdmin) throw createError(403, "You can withdraw only your proposal!");
  if (proposal.status === "accepted") throw createError(400, "An accepted proposal can't be withdrawn.");
  await proposal.deleteOne();
  await Project.updateOne({ _id: proposal.projectId, proposalsCount: { $gt: 0 } }, { $inc: { proposalsCount: -1 } });
  res.status(200).json({ message: "Proposal has been withdrawn." });
});

export const rejectProposal = asyncHandler(async (req, res) => {
  const proposal = await load(req.params.id);
  if (proposal.buyerId !== req.userId) throw createError(403, "Only the project owner can decline proposals.");
  if (proposal.status !== "pending") throw createError(400, `This proposal is already ${proposal.status}.`);
  proposal.status = "rejected";
  await proposal.save();
  notify(proposal.sellerId, {
    type: "proposal",
    title: "Proposal declined",
    message: "The client declined your proposal.",
    link: `/project/${proposal.projectId}`,
  });
  res.json(proposal);
});

const scheduleError = (code, message, details = {}) => createError(409, message, { code, ...details });

/**
 * The dates and hours a hire reserves, checked against what may have changed since they were chosen:
 * the calendar, the project's deadline and start, and the roles this one waits for (or that wait
 * for it). Throws 409 with a SCHEDULE_* code when the hire can't keep its promise.
 */
const hireTiming = async (project, proposal, session) => {
  const sched = proposal.schedule || {};
  if (sched.status === "proposed") {
    throw scheduleError("SCHEDULE_NOT_AGREED", "The freelancer hasn't agreed to the schedule you chose yet.", { schedule: { start: sched.start, end: sched.end, weeklyHours: sched.weeklyHours } });
  }
  if (sched.status === "declined") throw scheduleError("SCHEDULE_DECLINED", "The freelancer declined the schedule you chose. Choose another option first.");
  const agreed = sched.status === "agreed";
  let timing;
  if (agreed) {
    timing = { start: new Date(sched.start), end: new Date(sched.end), weeklyHours: sched.weeklyHours ?? null };
    const today = new Date(new Date().toISOString().slice(0, 10));
    const startDay = project.startDate ? new Date(new Date(project.startDate).toISOString().slice(0, 10)) : null;
    if (timing.start < today || (startDay && timing.start < startDay)) {
      throw scheduleError("SCHEDULE_STALE", "The agreed schedule starts before the work can begin. Apply a team option again to choose new dates.");
    }
    if (project.deadline) {
      const last = new Date(new Date(project.deadline).toISOString().slice(0, 10)).getTime() + DAY;
      if (timing.end.getTime() > last) throw scheduleError("SCHEDULE_PAST_DEADLINE", "The agreed schedule ends after the project's deadline.");
    }
  } else {
    const seller = await User.findById(proposal.sellerId).select("workPlan").session(session).lean();
    timing = hirePlan(proposal, {
      from: project.startDate && project.startDate > new Date() ? project.startDate : new Date(),
      hours: project.budgetType === "hourly" ? proposal.estimatedHours : null,
      workPlan: seller?.workPlan,
    });
  }
  if (!project.isTeam || proposal.kind === "supervisor" || !proposal.roleId) return timing;

  // Roles this one waits for: their hired work must end before this starts
  const role = project.roles.id(proposal.roleId);
  const before = (role?.dependsOn || []).map(String).filter((d) => project.roles.id(d));
  // …directly, or through a role an agent holds, which takes its planned day in between
  const lag = new Map([[String(proposal.roleId), 0]]);
  for (let grew = true; grew; ) {
    grew = false;
    for (const r of project.roles.filter(agentAtWork)) {
      const days = Math.max(-1, ...(r.dependsOn || []).map((d) => lag.get(String(d)) ?? -1));
      if (days >= 0 && !lag.has(String(r._id))) grew = Boolean(lag.set(String(r._id), days + AGENT_DAYS));
    }
  }
  const lagOf = new Map(project.roles.map((r) => [String(r._id), Math.max(-1, ...(r.dependsOn || []).map((d) => lag.get(String(d)) ?? -1))]));
  const after = [...lagOf].filter(([id, days]) => days >= 0 && !lag.has(id)).map(([id]) => id);
  const status = await prerequisiteStatus(project, [...before, ...after], { session });
  for (const d of before) {
    const s = status.get(d);
    if (!s || s.state === "done" || s.state === "open") continue;
    if (s.state === "planned" && s.end > timing.start) {
      if (s.agent) throw scheduleError("SCHEDULE_CONFLICT", `"${role.title}" waits for "${s.title}", which an agent holds. Run the agent and accept its result first, or choose a later start.`, { waitsFor: { roleId: d, end: s.end } });
      throw scheduleError("SCHEDULE_CONFLICT", `"${role.title}" would start before "${s.title}", which it waits for, is planned to finish.`, { waitsFor: { roleId: d, end: s.end } });
    }
    if (s.state !== "planned" && agreed) {
      throw scheduleError("SCHEDULE_CONFLICT", `"${s.title}", which "${role.title}" waits for, has no reliable end date (${s.state}). Choose the dates again.`, { waitsFor: { roleId: d, state: s.state } });
    }
  }
  // Roles that wait for this one and are already hired: this work must end before theirs starts
  for (const d of after) {
    const s = status.get(d);
    if (s?.state !== "planned" || !s.start || !timing.end) continue;
    if (timing.end.getTime() + lagOf.get(d) * DAY > s.start.getTime()) {
      throw scheduleError("SCHEDULE_CONFLICT", `"${role.title}" would end after "${s.title}", which waits for it, is planned to start.`, { blocks: { roleId: d, start: s.start } });
    }
  }
  return timing;
};

/**
 * Client hires the freelancer: creates a project order and starts the escrow payment.
 * The proposal is marked accepted once the payment succeeds.
 */
export const acceptProposal = asyncHandler(async (req, res) => {
  const loaded = await load(req.params.id);
  const proposal = loaded;
  if (proposal.buyerId !== req.userId) throw createError(403, "Only the project owner can hire.");
  if (proposal.status !== "pending") throw createError(400, `This proposal is already ${proposal.status}.`);
  const sameSeat = await Proposal.find({ projectId: proposal.projectId, kind: proposal.kind, roleId: proposal.roleId }).select("_id").lean();
  const seatProposalIds = sameSeat.map((p) => String(p._id));

  // An earlier unpaid hire for the same seat: close its checkout at the provider first, so it
  // can't be paid after we hire someone else.
  const earlier = await Order.find({ projectId: proposal.projectId, proposalId: { $in: seatProposalIds }, status: "pending_payment" });
  for (const o of earlier) {
    const payment = o.paymentId && (await Payment.findById(o.paymentId));
    if (payment) {
      const closed = await closePayment(payment, "canceled");
      if (closed.status === "paid") throw createError(409, "An earlier payment for this seat just went through. Reload the page.");
    }
  }

  // Optional milestone plan: [{ title, amount, dueDate, scope, deliverable }] adding up to the price.
  // Only the first milestone is funded now; the rest are funded one by one later.
  const plan = Array.isArray(req.body.milestones) && req.body.milestones.length ? req.body.milestones : null;

  // Budget check and order creation in one transaction. Bumping project.hireSeq makes two
  // simultaneous hires on the same project conflict, so the second one is retried and sees the
  // first one's reservation.
  const order = await withTransaction(async (session) => {
    const project = await Project.findOneAndUpdate({ _id: loaded.projectId }, { $inc: { hireSeq: 1, workRev: 1 } }, { returnDocument: "after", session });
    // The proposal's terms as they are now, locked against edits and schedule answers meanwhile
    const proposal = await Proposal.findOneAndUpdate({ _id: loaded._id, status: "pending" }, { $inc: { termsSeq: 1 } }, { returnDocument: "after", session });
    if (!proposal) throw createError(409, "This proposal changed meanwhile. Reload the page.");
    if (!project || !acceptingProposals(project)) throw createError(400, "This project is not open anymore.");
    const seat = seatFor(project, proposal);
    if (seat.filled) throw createError(400, `${seat.label} is already hired for this project.`);
    await assertNoSeatConflict(project, proposal.sellerId, proposal.kind || "work");
    // checked again at hire time: a verification can be withdrawn or expire after applying
    if (proposal.kind === "supervisor" && project.supervisor?.requireVerified) {
      assertQualifiedFor(project, await User.findById(proposal.sellerId).select("supervisorQualifications").session(session).lean());
    }
    const inFlight = await Order.exists({
      projectId: String(project._id),
      proposalId: { $in: seatProposalIds },
      status: "pending_payment",
    }).session(session);
    const pendingContract = await Contract.exists({
      projectId: String(project._id),
      "seat.kind": proposal.kind || "work",
      "seat.roleId": proposal.roleId || null,
      status: "pending",
    }).session(session);
    if (inFlight || pendingContract) throw createError(409, `A payment for the ${seat.label} seat is already in progress. Finish or cancel it first.`);

    const price = roundMoney(
      proposal.kind === "supervisor"
        ? project.supervisorFee
        : proposal.totalPrice || totalFor(project, proposal.hourlyPrice, proposal.estimatedHours)
    );

    // Role budgets are hard limits: the client changes the split explicitly by editing the project.
    if (seat.role?.budget && price > seat.role.budget) {
      throw createError(
        400,
        `The "${seat.role.title}" role has a budget of ${seat.role.budget} DZD and this proposal asks ${price} DZD. Edit the role budget or negotiate the price.`
      );
    }
    const budget = await budgetSummary(project, session);
    if (budget) {
      const available = budget.remaining + (proposal.kind === "supervisor" ? budget.reserved : 0);
      if (price > available) {
        throw createError(
          400,
          `This hire (${price} DZD) exceeds the ${available} DZD left in your budget. Raise the budget or negotiate the price.`
        );
      }
    }

    // The freelancer's time: the schedule chosen in team options when there is one (and only once
    // they agreed to it), otherwise their own offer. A pending payment holds the capacity until the
    // order's reservation ends; once paid it is confirmed.
    const timing = await hireTiming(project, proposal, session);
    await reserveCapacity(proposal.sellerId, timing, { session });

    if (plan) {
      if (proposal.kind === "supervisor") throw createError(400, "The supervision fee is paid in one go; milestones are for work seats.");
      const { order: first } = await createContractHire(
        {
          project,
          proposal,
          seat: { kind: proposal.kind || "work", roleId: proposal.roleId || null },
          price,
          plan: validatePlan(plan, price),
          buyerId: req.userId,
          provider: req.body.provider || "chargily",
          title: project.isTeam ? `${project.title} – ${seat.label}` : project.title,
          timing,
        },
        session
      );
      return first;
    }

    const tierTitle =
      proposal.kind === "supervisor"
        ? `Project supervision (${project.supervisor.feePercent}% of ${project.budget} DZD)`
        : project.budgetType === "hourly"
          ? `${proposal.estimatedHours} h × ${proposal.hourlyPrice} DZD`
          : "Fixed price";
    const [created] = await Order.create(
      [
        {
          type: "project",
          buyerId: req.userId,
          sellerId: proposal.sellerId,
          projectId: String(project._id),
          proposalId: String(proposal._id),
          seat: { kind: proposal.kind || "work", roleId: proposal.roleId || null },
          title: project.isTeam || proposal.kind === "supervisor" ? `${project.title} – ${seat.label}` : project.title,
          price,
          ...calcFees(price),
          paymentMethod: req.body.provider || "chargily",
          tier: { title: tierTitle, price },
          reservedUntil: reservationEnd(),
          plan: timing,
        },
      ],
      { session }
    );
    return created;
  });

  const { payment, redirectUrl } = await startPayment({
    buyerId: req.userId,
    orders: [order],
    provider: order.paymentMethod,
    description: `FreelySlah – ${order.title}`,
  });
  res.status(201).json({ orderId: order._id, paymentId: payment._id, redirectUrl });
});

export const getProposal = asyncHandler(async (req, res) => {
  const proposal = await load(req.params.id);
  if (![proposal.sellerId, proposal.buyerId].includes(req.userId) && !req.isAdmin) {
    throw createError(403, "Not allowed.");
  }
  res.status(200).json(await attachUsers(proposal, { field: "sellerId", as: "freelancer" }));
});

/**
 * GET /proposals?projectId=… (project owner sees all, freelancers see only their own)
 * GET /proposals?mine=true (freelancer: my proposals with project info)
 */
export const getProposals = asyncHandler(async (req, res) => {
  const q = req.query;
  const filter = {};
  let disclose = null; // the project whose client (and supervisor) sees prior relationships
  if (q.projectId) {
    assertId(q.projectId, "Project");
    const project = await Project.findById(q.projectId).select("userId supervisor");
    if (!project) throw createError(404, "Project not found!");
    filter.projectId = q.projectId;
    const canSeeAll = project.userId.toString() === req.userId || project.supervisor?.userId === req.userId || req.isAdmin;
    if (!canSeeAll) filter.sellerId = req.userId;
    else disclose = project;
  } else if (q.buyerId === req.userId || q.role === "client") {
    filter.buyerId = req.userId;
  } else {
    filter.sellerId = req.userId;
  }
  if (q.status) filter.status = q.status;

  const proposals = await Proposal.find(filter).sort({ createdAt: -1 }).limit(200);
  let out = await attachUsers(proposals, { field: "sellerId", as: "freelancer" });
  const projectIds = [...new Set(out.map((p) => p.projectId))];
  const projects = await Project.find({ _id: { $in: projectIds } }).select("title status budgetType category isTeam roles supervisor budget").lean();
  const byId = new Map(projects.map((p) => [String(p._id), p]));
  out = out.map((p) => ({ ...p, project: byId.get(p.projectId) || null }));
  if (disclose) {
    // Ties the client should weigh: a supervisor applicant and the client; the hired
    // supervisor and each freelancer applicant
    const clientId = String(disclose.userId);
    const supId = disclose.supervisor?.userId;
    out = await Promise.all(
      out.map(async (p) => ({
        ...p,
        relationships:
          p.kind === "supervisor"
            ? (await relationships(p.sellerId, clientId, { excludeProjectId: disclose._id })).map((r) => `with the client: ${r}`)
            : supId
              ? (await relationships(p.sellerId, supId, { excludeProjectId: disclose._id })).map((r) => `with the supervisor: ${r}`)
              : [],
      }))
    );
  }
  res.status(200).json(out);
});

// POST /proposals/:id/recommend { note, recommended } – the hired supervisor advises the client
export const recommendProposal = asyncHandler(async (req, res) => {
  const proposal = await load(req.params.id);
  const project = await Project.findById(proposal.projectId);
  if (!project || project.supervisor?.userId !== req.userId) throw createError(403, "Only the project supervisor can recommend proposals.");
  if (proposal.status !== "pending") throw createError(400, `This proposal is already ${proposal.status}.`);
  const on = req.body.recommended !== false;
  if (proposal.sellerId === req.userId) throw createError(400, "You can't recommend yourself.");
  let found = [];
  const declaration = String(req.body.declaration || "").trim().slice(0, 1000);
  if (on) {
    // A recommendation is only worth something if the client knows of any ties between the two
    found = await relationships(req.userId, proposal.sellerId, { excludeProjectId: project._id });
    if (found.length && declaration.length < 10) {
      throw createError(409, `You have a prior relationship with this freelancer (${found.join("; ")}). Declare it to the client to recommend them.`, {
        code: "CONFLICT_DECLARATION_REQUIRED",
        relationships: found,
      });
    }
  }
  proposal.recommendation = on
    ? { by: req.userId, note: String(req.body.note || "").trim().slice(0, 500), at: new Date(), relationships: found, declaration: found.length ? declaration : "" }
    : { by: null, note: "", at: null, relationships: [], declaration: "" };
  await proposal.save();
  if (on) {
    notify(project.userId, {
      type: "proposal",
      title: "Your supervisor recommends a freelancer",
      message: `A proposal for "${project.title}" was recommended${proposal.recommendation.note ? `: “${proposal.recommendation.note}”` : "."}`,
      link: `/manageprojects/${project._id}`,
    });
  }
  res.json(proposal);
});
