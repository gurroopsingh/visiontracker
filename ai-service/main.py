"""
VisionTracker AI Microservice
==============================
FastAPI service providing CLIP-based image similarity matching.

Endpoints:
    GET  /health          — Liveness / readiness probe
    POST /embed           — Generate embedding for a single image
    POST /match           — Compare two images and return similarity score
    POST /match-batch     — Compare one image against multiple candidates
"""

import os
import io
import time
import logging
from contextlib import asynccontextmanager
from typing import Optional

import numpy as np
import torch
from PIL import Image, ImageOps
from fastapi import FastAPI, File, UploadFile, Form, HTTPException, status
from fastapi.middleware.cors import CORSMiddleware
from dotenv import load_dotenv
from transformers import CLIPProcessor, CLIPModel

# ── Configuration ──────────────────────────────────────────────────────────────
load_dotenv()

MODEL_NAME: str = os.getenv("CLIP_MODEL_NAME", "openai/clip-vit-base-patch32")
AI_MATCH_THRESHOLD: float = float(os.getenv("AI_MATCH_THRESHOLD", "0.75"))
PORT: int = int(os.getenv("AI_SERVICE_PORT", "8000"))
SERVICE_VERSION = "1.0.0"

# ── Logging ────────────────────────────────────────────────────────────────────
logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s [%(levelname)s] %(message)s",
)
log = logging.getLogger("ai-service")

# ── CLIP Model (singleton, loaded at startup) ──────────────────────────────────
_model: Optional[CLIPModel] = None
_processor: Optional[CLIPProcessor] = None


def load_model() -> None:
    """Load CLIP model into memory. Called once at startup."""
    global _model, _processor
    log.info(f"Loading CLIP model: {MODEL_NAME} …")
    t0 = time.time()
    _processor = CLIPProcessor.from_pretrained(MODEL_NAME)
    _model = CLIPModel.from_pretrained(MODEL_NAME)
    _model.eval()
    log.info(f"CLIP model loaded in {time.time() - t0:.2f}s — threshold={AI_MATCH_THRESHOLD}")


def get_model_and_processor():
    if _model is None or _processor is None:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="CLIP model is not yet loaded. Retry in a moment.",
        )
    return _model, _processor


# ── Helpers ────────────────────────────────────────────────────────────────────

def bytes_to_image(data: bytes) -> Image.Image:
    """Convert raw bytes to an EXIF-oriented RGB PIL Image."""
    try:
        img = Image.open(io.BytesIO(data))
        img = ImageOps.exif_transpose(img)
        return img.convert("RGB")
    except Exception as exc:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail=f"Could not decode image: {exc}",
        )


def _crop_center_ratio(image: Image.Image, ratio: float) -> Image.Image:
    """Return a centered crop of width/height * ratio."""
    w, h = image.size
    if w < 32 or h < 32:
        return image
    new_w = max(16, int(w * ratio))
    new_h = max(16, int(h * ratio))
    left = (w - new_w) // 2
    top = (h - new_h) // 2
    return image.crop((left, top, left + new_w, top + new_h))


def build_image_views(image: Image.Image) -> list[Image.Image]:
    """
    Generate multi-view augmentations so CLIP matching is resilient to:
    - camera angle flips / mirror shots
    - sideways / upside-down framing (90, 180, 270 deg)
    - closer zoom vs wide framing (72% center crop)
    - slight perspective tilt (+15 / -15 deg, cropped to avoid black corners)
    """
    views = [
        image,
        ImageOps.mirror(image),
        _crop_center_ratio(image, 0.72),
        image.rotate(90, expand=True),
        image.rotate(180, expand=True),
        image.rotate(270, expand=True),
        _crop_center_ratio(image.rotate(15, resample=Image.BICUBIC, expand=False), 0.78),
        _crop_center_ratio(image.rotate(-15, resample=Image.BICUBIC, expand=False), 0.78),
    ]
    return views


