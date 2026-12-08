import express from "express";
import { verifyToken } from "../middleware/jwt.js";
import { getProviders, getPayment, mockPay, chargilyWebhook, stripeWebhook } from "../controllers/payment.controller.js";

const router = express.Router();
router.get("/providers", getProviders);
router.get("/:id", verifyToken, getPayment);
router.post("/:id/mock", verifyToken, mockPay);

// Mounted before express.json() with a raw body parser (see app.js)
export const webhookRouter = express.Router();
webhookRouter.post("/chargily", chargilyWebhook);
webhookRouter.post("/stripe", stripeWebhook);

export default router;
