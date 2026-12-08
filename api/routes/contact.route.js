import express from "express";
import { verifyToken, optionalAuth, requireAdmin } from "../middleware/jwt.js";
import { auditAdmin } from "../middleware/audit.js";
import { strictLimiter } from "../middleware/security.js";
import { createContact, listContacts, updateContact, deleteContact } from "../controllers/contact.controller.js";

const router = express.Router();
router.post("/", strictLimiter, optionalAuth, createContact);
router.get("/", verifyToken, requireAdmin, auditAdmin, listContacts);
router.put("/:id", verifyToken, requireAdmin, auditAdmin, updateContact);
router.delete("/:id", verifyToken, requireAdmin, auditAdmin, deleteContact);

export default router;
