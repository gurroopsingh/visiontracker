import fs from "fs";
import path from "path";
import Item from "../models/Item.js";
import Match from "../models/Match.js";
import { compareImages, embedImage, compareViewEmbeddings } from "./aiService.js";
import { createAndEmitNotification } from "../utils/notificationService.js";
import logger from "../utils/logger.js";

const AI_MATCH_THRESHOLD = parseFloat(process.env.AI_MATCH_THRESHOLD || "0.75");
// Must match uploadMiddleware.js — both resolve UPLOAD_DIR from CWD (/app in Docker)
const UPLOADS_DIR = path.resolve(process.env.UPLOAD_DIR || "uploads");

const GENERIC_VALUES = new Set(["", "other", "unknown", "n/a", "na", "none"]);

/**
 * Build the absolute disk path for an item's image from its imageUrl field.
 * imageUrl is stored as "/uploads/<filename>".
 */
const resolveImagePath = (imageUrl) => {
  if (!imageUrl) return null;
  const filename = path.basename(imageUrl);
  return path.join(UPLOADS_DIR, filename);
};

/**
 * Collect unique, existing disk image paths for an item from imageUrls + imageUrl.
 */
const resolveItemImagePaths = (item) => {
  const rawUrls = [];
  if (Array.isArray(item?.imageUrls)) {
    rawUrls.push(...item.imageUrls);
  }
  if (item?.imageUrl && !rawUrls.includes(item.imageUrl)) {
    rawUrls.push(item.imageUrl);
  }

  const seenPaths = new Set();
  const resolved = [];
  for (const url of rawUrls) {
    const filePath = resolveImagePath(url);
    if (filePath && !seenPaths.has(filePath) && fs.existsSync(filePath)) {
      seenPaths.add(filePath);
      resolved.push(filePath);
    }
  }
  return resolved;
};

const normalizeText = (value) => (value || "").toString().trim().toLowerCase();

const tokenizeWords = (value) =>
  normalizeText(value)
    .split(/[\s,/&-]+/)
    .map((w) => w.trim())
    .filter((w) => w.length >= 3 && !GENERIC_VALUES.has(w));

/**
 * Fuse multi-view CLIP visual similarity with category, brand, color, and location metadata.
 */
const computeMetadataAdjustment = (lostItem, foundItem, visualSimilarity) => {
  let delta = 0;

  const lostCat = normalizeText(lostItem?.category);
  const foundCat = normalizeText(foundItem?.category);
  if (!GENERIC_VALUES.has(lostCat) && !GENERIC_VALUES.has(foundCat)) {
    delta += lostCat === foundCat ? 0.015 : -0.05;
  }

  const lostBrand = normalizeText(lostItem?.brand);
  const foundBrand = normalizeText(foundItem?.brand);
  if (!GENERIC_VALUES.has(lostBrand) && !GENERIC_VALUES.has(foundBrand)) {
    if (
      lostBrand === foundBrand ||
      (lostBrand.length >= 3 && foundBrand.includes(lostBrand)) ||
      (foundBrand.length >= 3 && lostBrand.includes(foundBrand))
    ) {
      delta += 0.03;
    }
  }

  const lostColors = tokenizeWords(lostItem?.color);
  const foundColors = new Set(tokenizeWords(foundItem?.color));
  if (lostColors.some((token) => foundColors.has(token))) {
    delta += 0.01;
  }

  const lostLocs = tokenizeWords(lostItem?.location);
  const foundLocs = new Set(tokenizeWords(foundItem?.location));
  if (lostLocs.some((token) => foundLocs.has(token))) {
    delta += 0.015;
  }

  const finalScore = Math.max(0, Math.min(1, visualSimilarity + delta));
  return { finalScore, delta };
};

/**
 * Compare all uploaded angle images of sourceItem against all angle images of
 * candidateItem and return the highest visual similarity across pairs.
 */
