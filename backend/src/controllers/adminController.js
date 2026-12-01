import mongoose from "mongoose";
import User from "../models/User.js";
import Item from "../models/Item.js";
import Match from "../models/Match.js";
import Notification from "../models/Notification.js";
import logger from "../utils/logger.js";
import { invalidateCache } from "../config/redis.js";

/**
 * @desc    Get system-wide summary statistics for the Admin Portal
 * @route   GET /api/admin/stats
 * @access  Private/Admin
 */
export const getAdminStats = async (req, res, next) => {
  try {
    const [
      totalUsers,
      adminCount,
      lostCount,
      foundCount,
      activeCount,
      resolvedCount,
      closedCount,
      flaggedCount,
      verifiedCount,
      pendingMatches,
      acceptedMatches,
      rejectedMatches,
    ] = await Promise.all([
      User.countDocuments(),
      User.countDocuments({ role: "admin" }),
      Item.countDocuments({ type: "lost" }),
      Item.countDocuments({ type: "found" }),
      Item.countDocuments({ status: "active" }),
      Item.countDocuments({ status: "resolved" }),
      Item.countDocuments({ status: "closed" }),
      Item.countDocuments({ "flags.0": { $exists: true } }),
      Item.countDocuments({ verifiedRecovered: true }),
      Match.countDocuments({ status: "pending" }),
      Match.countDocuments({ status: "accepted" }),
      Match.countDocuments({ status: "rejected" }),
    ]);

    res.status(200).json({
      success: true,
      stats: {
        users: {
          total: totalUsers,
          admins: adminCount,
          students: totalUsers - adminCount,
        },
        items: {
          total: lostCount + foundCount,
          lost: lostCount,
          found: foundCount,
          active: activeCount,
          resolved: resolvedCount,
          closed: closedCount,
          flagged: flaggedCount,
          verifiedRecovered: verifiedCount,
        },
        matches: {
          total: pendingMatches + acceptedMatches + rejectedMatches,
          pending: pendingMatches,
          accepted: acceptedMatches,
          rejected: rejectedMatches,
        },
      },
    });
  } catch (error) {
    next(error);
  }
};

/**
 * @desc    List all lost and found items across all users
 * @route   GET /api/admin/items
 * @access  Private/Admin
 */
export const getAllItemsAdmin = async (req, res, next) => {
  try {
    const { type, status, category, location, startDate, endDate, flagged, search } = req.query;
    const page = Math.max(1, parseInt(req.query.page, 10) || 1);
    const limit = Math.min(100, Math.max(1, parseInt(req.query.limit, 10) || 30));
    const skip = (page - 1) * limit;

    const filter = {};
    if (type && ["lost", "found"].includes(type)) filter.type = type;
    if (status && ["active", "resolved", "closed"].includes(status)) filter.status = status;
    if (category) filter.category = category;
    if (flagged === "true") filter["flags.0"] = { $exists: true };
    if (location && location.trim()) {
      const escapedLoc = location.trim().replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      filter.location = { $regex: escapedLoc, $options: "i" };
    }
    if (startDate || endDate) {
      const dateQuery = {};
      if (startDate && !Number.isNaN(Date.parse(startDate))) {
        dateQuery.$gte = new Date(startDate);
      }
      if (endDate && !Number.isNaN(Date.parse(endDate))) {
        const end = new Date(endDate);
        end.setUTCHours(23, 59, 59, 999);
        dateQuery.$lte = end;
      }
      if (Object.keys(dateQuery).length > 0) filter.date = dateQuery;
    }
    if (search) {
      const escapedSearch = search.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      filter.$or = [
        { title: { $regex: escapedSearch, $options: "i" } },
        { description: { $regex: escapedSearch, $options: "i" } },
        { location: { $regex: escapedSearch, $options: "i" } },
        { mobileNo: { $regex: escapedSearch, $options: "i" } },
      ];
    }

    const [items, total] = await Promise.all([
      Item.find(filter)
        .populate("reportedBy", "name email role")
        .populate("verifiedRecoveredBy", "name email")
        .populate("flags.reportedBy", "name email")
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(limit),
      Item.countDocuments(filter),
    ]);

    res.status(200).json({
      success: true,
      count: items.length,
      total,
      page,
      pages: Math.ceil(total / limit),
      items,
    });
  } catch (error) {
    next(error);
  }
};

/**
 * @desc    List all registered users with report counts
 * @route   GET /api/admin/users
 * @access  Private/Admin
 */
