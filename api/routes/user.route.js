import express from "express";
import {
  deleteUser,
  getUsers,
  getUser,
  getMe,
  updateUser,
  switchMode,
  getSavedProjects,
  saveProject,
  unsaveProject,
} from "../controllers/user.controller.js";
import { verifyToken, optionalAuth } from "../middleware/jwt.js";

const router = express.Router();
router.get("/", getUsers);
router.get("/me", verifyToken, getMe);
router.put("/me/mode", verifyToken, switchMode);
router.get("/me/saved-projects", verifyToken, getSavedProjects);
router.post("/me/saved-projects/:projectId", verifyToken, saveProject);
router.delete("/me/saved-projects/:projectId", verifyToken, unsaveProject);
router.get("/:id", optionalAuth, getUser);
router.put("/:id", verifyToken, updateUser);
router.delete("/:id", verifyToken, deleteUser);

export default router;