const findBestVisualMatch = async (sourcePaths, candidatePaths, embeddingCache) => {
  let bestVisualSim = null;
  let modelName = "openai/clip-vit-base-patch32";

  for (const sPath of sourcePaths) {
    if (!embeddingCache.has(sPath)) {
      embeddingCache.set(sPath, await embedImage(sPath));
    }
    const sEmb = embeddingCache.get(sPath);

    for (const cPath of candidatePaths) {
      if (!embeddingCache.has(cPath)) {
        embeddingCache.set(cPath, await embedImage(cPath));
      }
      const cEmb = embeddingCache.get(cPath);

      let pairSim = null;
      if (sEmb?.view_embeddings && cEmb?.view_embeddings) {
        pairSim = compareViewEmbeddings(sEmb.view_embeddings, cEmb.view_embeddings);
        if (sEmb.model) modelName = sEmb.model;
      } else {
        const pairRes = await compareImages(sPath, cPath);
        if (pairRes && typeof pairRes.similarity === "number") {
          pairSim = pairRes.similarity;
          if (pairRes.model) modelName = pairRes.model;
        }
      }

      if (typeof pairSim === "number" && (bestVisualSim === null || pairSim > bestVisualSim)) {
        bestVisualSim = pairSim;
      }
    }
  }

  return bestVisualSim === null ? null : { visualSimilarity: bestVisualSim, model: modelName };
};

/**
 * Triggered asynchronously when a lost or found item is reported (or re-uploaded).
 * Scans active opposite-type items owned by other users, compares all angle images
 * using multi-view CLIP + metadata clues, upserts Match documents, and notifies the
 * lost-item owner via Socket.IO.
 *
 * This runs asynchronously — errors here must NEVER crash the report endpoint.
 *
 * @param {Object} sourceItem - Newly created/updated lost or found Mongoose document
 */
