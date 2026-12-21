import express from "express";
import { verifyToken, requireVerified } from "../middleware/jwt.js";
import { amend, answerCancel, cancelMilestone, decide, end, fund, getContract, listContracts } from "../controllers/contract.controller.js";

// Submitting, accepting, asking for changes and disputing a funded milestone use
// the milestone's order: /api/orders/:orderId/(deliver|complete|revision|dispute).
const router = express.Router();

router.use(verifyToken);
router.get("/", listContracts);
router.get("/:id", getContract);
router.post("/:id/milestones/:mid/fund", requireVerified, fund);
router.post("/:id/milestones/:mid/cancel", cancelMilestone);
router.post("/:id/milestones/:mid/cancel-answer", answerCancel);
router.post("/:id/amendments", amend);
router.post("/:id/amendments/:aid/accept", decide("accept"));
router.post("/:id/amendments/:aid/reject", decide("reject"));
router.post("/:id/amendments/:aid/withdraw", decide("withdraw"));
router.post("/:id/end", end);

export default router;
