import express from "express";
import { verifyToken, requireVerified } from "../middleware/jwt.js";
import {
  checkout,
  getOrders,
  getOrder,
  getOrderStats,
  updateProgress,
  deliverOrder,
  confirmOrder,
  requestRevision,
  openDispute,
  cancelOrder,
  adviseOrder,
  updateShipment,
  createReturn,
  answerOrderReturn,
  shipOrderReturn,
  receiveOrderReturn,
} from "../controllers/order.controller.js";

const router = express.Router();

router.use(verifyToken);
router.post("/checkout", requireVerified, checkout);
router.get("/", getOrders);
router.get("/stats", getOrderStats);
router.get("/:id", getOrder);
router.put("/:id/progress", updateProgress);
router.post("/:id/deliver", deliverOrder);
router.post("/:id/shipment", updateShipment);
router.post("/:id/return", createReturn);
router.post("/:id/return/approve", answerOrderReturn(true));
router.post("/:id/return/refuse", answerOrderReturn(false));
router.post("/:id/return/shipped", shipOrderReturn);
router.post("/:id/return/received", receiveOrderReturn);
router.post("/:id/complete", confirmOrder);
router.post("/:id/revision", requestRevision);
router.post("/:id/dispute", openDispute);
router.post("/:id/cancel", cancelOrder);
router.post("/:id/advice", adviseOrder);

export default router;