def compute_view_embeddings(image: Image.Image) -> tuple[np.ndarray, np.ndarray]:
    """
    Encode multiple views of an image in a single batched CLIP forward pass.
    Returns (mean_embedding [D], view_embeddings [V, D]), both L2-normalised.
    """
    model, processor = get_model_and_processor()
    views = build_image_views(image)
    inputs = processor(images=views, return_tensors="pt")
    with torch.no_grad():
        features = model.get_image_features(**inputs)
    # transformers >= 4.x may return a Tensor or a ModelOutput depending on version.
    # Unwrap if needed.
    if hasattr(features, "image_embeds"):
        features = features.image_embeds
    elif hasattr(features, "pooler_output"):
        features = features.pooler_output
    elif not isinstance(features, torch.Tensor):
        # Last resort: extract first tensor value from dataclass
        features = list(features.values())[0]
    # L2-normalise each view embedding so cosine similarity == dot product
    features = features / features.norm(dim=-1, keepdim=True)
    view_embs = features.cpu().numpy()
    mean_emb = view_embs.mean(axis=0)
    mean_norm = np.linalg.norm(mean_emb)
    if mean_norm > 0:
        mean_emb = mean_emb / mean_norm
    return mean_emb, view_embs


def compute_embedding(image: Image.Image) -> np.ndarray:
    """Return L2-normalised multi-view mean CLIP embedding for an image."""
    mean_emb, _ = compute_view_embeddings(image)
    return mean_emb


def cosine_similarity(a: np.ndarray, b: np.ndarray) -> float:
    """Compute cosine similarity between two unit-norm vectors."""
    return float(np.dot(a, b))


def compare_view_embeddings(
    mean_a: np.ndarray,
    views_a: np.ndarray,
    mean_b: np.ndarray,
    views_b: np.ndarray,
) -> dict[str, float]:
    """
    Compare 8-view CLIP embeddings ([orig, mirror, crop72, rot90, rot180, rot270, tilt+15, tilt-15])
    while avoiding L2-mean vector collapse on unrelated objects:
    - upright_sim anchors similarity in upright/cropped/mirror space
    - aligned_sim rewards direct mirror/crop/tilt alignment and symmetric 90/180/270 deg rotations
      (requiring both inverse directions to agree so coincidental rotations don't spike).
    """
    sim_matrix = views_a @ views_b.T
    orig_sim = float(sim_matrix[0, 0])

    # Upright subset: [orig(0), mirror(1), crop72(2), tilt+15(6), tilt-15(7)]
    upright_idx = [i for i in (0, 1, 2, 6, 7) if i < sim_matrix.shape[0] and i < sim_matrix.shape[1]]
    upright_mean = float(np.mean(sim_matrix[np.ix_(upright_idx, upright_idx)]))
    anchor_sim = max(orig_sim, upright_mean)

    # Direct alignment with upright/mirror/crop/tilt views
    direct_upright = float(
        max(
            np.max(sim_matrix[0, upright_idx]),
            np.max(sim_matrix[upright_idx, 0]),
        )
    )

    # Symmetric rotation consistency if views include [rot90(3), rot180(4), rot270(5)]
    rot_candidates = []
    if sim_matrix.shape[0] >= 6 and sim_matrix.shape[1] >= 6:
        rot_candidates.extend([
            float(min(sim_matrix[0, 5], sim_matrix[3, 0])),  # B rotated +90 deg vs A
            float(min(sim_matrix[0, 3], sim_matrix[5, 0])),  # B rotated -90 deg vs A
            float(min(sim_matrix[0, 4], sim_matrix[4, 0])),  # B rotated 180 deg vs A
        ])

    best_consistent_align = max([direct_upright, *rot_candidates])
    best_view_sim = float(np.max(sim_matrix))
    mean_sim = float(np.dot(mean_a, mean_b))
    combined = 0.50 * anchor_sim + 0.50 * best_consistent_align

    return {
        "visual_similarity": combined,
        "mean_similarity": mean_sim,
        "upright_similarity": upright_mean,
        "best_view_similarity": best_consistent_align,
        "raw_best_view_similarity": best_view_sim,
    }


# ── App lifecycle ──────────────────────────────────────────────────────────────
@asynccontextmanager
async def lifespan(app: FastAPI):
    load_model()
    yield
    log.info("AI service shutting down.")


# ── FastAPI App ────────────────────────────────────────────────────────────────
app = FastAPI(
    title="VisionTracker AI Service",
    description="CLIP-based image similarity matching for campus lost & found",
    version=SERVICE_VERSION,
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_methods=["*"],
    allow_headers=["*"],
)


# ── Routes ────────────────────────────────────────────────────────────────────

@app.get("/health", tags=["System"])
def health():
    """Liveness + readiness probe. Used by Docker & Kubernetes health checks."""
    model_ready = _model is not None and _processor is not None
    return {
        "status": "ok" if model_ready else "loading",
        "model": MODEL_NAME,
        "model_version": SERVICE_VERSION,
        "threshold": AI_MATCH_THRESHOLD,
        "device": "cpu",
    }


