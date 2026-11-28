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

    const match = await Match.findById(req.params.id).populate("lostItem");
    if (!match) return res.status(404).json({ success: false, message: "Match not found." });

    // Only the owner of the lost item or an admin can accept or reject
    const lostItem = match.lostItem;
    const isOwner = lostItem && lostItem.reportedBy.toString() === req.user._id.toString();
    if (!isOwner && req.user.role !== "admin") {
      return res.status(403).json({
        success: false,
        message: `Not authorised to ${nextStatus === "accepted" ? "accept" : "reject"} this match.`,
      });
    }

    match.status = nextStatus;
    await match.save();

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
