import express from "express";
import {
  createProposal,
  deleteProposal,
  updateProposal,
  getProposal,
  getProposals,
  acceptProposal,
  rejectProposal,
  answerSchedule,
  recommendProposal,
} from "../controllers/proposal.controller.js";
import { verifyToken, requireVerified } from "../middleware/jwt.js";

const router = express.Router();

router.post("/", verifyToken, requireVerified, createProposal);
router.get("/", verifyToken, getProposals);
router.get("/single/:id", verifyToken, getProposal);
router.put("/:id", verifyToken, updateProposal);
router.delete("/:id", verifyToken, deleteProposal);
router.post("/:id/accept", verifyToken, requireVerified, acceptProposal);
router.post("/:id/reject", verifyToken, rejectProposal);
router.post("/:id/schedule", verifyToken, answerSchedule);
router.post("/:id/recommend", verifyToken, recommendProposal);

export default router;
