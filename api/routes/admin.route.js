import express from "express";
import { verifyToken, requireAdmin } from "../middleware/jwt.js";
import * as admin from "../controllers/admin.controller.js";
import { auditAdmin } from "../middleware/audit.js";
import { listCredentials, reviewCredential } from "../controllers/credential.controller.js";

const router = express.Router();
router.use(verifyToken, requireAdmin);

router.get("/stats", admin.getStats);
router.get("/users", admin.listUsers);
router.post("/users", auditAdmin, admin.createUser);
router.put("/users/:id", auditAdmin, admin.updateUser);
router.delete("/users/:id", auditAdmin, admin.deleteUser);
router.get("/orders", admin.listOrders);
router.post("/orders/:id/resolve", auditAdmin, admin.resolveOrder);
router.post("/orders/:id/refund", auditAdmin, admin.settleOrderRefund);
router.get("/reconciliation", admin.getReconciliation);
router.get("/payments", admin.listPayments);
router.get("/withdrawals", admin.listWithdrawals);
router.put("/withdrawals/:id", auditAdmin, admin.processWithdrawal);
router.get("/gigs", admin.listGigs);
router.put("/gigs/:id", auditAdmin, admin.setGigActive);
router.get("/products", admin.listProducts);
router.put("/products/:id", auditAdmin, admin.setProductActive);
router.get("/projects", admin.listProjects);
router.put("/projects/:id", auditAdmin, admin.setProjectStatus);
router.get("/audit", admin.listAudit);
router.get("/quarantine", admin.listQuarantine);
router.delete("/quarantine/:id", auditAdmin, admin.eraseQuarantinedFile);
router.get("/errors", admin.listProblems);
router.put("/errors/:id", auditAdmin, admin.fixProblem);
router.get("/reports", admin.listReports);
router.put("/reports/:id", auditAdmin, admin.handleReport);
router.get("/credentials", listCredentials);
router.put("/credentials/:userId/:cid", auditAdmin, reviewCredential);

export default router;
