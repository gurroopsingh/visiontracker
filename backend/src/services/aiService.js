import axios from "axios";
import fs from "fs";
import FormData from "form-data";
import logger from "../utils/logger.js";

const AI_SERVICE_URL = process.env.AI_SERVICE_URL || "http://localhost:8000";
const AI_MATCH_THRESHOLD = parseFloat(process.env.AI_MATCH_THRESHOLD || "0.75");

/**
 * Check if the AI microservice is reachable
 */
export const pingAIService = async () => {
  try {
    const res = await axios.get(`${AI_SERVICE_URL}/health`, { timeout: 3000 });
    return res.data?.status === "ok";
  } catch {
    return false;
  }
};

/**
 * Compare two local image files using the CLIP /match endpoint.
 * Returns null (graceful fallback) if the AI service is unreachable.
 *
 * @param {string} imagePathA - Absolute path to the first image file
 * @param {string} imagePathB - Absolute path to the second image file
 * @returns {Object|null} { similarity, is_match, threshold, model, model_version }
 */
export const compareImages = async (imagePathA, imagePathB) => {
  try {
    if (!fs.existsSync(imagePathA) || !fs.existsSync(imagePathB)) {
      logger.warn("AI compareImages: one or both image files not found", {
        event: "ai_compare_missing_file",
        imagePathA,
        imagePathB,
      });
      return null;
    }

    const form = new FormData();
    form.append("image_a", fs.createReadStream(imagePathA));
    form.append("image_b", fs.createReadStream(imagePathB));

    const res = await axios.post(`${AI_SERVICE_URL}/match`, form, {
      headers: form.getHeaders(),
      timeout: 60000, // 60s — CLIP on CPU can be slow on first inference
    });

    logger.info("AI image comparison complete", {
      event: "ai_compare_done",
      similarity: res.data.similarity,
      is_match: res.data.is_match,
      model: res.data.model,
    });

    return res.data;
  } catch (error) {
    logger.warn(`[aiService] AI service error: ${error.message}`, {
      event: "ai_service_error",
      error: error.message,
      status: error.response?.status,
      detail: error.response?.data?.detail,
      imagePathA,
      imagePathB,
    });
    return null; // Graceful fallback — never crash the main API
  }
};

/**
 * Fetch multi-view CLIP embeddings for a single local image file.
 * Caching these per match run avoids O(M*N) redundant CLIP forward passes.
 *
 * @param {string} imagePath
 * @returns {Promise<{ embedding: number[], view_embeddings: number[][], num_views: number, model?: string } | null>}
 */
export const embedImage = async (imagePath) => {
  try {
    if (!imagePath || !fs.existsSync(imagePath)) {
      logger.warn("AI embedImage: image file not found", {
        event: "ai_embed_missing_file",
        imagePath,
      });
      return null;
    }

    const form = new FormData();
    form.append("file", fs.createReadStream(imagePath));

    const res = await axios.post(`${AI_SERVICE_URL}/embed`, form, {
      headers: form.getHeaders(),
      timeout: 60000,
    });

    return res.data;
  } catch (error) {
    logger.warn(`[aiService] embedImage error: ${error.message}`, {
      event: "ai_embed_error",
      error: error.message,
      status: error.response?.status,
      imagePath,
    });
    return null;
  }
};

const dotProduct = (a, b) => {
  let sum = 0;
  const len = Math.min(a.length, b.length);
  for (let i = 0; i < len; i += 1) {
    sum += a[i] * b[i];
  }
  return sum;
};

/**
 * Mirror ai-service compare_view_embeddings logic directly on cached view embeddings.
 *
 * @param {number[][]} viewsA
 * @param {number[][]} viewsB
 * @returns {number|null} visual similarity in [0, 1]
 */
export const compareViewEmbeddings = (viewsA, viewsB) => {
  if (!Array.isArray(viewsA) || !Array.isArray(viewsB) || viewsA.length === 0 || viewsB.length === 0) {
    return null;
  }

  const simMatrix = viewsA.map((va) => viewsB.map((vb) => dotProduct(va, vb)));
  const origSim = simMatrix[0][0];

  const uprightIdx = [0, 1, 2, 6, 7].filter((idx) => idx < viewsA.length && idx < viewsB.length);
  let uprightSum = 0;
  for (const i of uprightIdx) {
    for (const j of uprightIdx) {
      uprightSum += simMatrix[i][j];
    }
  }
  const uprightMean = uprightSum / (uprightIdx.length * uprightIdx.length);
  const anchorSim = Math.max(origSim, uprightMean);

  let directUpright = -Infinity;
  for (const idx of uprightIdx) {
    if (simMatrix[0][idx] > directUpright) directUpright = simMatrix[0][idx];
    if (simMatrix[idx][0] > directUpright) directUpright = simMatrix[idx][0];
  }

  const candidates = [directUpright];
  if (viewsA.length >= 6 && viewsB.length >= 6) {
    candidates.push(Math.min(simMatrix[0][5], simMatrix[3][0]));
    candidates.push(Math.min(simMatrix[0][3], simMatrix[5][0]));
    candidates.push(Math.min(simMatrix[0][4], simMatrix[4][0]));
  }

  const bestConsistentAlign = Math.max(...candidates);
  return 0.5 * anchorSim + 0.5 * bestConsistentAlign;
};

export { AI_MATCH_THRESHOLD };