export const runMatchSearch = async (sourceItem) => {
  try {
    if (!sourceItem || !["lost", "found"].includes(sourceItem.type)) {
      return;
    }

    const sourcePaths = resolveItemImagePaths(sourceItem);
    if (sourcePaths.length === 0) {
      logger.info("[matchService] Skipped — item has no readable images", {
        event: "match_skip_no_image",
        itemId: sourceItem._id,
        type: sourceItem.type,
      });
      return;
    }

    const isSourceFound = sourceItem.type === "found";
    const candidateType = isSourceFound ? "lost" : "found";
    const sourceOwnerId = sourceItem.reportedBy?._id || sourceItem.reportedBy;

    const candidates = await Item.find({
      type: candidateType,
      status: "active",
      _id: { $ne: sourceItem._id },
      reportedBy: { $ne: sourceOwnerId },
      $or: [
        { imageUrls: { $exists: true, $ne: [] } },
        { imageUrl: { $exists: true, $ne: null } },
      ],
    }).populate("reportedBy", "name email");

    if (candidates.length === 0) {
      logger.info(`[matchService] No candidate ${candidateType} items from other users with images`, {
        event: "match_no_candidates",
        sourceItemId: sourceItem._id,
        sourceType: sourceItem.type,
      });
      return;
    }

    logger.info(
      `[matchService] Starting AI match search: ${sourceItem.type}=${sourceItem._id} (${sourcePaths.length} angles) vs ${candidates.length} ${candidateType} item(s)`,
      {
        event: "match_search_start",
        sourceItemId: sourceItem._id,
        sourceType: sourceItem.type,
        sourceAngles: sourcePaths.length,
        candidateCount: candidates.length,
      }
    );

    const embeddingCache = new Map();

    for (const candidate of candidates) {
      const candidatePaths = resolveItemImagePaths(candidate);
      if (candidatePaths.length === 0) {
        logger.warn(`[matchService] Skipping ${candidateType}=${candidate._id} — could not resolve image paths`, {
          event: "match_skip_bad_path",
          candidateId: candidate._id,
        });
        continue;
      }

      let visualResult;
      try {
        visualResult = await findBestVisualMatch(sourcePaths, candidatePaths, embeddingCache);
      } catch (compareErr) {
        logger.error(
          `[matchService] Visual compare threw for source=${sourceItem._id} candidate=${candidate._id}: ${compareErr.message}`,
          { event: "match_compare_error", error: compareErr.message, stack: compareErr.stack }
        );
        continue;
      }

      if (!visualResult) {
        logger.warn(
          `[matchService] AI service returned null for pair source=${sourceItem._id} candidate=${candidate._id} — service unavailable`,
          { event: "match_ai_null", sourceItemId: sourceItem._id, candidateId: candidate._id }
        );
        continue;
      }

      const lostItem = isSourceFound ? candidate : sourceItem;
      const foundItem = isSourceFound ? sourceItem : candidate;
      const fused = computeMetadataAdjustment(lostItem, foundItem, visualResult.visualSimilarity);
      const isMatch = fused.finalScore >= AI_MATCH_THRESHOLD;

      logger.info(
        `[matchService] Similarity found=${foundItem._id} vs lost=${lostItem._id}: visual=${visualResult.visualSimilarity.toFixed(4)} delta=${fused.delta >= 0 ? "+" : ""}${fused.delta.toFixed(2)} final=${fused.finalScore.toFixed(4)} (threshold=${AI_MATCH_THRESHOLD})`,
        {
          event: "match_similarity",
          foundItemId: foundItem._id,
          lostItemId: lostItem._id,
          visualSimilarity: visualResult.visualSimilarity,
          metadataDelta: fused.delta,
          similarity: fused.finalScore,
          is_match: isMatch,
        }
      );

      if (isMatch) {
        const roundedScore = Math.round(fused.finalScore * 1000000) / 1000000;
        const match = await Match.findOneAndUpdate(
          { foundItem: foundItem._id, lostItem: lostItem._id },
          {
            $setOnInsert: {
              foundItem: foundItem._id,
              lostItem: lostItem._id,
              similarityScore: roundedScore,
              modelVersion: visualResult.model || "openai/clip-vit-base-patch32",
              threshold: AI_MATCH_THRESHOLD,
              notified: false,
              status: "pending",
            },
          },
          { upsert: true, new: true, setDefaultsOnInsert: true }
        );

        logger.info("[matchService] Match saved!", {
          event: "match_found",
          matchId: match._id,
          foundItemId: foundItem._id,
          lostItemId: lostItem._id,
          similarity: roundedScore,
          model: visualResult.model,
          wasNew: !match.notified,
        });

        // Persist & push notification to the lost-item owner via Socket.IO
        const ownerId = lostItem.reportedBy?._id || lostItem.reportedBy;
        if (ownerId && match.status === "pending" && !match.notified) {
          await createAndEmitNotification({
            userId: ownerId,
            type: "match",
            title: "Potential AI Match Found",
            message: `🎉 A potential match was found for your lost item: "${lostItem.title}" (${Math.round(
              roundedScore * 100
            )}% confidence)`,
            link: `/dashboard/items/${foundItem._id}`,
            itemId: foundItem._id,
            foundItemId: foundItem._id,
            matchId: match._id,
            dedupeKey: `match:${match._id}`,
          });

          await Match.findByIdAndUpdate(match._id, { notified: true });
        } else if (!ownerId) {
          logger.warn(
            `[matchService] lostItem=${lostItem._id} has no reportedBy owner — cannot send notification`,
            { event: "match_no_owner", lostItemId: lostItem._id }
          );
        }
      }
    }

    logger.info("[matchService] AI match search complete", {
      event: "match_search_done",
      sourceItemId: sourceItem._id,
      sourceType: sourceItem.type,
    });
  } catch (error) {
    logger.error(`[matchService] runMatchSearch fatal error: ${error.message}`, {
      event: "match_search_error",
      error: error.message,
      stack: error.stack,
      sourceItemId: sourceItem?._id,
    });
  }
};
