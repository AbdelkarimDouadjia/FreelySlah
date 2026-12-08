import express from "express";
import { createProduct, deleteProduct, getProduct, getProducts, updateProduct, getStore } from "../controllers/product.controller.js";
import { verifyToken, optionalAuth, requireSeller, requireVerified } from "../middleware/jwt.js";

const router = express.Router();

router.get("/", optionalAuth, getProducts);
router.get("/store/:userId", getStore);
router.get("/single/:id", optionalAuth, getProduct);
router.post("/", verifyToken, requireVerified, requireSeller, createProduct);
router.put("/:id", verifyToken, updateProduct);
router.delete("/:id", verifyToken, deleteProduct);

export default router;
