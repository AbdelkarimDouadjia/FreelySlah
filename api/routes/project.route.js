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
} from "../controllers/project.controller.js";
import { verifyToken, optionalAuth, requireVerified } from "../middleware/jwt.js";
import { uploadMiddleware } from "../middleware/upload.js";

const router = express.Router();
const files = uploadMiddleware.array("files", 10);

router.post("/", verifyToken, requireVerified, files, createProject);
router.delete("/:id", verifyToken, deleteProject);
router.put("/:id", verifyToken, files, updateProject);
router.get("/recommended", verifyToken, getRecommended);
router.get("/:id/matches", verifyToken, getMatches);
router.post("/:id/invite", verifyToken, requireVerified, inviteFreelancer);
router.get("/single/:id", optionalAuth, getProject);
router.get("/", optionalAuth, getProjects);

export default router;
