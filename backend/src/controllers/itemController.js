import mongoose from "mongoose";
import Item from "../models/Item.js";
import Match from "../models/Match.js";
import User from "../models/User.js";
import logger from "../utils/logger.js";
import { getCache, setCache, invalidateCache } from "../config/redis.js";
import { runMatchSearch } from "../services/matchService.js";
import { createAndEmitNotification } from "../utils/notificationService.js";

// Allowed sort fields — whitelist prevents arbitrary field injection
const ALLOWED_SORT_FIELDS = new Set([
  "createdAt",
  "title",
  "date",
  "category",
  "status",
]);

const invalidateItemCaches = async (ownerId) => {
  await Promise.all([
    invalidateCache(`items:user:${ownerId.toString()}:*`),
    invalidateCache("items:admin:*"),
  ]);
};

const extractUploadedUrls = (req) => {
  const urls = [];
  if (Array.isArray(req.files?.images)) {
    urls.push(...req.files.images.map((f) => `/uploads/${f.filename}`));
  }
  if (Array.isArray(req.files?.image)) {
    urls.push(...req.files.image.map((f) => `/uploads/${f.filename}`));
  }
  if (req.file) {
    const legacyUrl = `/uploads/${req.file.filename}`;
    if (!urls.includes(legacyUrl)) urls.push(legacyUrl);
  }
  return urls.slice(0, 4);
};

/**
 * @desc    Get items (all campus items for admins; own items for students)
 * @route   GET /api/items
 * @access  Private (requires protect middleware)
 *
 * Query params:
 *   type      — "lost" | "found"
 *   category  — e.g. "Electronics"
 *   status    — "active" | "resolved" | "closed"
 *   search    — text search on title, description, location
 *   page      — page number (default: 1)
 *   limit     — items per page (default: 12, max: 50)
 *   sort      — field name, prefix with "-" for descending (default: -createdAt)
 */
const getItems = async (req, res, next) => {
  try {
    const { type, category, status, location, startDate, endDate, search, sort } = req.query;

    // ── Pagination ────────────────────────────────────────────────────────────
    const page = Math.max(1, parseInt(req.query.page, 10) || 1);
    const limit = Math.min(50, Math.max(1, parseInt(req.query.limit, 10) || 12));
    const skip = (page - 1) * limit;

    // ── Sorting ───────────────────────────────────────────────────────────────
    // Default: newest first (-createdAt)
    let sortObj = { createdAt: -1 };
    if (sort) {
      const isDesc = sort.startsWith("-");
      const field = isDesc ? sort.slice(1) : sort;
      if (ALLOWED_SORT_FIELDS.has(field)) {
        sortObj = { [field]: isDesc ? -1 : 1 };
      }
      // Silently ignore invalid sort fields — don't expose internal field names
    }

    // ── Filters (admins see all campus items; students see only their own) ────
    const isAdmin = req.user.role === "admin";
    const filter = isAdmin ? {} : { reportedBy: req.user._id };
    if (type && ["lost", "found"].includes(type)) filter.type = type;
    if (category) filter.category = category;
    if (status && ["active", "resolved", "closed"].includes(status))
      filter.status = status;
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
        { brand: { $regex: escapedSearch, $options: "i" } },
        { color: { $regex: escapedSearch, $options: "i" } },
      ];
    }

    // ── Redis Cache Check (scoped per role/userId) ────────────────────────────
    const userId = req.user._id.toString();
    const cachePrefix = isAdmin ? "items:admin" : `items:user:${userId}`;
    const cacheKey = `${cachePrefix}:${JSON.stringify({ type, category, status, location, startDate, endDate, search, sortObj, skip, limit })}`;
    const cachedData = await getCache(cacheKey);
    if (cachedData) {
      logger.debug("Items fetched from cache", { event: "items_listed_cache", userId, page, limit });
      return res.status(200).json(cachedData);
    }

    // ── Query ─────────────────────────────────────────────────────────────────
    const [items, total] = await Promise.all([
      Item.find(filter)
        .populate("reportedBy", "name email")
        .sort(sortObj)
        .skip(skip)
        .limit(limit),
      Item.countDocuments(filter),
    ]);

    logger.debug("Items fetched from DB", {
      event: "items_listed_db",
      userId,
      page,
      limit,
      total,
    });

    const responseData = {
      success: true,
      count: items.length,
      total,
      page,
      pages: Math.ceil(total / limit),
      items,
    };

    // Store in cache (5 minutes TTL)
    await setCache(cacheKey, responseData, 300);

    res.status(200).json(responseData);
  } catch (error) {
    next(error);
  }
};

