import { z } from "zod";
import Proposal from "../models/proposal.model.js";
import Project from "../models/project.model.js";
import Order from "../models/order.model.js";
import createError from "../utils/createError.js";
import { asyncHandler, assertId, roundMoney, validate } from "../utils/helpers.js";
import { notify } from "../services/notify.js";
import { attachUsers } from "../services/users.js";
import { calcFees, startPayment } from "../services/orders.js";

const totalFor = (project, hourlyPrice, estimatedHours) =>
  roundMoney(project.budgetType === "hourly" ? hourlyPrice * (estimatedHours || 1) : hourlyPrice);

const createSchema = z.object({
  projectId: z.string().min(1),
  coverLetter: z.string().trim().min(20, "Cover letter must be at least 20 characters").max(5000),
  hourlyPrice: z.coerce.number().positive("Price must be greater than 0"),
  estimatedHours: z.coerce.number().min(0).optional().default(1),
  attachments: z.array(z.object({ fileName: z.string(), fileType: z.string().optional(), url: z.string(), size: z.number().optional() })).optional(),
});

export const createProposal = asyncHandler(async (req, res) => {
  const data = validate(createSchema, req.body);
  assertId(data.projectId, "Project");
  const project = await Project.findById(data.projectId);
  if (!project) throw createError(404, "Project not found!");
  if (project.status !== "open") throw createError(400, "This project is no longer accepting proposals.");
  if (project.userId.toString() === req.userId) throw createError(400, "You can't send a proposal to your own project.");

  const existing = await Proposal.findOne({ projectId: data.projectId, sellerId: req.userId });
  if (existing && existing.status !== "withdrawn") {
    throw createError(400, "You have already submitted a proposal for this project.");
  }
  if (existing) await existing.deleteOne();

  const proposal = await Proposal.create({
    ...data,
    sellerId: req.userId,
    buyerId: project.userId.toString(),
    totalPrice: totalFor(project, data.hourlyPrice, data.estimatedHours),
  });
  await Project.updateOne({ _id: project._id }, { $inc: { proposalsCount: 1 } });
  notify(project.userId, {
    type: "proposal",
    title: "New proposal received",
    message: `A freelancer sent a proposal for "${project.title}".`,
    link: `/project/${project._id}`,
  });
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
  const data = validate(createSchema.partial().omit({ projectId: true }), req.body);
  Object.assign(proposal, data);
  const project = await Project.findById(proposal.projectId);
  if (project) proposal.totalPrice = totalFor(project, proposal.hourlyPrice, proposal.estimatedHours);
  await proposal.save();
  res.json(proposal);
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

/**
 * Client hires the freelancer: creates a project order and starts the escrow payment.
 * The proposal is marked accepted once the payment succeeds.
 */
export const acceptProposal = asyncHandler(async (req, res) => {
  const proposal = await load(req.params.id);
  if (proposal.buyerId !== req.userId) throw createError(403, "Only the project owner can hire.");
  if (proposal.status !== "pending") throw createError(400, `This proposal is already ${proposal.status}.`);
  const project = await Project.findById(proposal.projectId);
  if (!project || project.status !== "open") throw createError(400, "This project is not open anymore.");

  // Cancel previous unpaid attempts for this project
  await Order.updateMany(
    { projectId: String(project._id), status: "pending_payment" },
    { status: "cancelled", cancelledAt: new Date() }
  );

  const price = proposal.totalPrice || totalFor(project, proposal.hourlyPrice, proposal.estimatedHours);
  const order = await Order.create({
    type: "project",
    buyerId: req.userId,
    sellerId: proposal.sellerId,
    projectId: String(project._id),
    proposalId: String(proposal._id),
    title: project.title,
    price,
    ...calcFees(price),
    paymentMethod: req.body.provider || "chargily",
    tier: { title: project.budgetType === "hourly" ? `${proposal.estimatedHours} h × ${proposal.hourlyPrice} DZD` : "Fixed price", price },
  });
  const { payment, redirectUrl } = await startPayment({
    buyerId: req.userId,
    orders: [order],
    provider: order.paymentMethod,
    description: `FreelySlah – ${project.title}`,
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
  if (q.projectId) {
    assertId(q.projectId, "Project");
    const project = await Project.findById(q.projectId).select("userId");
    if (!project) throw createError(404, "Project not found!");
    filter.projectId = q.projectId;
    if (project.userId.toString() !== req.userId && !req.isAdmin) filter.sellerId = req.userId;
  } else if (q.buyerId === req.userId || q.role === "client") {
    filter.buyerId = req.userId;
  } else {
    filter.sellerId = req.userId;
  }
  if (q.status) filter.status = q.status;

  const proposals = await Proposal.find(filter).sort({ createdAt: -1 }).limit(200);
  let out = await attachUsers(proposals, { field: "sellerId", as: "freelancer" });
  const projectIds = [...new Set(out.map((p) => p.projectId))];
  const projects = await Project.find({ _id: { $in: projectIds } }).select("title status budgetType category").lean();
  const byId = new Map(projects.map((p) => [String(p._id), p]));
  out = out.map((p) => ({ ...p, project: byId.get(p.projectId) || null }));
  res.status(200).json(out);
});
