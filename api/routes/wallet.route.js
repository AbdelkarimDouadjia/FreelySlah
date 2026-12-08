import express from "express";
import { verifyToken, requireVerified } from "../middleware/jwt.js";
import { getWallet, getTransactions, setPayoutMethod, requestWithdrawal } from "../controllers/wallet.controller.js";

const router = express.Router();
router.use(verifyToken);
router.get("/", getWallet);
router.get("/transactions", getTransactions);
router.put("/payout-method", setPayoutMethod);
router.post("/withdrawals", requireVerified, requestWithdrawal);

export default router;