/**
 * @desc    Get items reported by the currently authenticated user
 * @route   GET /api/items/my
 * @access  Private (requires protect middleware)
 *
 * Query params: same as GET /api/items (type, page, limit, sort, status)
 * This endpoint is registered BEFORE /:id in itemRoutes.js to avoid
 * "my" being treated as a MongoDB ObjectId.
 */
const getMyItems = async (req, res, next) => {
  try {
    const { type, status, sort } = req.query;

    const page = Math.max(1, parseInt(req.query.page, 10) || 1);
    const limit = Math.min(50, Math.max(1, parseInt(req.query.limit, 10) || 20));
    const skip = (page - 1) * limit;

    let sortObj = { createdAt: -1 };
    if (sort) {
      const isDesc = sort.startsWith("-");
      const field = isDesc ? sort.slice(1) : sort;
      if (ALLOWED_SORT_FIELDS.has(field)) {
        sortObj = { [field]: isDesc ? -1 : 1 };
      }
    }

    const filter = { reportedBy: req.user._id };
    if (type && ["lost", "found"].includes(type)) filter.type = type;
    if (status && ["active", "resolved", "closed"].includes(status))
      filter.status = status;

    const [items, total] = await Promise.all([
      Item.find(filter)
        .populate("reportedBy", "name email")
        .sort(sortObj)
        .skip(skip)
        .limit(limit),
      Item.countDocuments(filter),
    ]);

    logger.debug("User's own items fetched", {
      event: "my_items_listed",
      userId: req.user._id,
      total,
    });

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

const getItemAccess = async (item, reqUser) => {
  const isOwner =
    (item.reportedBy?._id?.toString() || item.reportedBy?.toString()) ===
    reqUser._id.toString();
  const isAdmin = reqUser.role === "admin";

  let isMatchedOwner = false;
  let userLostIds = [];
  if (!isOwner && !isAdmin && item.type === "found") {
    const userLostItems = await Item.find({
      reportedBy: reqUser._id,
      type: "lost",
    }).select("_id");
    userLostIds = userLostItems.map((i) => i._id);
    if (userLostIds.length > 0) {
      const matchDoc = await Match.exists({
        foundItem: item._id,
        lostItem: { $in: userLostIds },
        status: { $ne: "rejected" },
      });
      isMatchedOwner = Boolean(matchDoc);
    }
  }

  return { isOwner, isAdmin, isMatchedOwner, userLostIds };
};

/**
 * @desc    Get single item by id (owner or AI-matched lost-item owner)
 * @route   GET /api/items/:id
 * @access  Private (requires protect middleware)
 */
const getItemById = async (req, res, next) => {
  try {
    // Validate that the id is a valid MongoDB ObjectId before querying
    if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
      return res
        .status(404)
        .json({ success: false, message: "Item not found." });
    }

    const item = await Item.findById(req.params.id)
      .populate("reportedBy", "name email")
      .populate("verifiedRecoveredBy", "name email")
      .populate("flags.reportedBy", "name email");

    if (!item) {
      return res
        .status(404)
        .json({ success: false, message: "Item not found." });
    }

    const { isOwner, isMatchedOwner, isAdmin } = await getItemAccess(item, req.user);

    if (!isOwner && !isMatchedOwner && !isAdmin) {
      logger.warn("Unauthorized item view attempt", {
        event: "item_view_forbidden",
        itemId: item._id,
        requesterId: req.user._id,
        ownerId: item.reportedBy?._id,
      });
      return res.status(403).json({
        success: false,
        message: "You are not authorized to view this item.",
      });
    }

    res.status(200).json({ success: true, item });
  } catch (error) {
    next(error);
  }
};

/**
 * @desc    Report a lost item
 * @route   POST /api/items/lost
 * @access  Private
 */
const reportLostItem = async (req, res, next) => {
  try {
    const {
      title,
      description,
      category,
      brand,
      color,
      location,
      date,
      mobileNo,
      additionalDetails,
    } = req.body;

    const uploadedUrls = extractUploadedUrls(req);

    const item = await Item.create({
      type: "lost",
      title,
      description,
      category,
      brand,
      color,
      location,
      date,
      mobileNo,
      additionalDetails,
      reportedBy: req.user._id,
      imageUrl: uploadedUrls[0] || null,
      imageUrls: uploadedUrls,
    });

    const populated = await item.populate("reportedBy", "name email");

    logger.info("Lost item reported", {
      event: "item_created",
      itemId: item._id,
      type: "lost",
      userId: req.user._id,
      imageCount: uploadedUrls.length,
    });

    // Invalidate item feed cache for this user and admins
    await invalidateItemCaches(req.user._id);

    // Bidirectional AI match search: scan existing active found items
    setImmediate(() => runMatchSearch(item));

    res.status(201).json({ success: true, item: populated });
  } catch (error) {
    next(error);
  }
};

/**
 * @desc    Report a found item
 * @route   POST /api/items/found
 * @access  Private
 */
const reportFoundItem = async (req, res, next) => {
  try {
    const {
      title,
      description,
      category,
      brand,
      color,
      location,
      date,
      mobileNo,
      additionalDetails,
    } = req.body;

    const uploadedUrls = extractUploadedUrls(req);

    const item = await Item.create({
      type: "found",
      title,
      description,
      category,
      brand,
      color,
      location,
      date,
      mobileNo,
      additionalDetails,
      reportedBy: req.user._id,
      imageUrl: uploadedUrls[0] || null,
      imageUrls: uploadedUrls,
    });

    const populated = await item.populate("reportedBy", "name email");

    logger.info("Found item reported", {
      event: "item_created",
      itemId: item._id,
      type: "found",
      userId: req.user._id,
      imageCount: uploadedUrls.length,
    });

    // Invalidate item feed cache for this user and admins
    await invalidateItemCaches(req.user._id);

    // Trigger async AI match search (fire-and-forget — does not block response)
    // Only runs if the found item has an image; errors are swallowed inside runMatchSearch
    setImmediate(() => runMatchSearch(item));

    res.status(201).json({ success: true, item: populated });
  } catch (error) {
    next(error);
  }
};

/**
 * @desc    Update an item (owner or admin only)
 * @route   PUT /api/items/:id
 * @access  Private
 */
const updateItem = async (req, res, next) => {
  try {
    if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
      return res
        .status(404)
        .json({ success: false, message: "Item not found." });
    }

    const item = await Item.findById(req.params.id);

    if (!item) {
      return res
        .status(404)
        .json({ success: false, message: "Item not found." });
    }

    // Only the reporter or an admin can update
    const isAdmin = req.user.role === "admin";
    if (item.reportedBy.toString() !== req.user._id.toString() && !isAdmin) {
      logger.warn("Unauthorized item update attempt", {
        event: "item_update_forbidden",
        itemId: item._id,
        requesterId: req.user._id,
        ownerId: item.reportedBy,
      });
      return res.status(403).json({
        success: false,
        message: "You are not authorized to update this item.",
      });
    }

    const allowedFields = [
      "title",
      "description",
      "category",
      "brand",
      "color",
      "location",
      "date",
      "mobileNo",
      "additionalDetails",
      "status",
    ];

    allowedFields.forEach((field) => {
      if (req.body[field] !== undefined) {
        item[field] = req.body[field];
      }
    });

    const uploadedUrls = extractUploadedUrls(req);
    let keptExistingUrls = null;

    if (req.body.existingImageUrls !== undefined) {
      let parsed = req.body.existingImageUrls;
      if (typeof parsed === "string") {
        try {
          parsed = JSON.parse(parsed);
        } catch {
          parsed = parsed ? [parsed] : [];
        }
      }
      if (!Array.isArray(parsed)) parsed = [];
      const currentUrls = new Set(
        Array.isArray(item.imageUrls) && item.imageUrls.length > 0
          ? item.imageUrls
          : item.imageUrl
          ? [item.imageUrl]
          : []
      );
      keptExistingUrls = parsed.filter((u) => typeof u === "string" && currentUrls.has(u));
    }

    if (keptExistingUrls !== null) {
      const merged = [...keptExistingUrls, ...uploadedUrls].slice(0, 4);
      item.imageUrls = merged;
      item.imageUrl = merged[0] || null;
    } else if (uploadedUrls.length > 0) {
      item.imageUrls = uploadedUrls;
      item.imageUrl = uploadedUrls[0];
    }

    await item.save();
    await item.populate("reportedBy", "name email");

    logger.info("Item updated", {
      event: "item_updated",
      itemId: item._id,
      userId: req.user._id,
    });

    // Invalidate item feed cache for the item's owner and admins
    await invalidateItemCaches(item.reportedBy._id);

    if (uploadedUrls.length > 0 && item.status === "active") {
      setImmediate(() => runMatchSearch(item));
    }

    res.status(200).json({ success: true, item });
  } catch (error) {
    next(error);
  }
};

