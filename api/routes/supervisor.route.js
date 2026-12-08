import express from "express";
import { optionalAuth, verifyToken } from "../middleware/jwt.js";
import { getSupervisor, inviteSupervisor, listSupervisors, updateMyProfile } from "../controllers/supervisor.controller.js";

const router = express.Router();

router.get("/", optionalAuth, listSupervisors);
router.put("/me", verifyToken, updateMyProfile);
router.get("/:id", optionalAuth, getSupervisor);
router.post("/:id/invite", verifyToken, inviteSupervisor);

export default router;
