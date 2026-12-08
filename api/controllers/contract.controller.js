import Contract from "../models/contract.model.js";
import Project from "../models/project.model.js";
import createError from "../utils/createError.js";
import { asyncHandler, assertId } from "../utils/helpers.js";
import { attachUsers } from "../services/users.js";
import {
  answerMilestoneCancel,
  contractView,
  decideAmendment,
  endContract,
  fundMilestone,
  loadContract,
  proposeAmendment,
  requestMilestoneCancel,
} from "../services/contracts.js";

const view = async (contract, role) => {
  const v = await contractView(contract);
  const [withUsers] = await attachUsers([v], { field: "freelancerId", as: "freelancer" });
  return { ...withUsers, myRole: role };
};

// GET /contracts?projectId=…  (client, project supervisor, admin: all; freelancer: their own)
// GET /contracts               (my contracts as client or freelancer)
export const listContracts = asyncHandler(async (req, res) => {
  const filter = {};
  if (req.query.projectId) {
    assertId(req.query.projectId, "Project");
    const project = await Project.findById(req.query.projectId).select("userId supervisor").lean();
    if (!project) throw createError(404, "Project not found.");
    filter.projectId = req.query.projectId;
    const seesAll = String(project.userId) === req.userId || project.supervisor?.userId === req.userId || req.isAdmin;
    if (!seesAll) filter.freelancerId = req.userId;
  } else {
    filter.$or = [{ clientId: req.userId }, { freelancerId: req.userId }];
  }
  if (req.query.status) filter.status = req.query.status;
  const contracts = await Contract.find(filter).sort({ createdAt: -1 }).limit(100);
  const out = [];
  for (const c of contracts) {
    const role = c.clientId === req.userId ? "client" : c.freelancerId === req.userId ? "freelancer" : req.isAdmin ? "admin" : "supervisor";
    out.push(await view(c, role));
  }
  res.json(out);
});

export const getContract = asyncHandler(async (req, res) => {
  assertId(req.params.id, "Contract");
  const { contract, role } = await loadContract(req.params.id, req);
  res.json(await view(contract, role));
});

const respond = async (req, res, status = 200) => {
  const { contract, role } = await loadContract(req.params.id, req);
  res.status(status).json(await view(contract, role));
};

// POST /contracts/:id/milestones/:mid/fund { provider }
export const fund = asyncHandler(async (req, res) => {
  assertId(req.params.id, "Contract");
  const result = await fundMilestone({ contractId: req.params.id, milestoneId: req.params.mid, userId: req.userId, provider: req.body.provider });
  res.status(201).json(result);
});

// POST /contracts/:id/amendments { note, add, edit, cancel }
export const amend = asyncHandler(async (req, res) => {
  assertId(req.params.id, "Contract");
  const { contract } = await loadContract(req.params.id, req);
  await proposeAmendment({ contract, userId: req.userId, body: req.body });
  await respond(req, res, 201);
});

// POST /contracts/:id/amendments/:aid/(accept|reject|withdraw) { reason }
export const decide = (decision) =>
  asyncHandler(async (req, res) => {
    assertId(req.params.id, "Contract");
    await loadContract(req.params.id, req);
    await decideAmendment({
      contractId: req.params.id,
      amendmentId: req.params.aid,
      userId: req.userId,
      decision,
      reason: String(req.body.reason || "").trim().slice(0, 1000),
    });
    await respond(req, res);
  });

// POST /contracts/:id/milestones/:mid/cancel { reason }
export const cancelMilestone = asyncHandler(async (req, res) => {
  assertId(req.params.id, "Contract");
  const { contract } = await loadContract(req.params.id, req);
  await requestMilestoneCancel({ contract, milestoneId: req.params.mid, userId: req.userId, reason: String(req.body.reason || "").trim().slice(0, 1000) });
  await respond(req, res);
});

// POST /contracts/:id/milestones/:mid/cancel-answer { accept }
export const answerCancel = asyncHandler(async (req, res) => {
  assertId(req.params.id, "Contract");
  const { contract } = await loadContract(req.params.id, req);
  await answerMilestoneCancel({ contract, milestoneId: req.params.mid, userId: req.userId, accept: req.body.accept === true });
  await respond(req, res);
});

// POST /contracts/:id/end { reason }
export const end = asyncHandler(async (req, res) => {
  assertId(req.params.id, "Contract");
  const { contract } = await loadContract(req.params.id, req);
  await endContract({ contract, userId: req.userId, reason: String(req.body.reason || "").trim().slice(0, 1000) });
  await respond(req, res);
});
