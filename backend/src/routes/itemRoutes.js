import express from "express";
import {
  getItems,
  getMyItems,
  getItemById,
  reportLostItem,
  reportFoundItem,
  updateItem,
  deleteItem,
  verifyItemRecovery,
  flagItemListing,
} from "../controllers/itemController.js";
import { getMatches, acceptMatch, rejectMatch } from "../controllers/matchController.js";
import { protect } from "../middleware/authMiddleware.js";
import { uploadItemImages, handleUploadError } from "../middleware/uploadMiddleware.js";

const router = express.Router();

// ── Protected routes (require valid JWT) ──────────────────────────────────────
// GET /api/items — list current user's own items with filters, pagination, sorting
router.get("/", protect, getItems);

// IMPORTANT: /my and /matches must be registered BEFORE /:id to prevent Express
// from treating literal strings as MongoDB ObjectId parameters.
router.get("/my", protect, getMyItems);

// GET /api/items/matches — list AI matches for current user's lost items
router.get("/matches", protect, getMatches);

// POST /api/items/lost  — report a lost item (supports up to 4 angle photos)
router.post("/lost", protect, uploadItemImages, handleUploadError, reportLostItem);

// POST /api/items/found — report a found item (supports up to 4 angle photos)
router.post("/found", protect, uploadItemImages, handleUploadError, reportFoundItem);

// ── Parameterised routes ──────────────────────────────────────────────────────
// GET /api/items/:id    — single item (owner or AI-matched lost-item owner)
router.get("/:id", protect, getItemById);

// PATCH /api/items/:id/verify-recovery — confirm item recovery (owner, matched owner, or admin)
router.patch("/:id/verify-recovery", protect, verifyItemRecovery);

// POST /api/items/:id/flag — report fake/duplicate/spam listing
router.post("/:id/flag", protect, flagItemListing);

// PUT /api/items/:id    — update (owner only)
router.put("/:id", protect, uploadItemImages, handleUploadError, updateItem);

// DELETE /api/items/:id — delete (owner only)
router.delete("/:id", protect, deleteItem);

// PATCH /api/items/matches/:id/accept — owner accepts the match
router.patch("/matches/:id/accept", protect, acceptMatch);

// PATCH /api/items/matches/:id/reject — owner rejects the match
router.patch("/matches/:id/reject", protect, rejectMatch);

export default router;
