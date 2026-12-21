import express from "express";
import { optionalAuth, verifyToken } from "../middleware/jwt.js";
import { downloadFile, fileLink, fileMeta } from "../controllers/file.controller.js";

const router = express.Router();
// optionalAuth: a signed link works without a session; without one, the access check refuses
router.get("/:id", optionalAuth, downloadFile);
router.get("/:id/link", verifyToken, fileLink);
router.get("/:id/meta", verifyToken, fileMeta);

export default router;
