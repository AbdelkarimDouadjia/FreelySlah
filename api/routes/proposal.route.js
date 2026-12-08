import express from "express";
import {
  createProposal,
  deleteProposal,
  updateProposal,
  getProposal,
  getProposals,
  acceptProposal,
  rejectProposal,
  recommendProposal,
} from "../controllers/proposal.controller.js";
import { verifyToken } from "../middleware/jwt.js";

const router = express.Router();

router.post("/", verifyToken, createProposal);
router.get("/", verifyToken, getProposals);
router.get("/single/:id", verifyToken, getProposal);
router.put("/:id", verifyToken, updateProposal);
router.delete("/:id", verifyToken, deleteProposal);
router.post("/:id/accept", verifyToken, acceptProposal);
router.post("/:id/reject", verifyToken, rejectProposal);
router.post("/:id/recommend", verifyToken, recommendProposal);

export default router;