/**
 * @desc    Delete an item (owner or admin only)
 * @route   DELETE /api/items/:id
 * @access  Private
 */
const deleteItem = async (req, res, next) => {
  try {
    if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
      return res
        .status(404)
        .json({ success: false, message: "Item not found." });
    }

    const item = await Item.findById(req.params.id);

    if (!item) {
      return res
        .status(404)
        .json({ success: false, message: "Item not found." });
    }

    const isAdmin = req.user.role === "admin";
    if (item.reportedBy.toString() !== req.user._id.toString() && !isAdmin) {
      logger.warn("Unauthorized item delete attempt", {
        event: "item_delete_forbidden",
        itemId: item._id,
        requesterId: req.user._id,
        ownerId: item.reportedBy,
      });
      return res.status(403).json({
        success: false,
        message: "You are not authorized to delete this item.",
      });
    }

    const ownerId = item.reportedBy.toString();
    await item.deleteOne();
    await Match.deleteMany({
      $or: [{ lostItem: item._id }, { foundItem: item._id }],
    });

    logger.info("Item deleted", {
      event: "item_deleted",
      itemId: item._id,
      userId: req.user._id,
    });

    // Invalidate item feed cache for the item's owner and admins
    await invalidateItemCaches(ownerId);

    res.status(200).json({ success: true, message: "Item deleted." });
  } catch (error) {
    next(error);
  }
};

