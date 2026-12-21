import express from "express";
import { verifyToken } from "../middleware/jwt.js";
import { uploadMiddleware } from "../middleware/upload.js";
import { uploadFiles } from "../controllers/upload.controller.js";

const router = express.Router();
router.post(
  "/",
  verifyToken,
  uploadMiddleware.fields([
    { name: "file", maxCount: 1 },
    { name: "files", maxCount: 10 },
  ]),
  uploadFiles
);

export default router;
