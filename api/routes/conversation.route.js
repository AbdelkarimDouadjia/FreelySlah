import express from "express";
import {
  createConversation,
  getConversations,
  getSingleConversation,
  updateConversation,
  deleteConversation,
  getUnreadTotal,
} from "../controllers/conversation.controller.js";
import { verifyToken } from "../middleware/jwt.js";

const router = express.Router();

router.use(verifyToken);
router.get("/", getConversations);
router.get("/unread", getUnreadTotal);
router.post("/", createConversation);
router.get("/single/:id", getSingleConversation);
router.put("/:id", updateConversation);
router.delete("/:id", deleteConversation);

export default router;
