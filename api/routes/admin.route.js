import express from "express";
import { verifyToken, requireAdmin } from "../middleware/jwt.js";
import * as admin from "../controllers/admin.controller.js";

const router = express.Router();
router.use(verifyToken, requireAdmin);

router.get("/stats", admin.getStats);
router.get("/users", admin.listUsers);
router.post("/users", admin.createUser);
router.put("/users/:id", admin.updateUser);
router.delete("/users/:id", admin.deleteUser);
router.get("/orders", admin.listOrders);
router.post("/orders/:id/resolve", admin.resolveOrder);
router.post("/orders/:id/refund", admin.settleOrderRefund);
router.get("/reconciliation", admin.getReconciliation);
router.get("/payments", admin.listPayments);
router.get("/withdrawals", admin.listWithdrawals);
router.put("/withdrawals/:id", admin.processWithdrawal);
router.get("/gigs", admin.listGigs);
router.put("/gigs/:id", admin.setGigActive);
router.get("/products", admin.listProducts);
router.put("/products/:id", admin.setProductActive);
router.get("/projects", admin.listProjects);
router.put("/projects/:id", admin.setProjectStatus);

export default router;
