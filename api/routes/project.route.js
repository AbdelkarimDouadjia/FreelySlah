import express from "express";
import { createProject, deleteProject, updateProject, getProject, getProjects } from "../controllers/project.controller.js";
import { verifyToken, optionalAuth } from "../middleware/jwt.js";
import { uploadMiddleware } from "../middleware/upload.js";

const router = express.Router();
const files = uploadMiddleware.array("files", 10);

router.post("/", verifyToken, files, createProject);
router.delete("/:id", verifyToken, deleteProject);
router.put("/:id", verifyToken, files, updateProject);
router.get("/single/:id", optionalAuth, getProject);
router.get("/", optionalAuth, getProjects);

export default router;
