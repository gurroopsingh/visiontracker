import express from "express";
import {
  getAdminStats,
  getAllItemsAdmin,
  getAllUsersAdmin,
  createUserAdmin,
  updateUserAdmin,
  updateUserRoleAdmin,
  deleteUserAdmin,
  dismissItemFlagsAdmin,
  getAllMatchesAdmin,
} from "../controllers/adminController.js";
import { protect, adminOnly } from "../middleware/authMiddleware.js";

const router = express.Router();

// All admin portal endpoints require a valid JWT and role === "admin"
router.use(protect, adminOnly);

router.get("/stats", getAdminStats);
router.get("/items", getAllItemsAdmin);
router.patch("/items/:id/dismiss-flags", dismissItemFlagsAdmin);
router.get("/users", getAllUsersAdmin);
router.post("/users", createUserAdmin);
router.put("/users/:id", updateUserAdmin);
router.patch("/users/:id/role", updateUserRoleAdmin);
router.delete("/users/:id", deleteUserAdmin);
router.get("/matches", getAllMatchesAdmin);

export default router;