export const getAllUsersAdmin = async (req, res, next) => {
  try {
    const [users, counts] = await Promise.all([
      User.find().select("-password").sort({ createdAt: -1 }).lean(),
      Item.aggregate([
        { $group: { _id: "$reportedBy", reportCount: { $sum: 1 } } },
      ]),
    ]);

    const countMap = new Map(
      counts.map((c) => [String(c._id), c.reportCount])
    );

    const enriched = users.map((u) => ({
      ...u,
      reportCount: countMap.get(String(u._id)) || 0,
    }));

    res.status(200).json({
      success: true,
      count: enriched.length,
      users: enriched,
    });
  } catch (error) {
    next(error);
  }
};

/**
 * @desc    Create a new user from the Admin Portal
 * @route   POST /api/admin/users
 * @access  Private/Admin
 */
export const createUserAdmin = async (req, res, next) => {
  try {
    const name = req.body.name?.trim();
    const email = req.body.email?.trim().toLowerCase();
    const password = req.body.password;
    const role = req.body.role || "student";
    const isVerified = req.body.isVerified !== undefined ? Boolean(req.body.isVerified) : true;

    if (!name || name.length < 2) {
      return res.status(400).json({
        success: false,
        message: "Name must be at least 2 characters.",
      });
    }

    if (!email || !/^\S+@\S+\.\S+$/.test(email)) {
      return res.status(400).json({
        success: false,
        message: "Please provide a valid email address.",
      });
    }

    if (!password || String(password).length < 6) {
      return res.status(400).json({
        success: false,
        message: "Password must be at least 6 characters.",
      });
    }

    if (!["student", "admin"].includes(role)) {
      return res.status(400).json({
        success: false,
        message: "Role must be 'student' or 'admin'.",
      });
    }

    const existing = await User.exists({ email });
    if (existing) {
      return res.status(400).json({
        success: false,
        message: "A user with this email already exists.",
      });
    }

    const created = await User.create({
      name,
      email,
      password,
      role,
      isVerified,
    });

    const safeUser = {
      _id: created._id,
      name: created.name,
      email: created.email,
      role: created.role,
      isVerified: created.isVerified,
      createdAt: created.createdAt,
      updatedAt: created.updatedAt,
      reportCount: 0,
    };

    logger.info("Admin created user", {
      event: "admin_user_created",
      adminId: req.user._id,
      createdUserId: created._id,
      role,
    });

    res.status(201).json({ success: true, user: safeUser });
  } catch (error) {
    next(error);
  }
};

/**
 * @desc    Update a user's details (name, email, role, verification, optional password)
 * @route   PUT /api/admin/users/:id
 * @access  Private/Admin
 */
export const updateUserAdmin = async (req, res, next) => {
  try {
    if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
      return res.status(404).json({ success: false, message: "User not found." });
    }

    const targetUser = await User.findById(req.params.id);
    if (!targetUser) {
      return res.status(404).json({ success: false, message: "User not found." });
    }

    const { name, email, role, isVerified, password } = req.body;

    if (name !== undefined) {
      const trimmed = String(name).trim();
      if (trimmed.length < 2) {
        return res.status(400).json({
          success: false,
          message: "Name must be at least 2 characters.",
        });
      }
      targetUser.name = trimmed;
    }

    if (email !== undefined) {
      const normalized = String(email).trim().toLowerCase();
      if (!/^\S+@\S+\.\S+$/.test(normalized)) {
        return res.status(400).json({
          success: false,
          message: "Please provide a valid email address.",
        });
      }
      if (normalized !== targetUser.email) {
        const duplicate = await User.exists({ email: normalized, _id: { $ne: targetUser._id } });
        if (duplicate) {
          return res.status(400).json({
            success: false,
            message: "Another account already uses this email.",
          });
        }
        targetUser.email = normalized;
      }
    }

    if (role !== undefined) {
      if (!["student", "admin"].includes(role)) {
        return res.status(400).json({
          success: false,
          message: "Role must be 'student' or 'admin'.",
        });
      }
      if (targetUser._id.toString() === req.user._id.toString() && role !== "admin") {
        return res.status(400).json({
          success: false,
          message: "You cannot demote your own admin account.",
        });
      }
      targetUser.role = role;
    }

    if (isVerified !== undefined) {
      targetUser.isVerified = Boolean(isVerified);
    }

    if (password !== undefined && String(password).trim() !== "") {
      if (String(password).length < 6) {
        return res.status(400).json({
          success: false,
          message: "Password must be at least 6 characters.",
        });
      }
      targetUser.password = String(password);
    }

    await targetUser.save();

    const reportCount = await Item.countDocuments({ reportedBy: targetUser._id });
    const safeUser = {
      _id: targetUser._id,
      name: targetUser.name,
      email: targetUser.email,
      role: targetUser.role,
      isVerified: targetUser.isVerified,
      createdAt: targetUser.createdAt,
      updatedAt: targetUser.updatedAt,
      reportCount,
    };

    logger.info("Admin updated user", {
      event: "admin_user_updated",
      adminId: req.user._id,
      targetUserId: targetUser._id,
    });

    res.status(200).json({ success: true, user: safeUser });
  } catch (error) {
    next(error);
  }
};

