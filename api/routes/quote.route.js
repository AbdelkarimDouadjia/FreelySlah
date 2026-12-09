import express from "express";
import { verifyToken, requireVerified } from "../middleware/jwt.js";
import { acceptQuote, createQuote, declineQuote, getQuote, listQuotes, reviseQuote, withdrawQuote } from "../controllers/quote.controller.js";

const router = express.Router();

router.use(verifyToken);
router.get("/", listQuotes);
router.get("/:id", getQuote);
router.post("/", requireVerified, createQuote);
router.post("/:id/revise", reviseQuote);
router.post("/:id/withdraw", withdrawQuote);
router.post("/:id/decline", declineQuote);
router.post("/:id/accept", requireVerified, acceptQuote);

export default router;