@app.post("/embed", tags=["AI"])
async def embed(file: UploadFile = File(...)):
    """
    Generate multi-view CLIP image embeddings for a single uploaded image.
    Returns both the aggregated mean embedding and per-view embeddings.
    """
    data = await file.read()
    image = bytes_to_image(data)
    mean_emb, view_embs = compute_view_embeddings(image)
    return {
        "success": True,
        "model": MODEL_NAME,
        "embedding_dim": len(mean_emb),
        "num_views": int(view_embs.shape[0]),
        "embedding": mean_emb.tolist(),
        "view_embeddings": view_embs.tolist(),
    }


@app.post("/match", tags=["AI"])
async def match(
    image_a: UploadFile = File(...),
    image_b: UploadFile = File(...),
):
    """
    Compare two images using multi-view CLIP cosine similarity across
    flipped, cropped, tilted, and rotated canonical angles.

    Returns:
        similarity            — multi-view visual similarity (0.0 – 1.0)
        mean_similarity       — cosine similarity of normalized mean embeddings
        best_view_similarity  — maximum pairwise similarity across views
        is_match              — True if similarity >= AI_MATCH_THRESHOLD
        threshold             — the threshold used (from env)
        model                 — model name / version
    """
    data_a, data_b = await image_a.read(), await image_b.read()
    img_a = bytes_to_image(data_a)
    img_b = bytes_to_image(data_b)

    mean_a, views_a = compute_view_embeddings(img_a)
    mean_b, views_b = compute_view_embeddings(img_b)

    scores = compare_view_embeddings(mean_a, views_a, mean_b, views_b)
    similarity = scores["visual_similarity"]
    is_match = similarity >= AI_MATCH_THRESHOLD

    log.info(
        f"/match: similarity={similarity:.4f} (mean={scores['mean_similarity']:.4f}, best_view={scores['best_view_similarity']:.4f}) is_match={is_match}"
    )

    return {
        "success": True,
        "similarity": round(similarity, 6),
        "visual_similarity": round(similarity, 6),
        "mean_similarity": round(scores["mean_similarity"], 6),
        "best_view_similarity": round(scores["best_view_similarity"], 6),
        "views_compared": int(views_a.shape[0] * views_b.shape[0]),
        "match": is_match,        # alias used by Node.js matchService.js
        "is_match": is_match,
        "threshold": AI_MATCH_THRESHOLD,
        "model": MODEL_NAME,
        "model_version": SERVICE_VERSION,
    }


@app.post("/match-batch", tags=["AI"])
async def match_batch(
    query_image: UploadFile = File(...),
    candidate_images: list[UploadFile] = File(...),
    candidate_ids: str = Form(...),   # comma-separated item IDs
):
    """
    Compare one query image against multiple candidate images in a single call.

    - candidate_ids: comma-separated list matching the order of candidate_images.

    Returns a ranked list of {id, similarity, is_match} objects sorted by
    descending similarity, for fast look-up in the Node.js backend.
    """
    # Decode query
    query_data = await query_image.read()
    query_img = bytes_to_image(query_data)
    q_mean, q_views = compute_view_embeddings(query_img)

    ids = [cid.strip() for cid in candidate_ids.split(",")]
    if len(ids) != len(candidate_images):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"candidate_ids count ({len(ids)}) != candidate_images count ({len(candidate_images)})",
        )

    results = []
    for cid, candidate_file in zip(ids, candidate_images):
        cdata = await candidate_file.read()
        cimg = bytes_to_image(cdata)
        c_mean, c_views = compute_view_embeddings(cimg)
        scores = compare_view_embeddings(q_mean, q_views, c_mean, c_views)
        sim = scores["visual_similarity"]
        results.append({
            "id": cid,
            "similarity": round(sim, 6),
            "visual_similarity": round(sim, 6),
            "mean_similarity": round(scores["mean_similarity"], 6),
            "best_view_similarity": round(scores["best_view_similarity"], 6),
            "is_match": sim >= AI_MATCH_THRESHOLD,
        })

    # Sort by similarity descending
    results.sort(key=lambda r: r["similarity"], reverse=True)

    log.info(f"/match-batch: {len(results)} candidates, top={results[0] if results else None}")

    return {
        "success": True,
        "threshold": AI_MATCH_THRESHOLD,
        "model": MODEL_NAME,
        "model_version": SERVICE_VERSION,
        "results": results,
    }
