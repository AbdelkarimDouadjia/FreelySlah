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
  getSaved,
  saveItem,
  unsaveItem,
  mergeSaved,
  unsaveProject,
  deletionCheck,
  exportMe,
  getWaiting,
} from "../controllers/user.controller.js";
import { verifyToken, optionalAuth } from "../middleware/jwt.js";
import { declareCredential, myCredentials, removeCredential } from "../controllers/credential.controller.js";
import { strictLimiter } from "../middleware/security.js";

const router = express.Router();
router.get("/", getUsers);
router.get("/me", verifyToken, getMe);
router.get("/me/export", verifyToken, exportMe);
router.get("/me/waiting", verifyToken, getWaiting);
router.get("/me/deletion-check", verifyToken, deletionCheck);
router.delete("/me", verifyToken, strictLimiter, deleteUser);
router.put("/me/mode", verifyToken, switchMode);
router.get("/me/saved", verifyToken, getSaved);
router.post("/me/saved", verifyToken, mergeSaved);
router.put("/me/saved/:kind/:id", verifyToken, saveItem);
router.delete("/me/saved/:kind/:id", verifyToken, unsaveItem);
router.get("/me/saved-projects", verifyToken, getSavedProjects);
router.post("/me/saved-projects/:projectId", verifyToken, saveProject);
router.delete("/me/saved-projects/:projectId", verifyToken, unsaveProject);
router.get("/me/credentials", verifyToken, myCredentials);
router.post("/me/credentials", verifyToken, declareCredential);
router.delete("/me/credentials/:cid", verifyToken, removeCredential);
router.get("/:id", optionalAuth, getUser);
router.put("/:id", verifyToken, updateUser);
router.delete("/:id", verifyToken, strictLimiter, deleteUser);

export default router;
