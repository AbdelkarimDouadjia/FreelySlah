import express from "express";
import {
  register,
  login,
  mfaLogin,
  google,
  logout,
  logoutAll,
  me,
  session,
  forgotPassword,
  resetPassword,
  changePassword,
  resendVerification,
  verifyEmail,
  changeEmail,
  mfaSetup,
  mfaEnable,
  mfaDisable,
} from "../controllers/auth.controller.js";
import { optionalAuth, verifyToken } from "../middleware/jwt.js";
import { authLimiter, strictLimiter } from "../middleware/security.js";

const router = express.Router();

router.post("/register", authLimiter, register);
router.post("/login", authLimiter, login);
router.post("/mfa/login", authLimiter, mfaLogin);
router.post("/google", authLimiter, google);
router.post("/logout", logout);
router.post("/logout-all", verifyToken, logoutAll);
router.get("/me", verifyToken, me);
router.get("/session", optionalAuth, session);
router.post("/forgot-password", strictLimiter, forgotPassword);
router.post("/reset-password", authLimiter, resetPassword);
router.put("/change-password", verifyToken, authLimiter, changePassword);
router.post("/verify-email", authLimiter, verifyEmail);
router.post("/resend-verification", verifyToken, strictLimiter, resendVerification);
router.post("/change-email", verifyToken, strictLimiter, changeEmail);
router.post("/mfa/setup", verifyToken, authLimiter, mfaSetup);
router.post("/mfa/enable", verifyToken, authLimiter, mfaEnable);
router.post("/mfa/disable", verifyToken, authLimiter, mfaDisable);

export default router;