/**
 * @desc    Clear community flags on an item after admin review
 * @route   PATCH /api/admin/items/:id/dismiss-flags
 * @access  Private/Admin
 */
export const dismissItemFlagsAdmin = async (req, res, next) => {
  try {
    if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
      return res.status(404).json({ success: false, message: "Item not found." });
    }

    const item = await Item.findById(req.params.id);
    if (!item) {
      return res.status(404).json({ success: false, message: "Item not found." });
    }

    item.flags = [];
    await item.save();
    await Promise.all([
      invalidateCache(`items:user:${item.reportedBy.toString()}:*`),
      invalidateCache("items:admin:*"),
    ]);

    logger.info("Admin dismissed item flags", {
      event: "admin_item_flags_dismissed",
      adminId: req.user._id,
      itemId: item._id,
    });

    res.status(200).json({ success: true, item });
  } catch (error) {
    next(error);
  }
};

/**
 * @desc    Update a user's role (student <-> admin)
 * @route   PATCH /api/admin/users/:id/role
 * @access  Private/Admin
 */
export const updateUserRoleAdmin = async (req, res, next) => {
  try {
    if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
      return res.status(404).json({ success: false, message: "User not found." });
    }

    const { role } = req.body;
    if (!["student", "admin"].includes(role)) {
      return res.status(400).json({
        success: false,
        message: "Role must be 'student' or 'admin'.",
      });
    }

    const targetUser = await User.findById(req.params.id).select("-password");
    if (!targetUser) {
      return res.status(404).json({ success: false, message: "User not found." });
    }

    if (targetUser._id.toString() === req.user._id.toString() && role !== "admin") {
      return res.status(400).json({
        success: false,
        message: "You cannot demote your own admin account.",
      });
    }

    targetUser.role = role;
    await targetUser.save();

    logger.info("Admin updated user role", {
      event: "admin_user_role_updated",
      adminId: req.user._id,
      targetUserId: targetUser._id,
      role,
    });

    res.status(200).json({ success: true, user: targetUser });
  } catch (error) {
    next(error);
  }
};

/**
 * @desc    Delete a user and their associated items and matches
 * @route   DELETE /api/admin/users/:id
 * @access  Private/Admin
 */
export const deleteUserAdmin = async (req, res, next) => {
  try {
    if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
      return res.status(404).json({ success: false, message: "User not found." });
    }

    if (req.params.id === req.user._id.toString()) {
      return res.status(400).json({
        success: false,
        message: "You cannot delete your own account.",
      });
    }

    const targetUser = await User.findById(req.params.id);
    if (!targetUser) {
      return res.status(404).json({ success: false, message: "User not found." });
    }

    const userItems = await Item.find({ reportedBy: targetUser._id }).select("_id");
    const itemIds = userItems.map((i) => i._id);

    if (itemIds.length > 0) {
      await Match.deleteMany({
        $or: [{ lostItem: { $in: itemIds } }, { foundItem: { $in: itemIds } }],
      });
      await Item.deleteMany({ _id: { $in: itemIds } });
    }

    await Notification.deleteMany({ user: targetUser._id });
    await targetUser.deleteOne();
    await invalidateCache(`items:user:${req.params.id}:*`);

    logger.info("Admin deleted user", {
      event: "admin_user_deleted",
      adminId: req.user._id,
      deletedUserId: req.params.id,
      deletedItemsCount: itemIds.length,
    });

    res.status(200).json({
      success: true,
      message: "User and their reports deleted.",
    });
  } catch (error) {
    next(error);
  }
};

/**
 * @desc    List all AI matches across all users
 * @route   GET /api/admin/matches
 * @access  Private/Admin
 */
export const getAllMatchesAdmin = async (req, res, next) => {
  try {
    const rawMatches = await Match.find()
      .populate({
        path: "lostItem",
        select: "title imageUrl imageUrls location mobileNo reportedBy",
        populate: { path: "reportedBy", select: "name email" },
      })
      .populate({
        path: "foundItem",
        select: "title imageUrl imageUrls location mobileNo reportedBy",
        populate: { path: "reportedBy", select: "name email" },
      })
      .sort({ createdAt: -1 });

    const matches = rawMatches.filter((m) => m.lostItem && m.foundItem);

    res.status(200).json({
      success: true,
      count: matches.length,
      matches,
    });
  } catch (error) {
    next(error);
  }
};
