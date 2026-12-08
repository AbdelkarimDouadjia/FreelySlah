import express from "express";
import { register, login, google, logout, me, forgotPassword, resetPassword, changePassword } from "../controllers/auth.controller.js";
import { verifyToken } from "../middleware/jwt.js";
import { authLimiter, strictLimiter } from "../middleware/security.js";

const router = express.Router();

router.post("/register", authLimiter, register);
router.post("/login", authLimiter, login);
router.post("/google", authLimiter, google);
router.post("/logout", logout);
router.get("/me", verifyToken, me);
router.post("/forgot-password", strictLimiter, forgotPassword);
router.post("/reset-password", authLimiter, resetPassword);
router.put("/change-password", verifyToken, authLimiter, changePassword);

export default router;
