import express from "express";
import { createGig, deleteGig, getGig, getGigs, updateGig } from "../controllers/gig.controller.js";
import { verifyToken, optionalAuth, requireSeller, requireVerified } from "../middleware/jwt.js";

const router = express.Router();

router.post("/", verifyToken, requireVerified, requireSeller, createGig);
router.delete("/:id", verifyToken, deleteGig);
router.get("/single/:id", optionalAuth, getGig);
router.get("/", optionalAuth, getGigs);
router.put("/:id", verifyToken, updateGig);

export default router;
