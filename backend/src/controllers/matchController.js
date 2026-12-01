/**
 * matchController.js — Match accept/reject/list endpoints
 *
 * GET    /api/items/matches        — list matches for the logged-in user's lost items
 * PATCH  /api/items/matches/:id/accept — owner of the lost item accepts match
 * PATCH  /api/items/matches/:id/reject — owner of the lost item rejects match
 */

import mongoose from "mongoose";
import Match from "../models/Match.js";
import Item from "../models/Item.js";
import { createAndEmitNotification } from "../utils/notificationService.js";

// ── GET /api/items/matches ─────────────────────────────────────────────────────
export const getMatches = async (req, res, next) => {
  try {
    // Return all Match docs where the lost item belongs to current user
    const userItems = await Item.find({ reportedBy: req.user._id, type: "lost" }).select("_id");
    const userItemIds = userItems.map((i) => i._id);

    const rawMatches = await Match.find({ lostItem: { $in: userItemIds } })
      .populate("lostItem", "title imageUrl imageUrls location mobileNo")
      .populate("foundItem", "title category imageUrl imageUrls location mobileNo date status")
      .sort({ createdAt: -1 });

    // Exclude orphaned matches if either referenced item was deleted
    const matches = rawMatches.filter((m) => m.lostItem && m.foundItem);

    res.status(200).json({ success: true, count: matches.length, matches });
  } catch (err) {
    next(err);
  }
};

// Shared handler for accepting or rejecting an owned lost-item match
const updateMatchStatus = async (req, res, next, nextStatus) => {
  try {
    if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
      return res.status(404).json({ success: false, message: "Match not found." });
    }

    const match = await Match.findById(req.params.id)
      .populate("lostItem")
      .populate("foundItem");
    if (!match) return res.status(404).json({ success: false, message: "Match not found." });

    // Only the owner of the lost item or an admin can accept or reject
    const lostItem = match.lostItem;
    const foundItem = match.foundItem;
    const isOwner = lostItem && lostItem.reportedBy.toString() === req.user._id.toString();
    if (!isOwner && req.user.role !== "admin") {
      return res.status(403).json({
        success: false,
        message: `Not authorised to ${nextStatus === "accepted" ? "accept" : "reject"} this match.`,
      });
    }

    match.status = nextStatus;
    await match.save();

    const isAccepted = nextStatus === "accepted";
    const notifType = isAccepted ? "match_accepted" : "match_rejected";
    const notifTitle = isAccepted ? "Match Accepted" : "Match Rejected";

    const foundOwnerId = foundItem?.reportedBy?.toString();
    if (foundOwnerId && foundOwnerId !== req.user._id.toString()) {
      await createAndEmitNotification({
        userId: foundOwnerId,
        type: notifType,
        title: notifTitle,
        message: isAccepted
          ? `The owner of "${lostItem?.title || "lost item"}" accepted your found item match ("${foundItem.title}").`
          : `The owner of "${lostItem?.title || "lost item"}" rejected the match for "${foundItem.title}".`,
        link: `/dashboard/items/${foundItem._id}`,
        itemId: foundItem._id,
        foundItemId: foundItem._id,
        matchId: match._id,
        dedupeKey: `match_status:${match._id}:${nextStatus}`,
      });
    }

    const lostOwnerId = lostItem?.reportedBy?.toString();
    if (lostOwnerId && lostOwnerId !== req.user._id.toString() && foundItem?._id) {
      await createAndEmitNotification({
        userId: lostOwnerId,
        type: notifType,
        title: notifTitle,
        message: `An admin marked your match for "${lostItem.title}" as ${nextStatus}.`,
        link: `/dashboard/items/${foundItem._id}`,
        itemId: foundItem._id,
        foundItemId: foundItem._id,
        matchId: match._id,
        dedupeKey: `match_status_admin:${match._id}:${nextStatus}`,
      });
    }

    res.status(200).json({
      success: true,
      message: `Match ${nextStatus}.`,
      match,
    });
  } catch (err) {
    next(err);
  }
};

// ── PATCH /api/items/matches/:id/accept ───────────────────────────────────────
export const acceptMatch = (req, res, next) => updateMatchStatus(req, res, next, "accepted");

// ── PATCH /api/items/matches/:id/reject ───────────────────────────────────────
export const rejectMatch = (req, res, next) => updateMatchStatus(req, res, next, "rejected");
