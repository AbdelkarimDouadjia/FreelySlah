import express from "express";
import { createReport } from "../controllers/report.controller.js";
import { verifyToken } from "../middleware/jwt.js";
import { strictLimiter } from "../middleware/security.js";

const router = express.Router();
router.post("/", verifyToken, strictLimiter, createReport);

export default router;