/**
 * @desc    Verify an item as recovered (owner, AI-matched lost-item owner, or admin)
 * @route   PATCH /api/items/:id/verify-recovery
 * @access  Private
 */
const verifyItemRecovery = async (req, res, next) => {
  try {
    if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
      return res.status(404).json({ success: false, message: "Item not found." });
    }

    const item = await Item.findById(req.params.id);
    if (!item) {
      return res.status(404).json({ success: false, message: "Item not found." });
    }

    const { isOwner, isMatchedOwner, isAdmin, userLostIds } = await getItemAccess(item, req.user);
    if (!isOwner && !isMatchedOwner && !isAdmin) {
      return res.status(403).json({
        success: false,
        message: "You are not authorized to verify recovery for this item.",
      });
    }

    item.verifiedRecovered = true;
    item.verifiedRecoveredAt = new Date();
    item.verifiedRecoveredBy = req.user._id;
    item.status = "resolved";
    await item.save();

    if (isMatchedOwner && userLostIds.length > 0) {
      await Match.updateMany(
        { foundItem: item._id, lostItem: { $in: userLostIds }, status: "pending" },
        { $set: { status: "accepted" } }
      );
      await invalidateItemCaches(req.user._id);
    }

    await invalidateItemCaches(item.reportedBy);
    await item.populate([
      { path: "reportedBy", select: "name email" },
      { path: "verifiedRecoveredBy", select: "name email" },
      { path: "flags.reportedBy", select: "name email" },
    ]);

    logger.info("Item recovery verified", {
      event: "item_recovery_verified",
      itemId: item._id,
      verifiedBy: req.user._id,
    });

    const itemOwnerId = item.reportedBy?._id?.toString() || item.reportedBy?.toString();
    if (itemOwnerId && itemOwnerId !== req.user._id.toString()) {
      await createAndEmitNotification({
        userId: itemOwnerId,
        type: "recovery_verified",
        title: "Recovery Verified",
        message: `"${item.title}" has been verified as recovered.`,
        link: `/dashboard/items/${item._id}`,
        itemId: item._id,
        foundItemId: item.type === "found" ? item._id : null,
        dedupeKey: `recovery:${item._id}`,
      });
    }

    if (item.type === "found") {
      const relatedMatches = await Match.find({
        foundItem: item._id,
        status: { $ne: "rejected" },
      }).populate("lostItem", "reportedBy title");

      for (const m of relatedMatches) {
        const lostOwnerId = m.lostItem?.reportedBy?.toString();
        if (lostOwnerId && lostOwnerId !== req.user._id.toString() && lostOwnerId !== itemOwnerId) {
          await createAndEmitNotification({
            userId: lostOwnerId,
            type: "recovery_verified",
            title: "Recovery Verified",
            message: `Matched item "${item.title}" has been verified as recovered.`,
            link: `/dashboard/items/${item._id}`,
            itemId: item._id,
            foundItemId: item._id,
            matchId: m._id,
            dedupeKey: `recovery:${item._id}`,
          });
        }
      }
    }

    res.status(200).json({
      success: true,
      message: "Item marked as recovered and verified.",
      item,
    });
  } catch (error) {
    next(error);
  }
};

