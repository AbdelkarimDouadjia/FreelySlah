import express from "express";
import { verifyToken, requireVerified } from "../middleware/jwt.js";
import {
  acceptCounter,
  acceptQuote,
  counterQuote,
  createQuote,
  declineQuote,
  getQuote,
  listQuotes,
  refuseCounter,
  reviseQuote,
  withdrawQuote,
} from "../controllers/quote.controller.js";

const router = express.Router();

router.use(verifyToken);
router.get("/", listQuotes);
router.get("/:id", getQuote);
router.post("/", requireVerified, createQuote);
router.post("/:id/revise", reviseQuote);
router.post("/:id/withdraw", withdrawQuote);
router.post("/:id/decline", declineQuote);
router.post("/:id/accept", requireVerified, acceptQuote);
router.post("/:id/counter", counterQuote);
router.post("/:id/counter/accept", acceptCounter);
router.post("/:id/counter/refuse", refuseCounter);

export default router;
