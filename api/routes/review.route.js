import express from "express";
import { verifyToken, requireVerified } from "../middleware/jwt.js";
import { createReview, getReviews, deleteReview, getSellerReviews, voteReview } from "../controllers/review.controller.js";

const router = express.Router();

router.post("/", verifyToken, requireVerified, createReview);
router.get("/seller/:userId", getSellerReviews);
router.post("/:id/helpful", verifyToken, voteReview);
router.get("/:gigId", getReviews);
router.delete("/:id", verifyToken, deleteReview);

export default router;