/**
 * @desc    Report a fake, duplicate, or spam listing for admin review
 * @route   POST /api/items/:id/flag
 * @access  Private
 */
const flagItemListing = async (req, res, next) => {
  try {
    if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
      return res.status(404).json({ success: false, message: "Item not found." });
    }

    const { reason, details } = req.body;
    if (!["fake", "duplicate", "spam", "other"].includes(reason)) {
      return res.status(400).json({
        success: false,
        message: "Report reason must be 'fake', 'duplicate', 'spam', or 'other'.",
      });
    }

    const item = await Item.findById(req.params.id);
    if (!item) {
      return res.status(404).json({ success: false, message: "Item not found." });
    }

    const { isOwner, isMatchedOwner, isAdmin } = await getItemAccess(item, req.user);
    if (!isOwner && !isMatchedOwner && !isAdmin) {
      return res.status(403).json({
        success: false,
        message: "You are not authorized to report this listing.",
      });
    }

    if (isOwner) {
      return res.status(400).json({
        success: false,
        message: "You cannot flag your own listing.",
      });
    }

    const alreadyFlagged = item.flags.some(
      (f) => f.reportedBy.toString() === req.user._id.toString()
    );
    if (alreadyFlagged) {
      return res.status(400).json({
        success: false,
        message: "You have already reported this listing.",
      });
    }

    item.flags.push({
      reportedBy: req.user._id,
      reason,
      details: details ? String(details).trim().slice(0, 300) : "",
    });
    await item.save();
    await invalidateItemCaches(item.reportedBy);

    await item.populate([
      { path: "reportedBy", select: "name email" },
      { path: "verifiedRecoveredBy", select: "name email" },
      { path: "flags.reportedBy", select: "name email" },
    ]);

    logger.info("Item listing flagged", {
      event: "item_flagged",
      itemId: item._id,
      reportedBy: req.user._id,
      reason,
    });

    const admins = await User.find({ role: "admin" }).select("_id").lean();
    for (const admin of admins) {
      if (admin._id.toString() !== req.user._id.toString()) {
        await createAndEmitNotification({
          userId: admin._id,
          type: "item_flagged",
          title: "Listing Flagged for Review",
          message: `"${item.title}" was flagged as ${reason}.`,
          link: `/dashboard/items/${item._id}`,
          itemId: item._id,
          dedupeKey: `flag:${item._id}:${req.user._id}`,
        });
      }
    }

    res.status(201).json({
      success: true,
      message: "Listing reported for admin review.",
      item,
    });
  } catch (error) {
    next(error);
  }
};

export {
  getItems,
  getMyItems,
  getItemById,
  reportLostItem,
  reportFoundItem,
  updateItem,
  deleteItem,
  verifyItemRecovery,
  flagItemListing,
};
