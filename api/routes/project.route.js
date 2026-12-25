import express from "express";
import {
  createProject,
  deleteProject,
  updateProject,
  getProject,
  getProjects,
  getMatches,
  inviteFreelancer,
  getRecommended,
  getTeamOptions,
  applyTeamOption,
  removeRoleAgent,
} from "../controllers/project.controller.js";
import { verifyToken, optionalAuth, requireVerified } from "../middleware/jwt.js";
import {
  deleteInterest,
  getDiscovery,
  getMyDiscovery,
  postInterest,
  postTeam,
  postTeamCancel,
  postTeamReconfirm,
  postTeamProposal,
  postTeamResponse,
} from "../controllers/teamDiscovery.controller.js";
import { uploadMiddleware } from "../middleware/upload.js";

const router = express.Router();
const files = uploadMiddleware.array("files", 10);

router.post("/", verifyToken, requireVerified, files, createProject);
router.delete("/:id", verifyToken, deleteProject);
router.put("/:id", verifyToken, files, updateProject);
router.get("/recommended", verifyToken, getRecommended);
// Team discovery before proposals: suggested → interested → confirmed
router.post("/teams/:draftId/respond", verifyToken, requireVerified, postTeamResponse);
router.post("/teams/:draftId/cancel", verifyToken, postTeamCancel);
router.post("/teams/:draftId/reconfirm", verifyToken, requireVerified, postTeamReconfirm);
router.post("/teams/:draftId/proposal", verifyToken, requireVerified, postTeamProposal);
router.get("/:id/discovery", verifyToken, getDiscovery);
router.get("/:id/discovery/mine", verifyToken, getMyDiscovery);
router.post("/:id/interest", verifyToken, requireVerified, postInterest);
router.delete("/:id/interest", verifyToken, deleteInterest);
router.post("/:id/teams", verifyToken, requireVerified, postTeam);
router.get("/:id/matches", verifyToken, getMatches);
router.get("/:id/team-options", verifyToken, getTeamOptions);
router.post("/:id/team-options/apply", verifyToken, requireVerified, applyTeamOption);
router.delete("/:id/roles/:roleId/agent", verifyToken, removeRoleAgent);
router.post("/:id/invite", verifyToken, requireVerified, inviteFreelancer);
router.get("/single/:id", optionalAuth, getProject);
router.get("/", optionalAuth, getProjects);

export default router;
