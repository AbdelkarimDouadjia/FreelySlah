// Team discovery before proposals (see services/teamDiscovery.js).
import { z } from "zod";
import Project from "../models/project.model.js";
import createError from "../utils/createError.js";
import { asyncHandler, assertId, validate } from "../utils/helpers.js";
import { cancelTeam, discovery, expressInterest, myDiscovery, proposeFromTeam, proposeTeam, reconfirmTeam, respondToTeam, withdrawInterest } from "../services/teamDiscovery.js";

const loadProject = async (id) => {
  assertId(id, "Project");
  const project = await Project.findById(id);
  if (!project) throw createError(404, "Project not found!");
  return project;
};

const interestSchema = z.object({
  roleId: z.string().min(1),
  price: z.coerce.number().positive("Give an indicative price."),
  note: z.string().trim().min(20, "Say in a few words (20 characters or more) why you fit this role.").max(2000),
  plan: z
    .object({
      startDate: z.coerce.date().nullable().optional(),
      durationDays: z.coerce.number().int().min(1).max(730).nullable().optional(),
      weeklyHours: z.coerce.number().min(1).max(80).nullable().optional(),
    })
    .optional()
    .default({}),
});

// GET /projects/:id/discovery – client or hired supervisor
export const getDiscovery = asyncHandler(async (req, res) => {
  const project = await loadProject(req.params.id);
  if (String(project.userId) !== req.userId && project.supervisor?.userId !== req.userId && !req.isAdmin) {
    throw createError(403, "Only the client or the project supervisor can see this.");
  }
  res.json(await discovery(project));
});

// GET /projects/:id/discovery/mine – a freelancer's interest and teams on this project
export const getMyDiscovery = asyncHandler(async (req, res) => {
  res.json(await myDiscovery(await loadProject(req.params.id), req.userId));
});

// POST /projects/:id/interest { roleId, price, note, plan }
export const postInterest = asyncHandler(async (req, res) => {
  const project = await loadProject(req.params.id);
  res.status(201).json(await expressInterest(project, req.userId, validate(interestSchema, req.body)));
});

// DELETE /projects/:id/interest
export const deleteInterest = asyncHandler(async (req, res) => {
  res.json(await withdrawInterest(await loadProject(req.params.id), req.userId));
});

// POST /projects/:id/teams { members: [{ roleId, freelancerId }] } – client only
export const postTeam = asyncHandler(async (req, res) => {
  const project = await loadProject(req.params.id);
  if (String(project.userId) !== req.userId) throw createError(403, "Only the client can propose a team.");
  const members = (Array.isArray(req.body.members) ? req.body.members : []).slice(0, 12);
  res.status(201).json(await proposeTeam(project, req.userId, members));
});

const draftId = (req) => {
  assertId(req.params.draftId, "Team");
  return req.params.draftId;
};
const versionOf = (body) => {
  const v = body.version;
  if (!Number.isInteger(v) || v < 1) throw createError(400, "Say which version of the team you are answering.");
  return v;
};
// POST /projects/teams/:draftId/respond { accept, version } – version: the team version shown
export const postTeamResponse = asyncHandler(async (req, res) => {
  if (typeof req.body.accept !== "boolean") throw createError(400, "Say yes or no.");
  res.json(await respondToTeam(draftId(req), req.userId, req.body.accept, versionOf(req.body)));
});
// POST /projects/teams/:draftId/reconfirm { version } – the client confirms a team whose terms changed
export const postTeamReconfirm = asyncHandler(async (req, res) => res.json(await reconfirmTeam(draftId(req), req.userId, versionOf(req.body))));
// POST /projects/teams/:draftId/cancel
export const postTeamCancel = asyncHandler(async (req, res) => res.json(await cancelTeam(draftId(req), req.userId)));
// POST /projects/teams/:draftId/proposal – a confirmed member sends their proposal
export const postTeamProposal = asyncHandler(async (req, res) => res.status(201).json(await proposeFromTeam(draftId(req), req.userId)));
