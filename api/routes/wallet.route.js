import express from "express";
import { verifyToken } from "../middleware/jwt.js";
import { getWallet, getTransactions, setPayoutMethod, requestWithdrawal } from "../controllers/wallet.controller.js";

const router = express.Router();
router.use(verifyToken);
router.get("/", getWallet);
router.get("/transactions", getTransactions);
router.put("/payout-method", setPayoutMethod);
router.post("/withdrawals", requestWithdrawal);

export default router;
