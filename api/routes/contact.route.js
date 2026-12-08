import express from "express";
import { verifyToken, optionalAuth, requireAdmin } from "../middleware/jwt.js";
import { strictLimiter } from "../middleware/security.js";
import { createContact, listContacts, updateContact, deleteContact } from "../controllers/contact.controller.js";

const router = express.Router();
router.post("/", strictLimiter, optionalAuth, createContact);
router.get("/", verifyToken, requireAdmin, listContacts);
router.put("/:id", verifyToken, requireAdmin, updateContact);
router.delete("/:id", verifyToken, requireAdmin, deleteContact);

export default router;
