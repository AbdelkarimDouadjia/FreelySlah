import express from "express";
import { verifyToken } from "../middleware/jwt.js";
import {
  acceptProject,
  acknowledgeReport,
  createReport,
  addVersion,
  adviseScope,
  archiveDocument,
  createDocument,
  createRisk,
  createTask,
  decideScope,
  getActivity,
  getWorkspace,
  moveTask,
  proposeScope,
  reviewTask,
  submitTask,
  updateRisk,
  updateTask,
} from "../controllers/workspace.controller.js";

const router = express.Router();
router.use(verifyToken);

router.get("/:projectId", getWorkspace);
router.get("/:projectId/activity", getActivity);
router.post("/:projectId/tasks", createTask);
router.patch("/:projectId/tasks/:taskId", updateTask);
router.post("/:projectId/tasks/:taskId/move", moveTask);
router.post("/:projectId/tasks/:taskId/submit", submitTask);
router.post("/:projectId/tasks/:taskId/review", reviewTask);
router.post("/:projectId/documents", createDocument);
router.post("/:projectId/documents/:docId/versions", addVersion);
router.post("/:projectId/documents/:docId/archive", archiveDocument);
router.post("/:projectId/scope", proposeScope);
router.post("/:projectId/scope/:scopeId/advise", adviseScope);
router.post("/:projectId/scope/:scopeId/decide", decideScope);
router.post("/:projectId/risks", createRisk);
router.patch("/:projectId/risks/:riskId", updateRisk);
router.post("/:projectId/accept", acceptProject);
router.post("/:projectId/reports", createReport);
router.post("/:projectId/reports/:reportId/ack", acknowledgeReport);

export default router;
