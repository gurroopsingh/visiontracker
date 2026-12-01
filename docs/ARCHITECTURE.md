# VisionTracker — System Architecture

## Overview

VisionTracker is a full-stack campus Lost & Found platform for Chitkara University built with a React 19 frontend, an Express/Node.js REST + Socket.IO backend, MongoDB persistence, optional Redis caching, Nodemailer SMTP email verification, and a Python FastAPI + OpenAI CLIP visual matching microservice.

---

## High-Level Architecture Diagram

```
┌────────────────────────────────────────────────────────────────────────┐
│                          BROWSER (CLIENT SPA)                          │
│  React 19 + Vite + Tailwind CSS v4 + React Router v7                   │
│                                                                        │
│  Context: AuthContext (JWT + role) · SocketContext (live alerts)       │
│  Routes:                                                               │
│    Public:    / (Landing) · /login · /register (+ OtpVerificationForm) │
│    Protected: /dashboard · /dashboard/items/lost|found (Adv. Filters)  │
│               /dashboard/items/:id (Gallery, Verify Recovery, Flag)    │
│               /dashboard/items/:id/edit · /report-lost · /report-found │
│               /dashboard/profile                                       │
│    AdminOnly: /dashboard/admin (Items, Flagged, Users CRUD, Matches)   │
│                                                                        │
│  Services: api.js (Axios + JWT interceptor) · authService · itemService│
│            adminService                                                │
└───────────────────────────────────┬────────────────────────────────────┘
                                    │ HTTP REST + WebSocket (/api, /uploads, /socket.io)
                                    ▼
┌────────────────────────────────────────────────────────────────────────┐
│                     BACKEND (Node.js + Express + Socket.IO)            │
│                                                                        │
│  server.js                                                             │
│  ├── Global: CORS, JSON/urlencoded, Winston request logger, /uploads   │
│  ├── /api/auth  → authLimiter → register / verify-otp / resend-otp     │
│  │                              login / me                             │
│  ├── /api/items → apiLimiter → protect → CRUD, adv. filters, Multer    │
│  │                              verify-recovery, flag, matches         │
│  ├── /api/admin → apiLimiter → protect → adminOnly → stats, items,     │
│  │                              dismiss-flags, users CRUD, matches     │
│  └── errorHandler (centralized Mongoose / JWT / HTTP error responses)  │
│                                                                        │
│  Core Services & Utilities:                                            │
│  ├── emailService.js  (Nodemailer SMTP + SHA-256 timing-safe OTP +     │
│  │                     Welcome Email)                                  │
│  ├── matchService.js  (Bidirectional lost↔found, all-pairs multi-angle │
│  │                     CLIP + category/brand/color/location fusion)    │
│  ├── aiService.js     (HTTP client to FastAPI /embed & /match + JS     │
│  │                     compareViewEmbeddings)                          │
│  ├── socket.js        (userId → socketId map, clickable match alerts)  │
│  ├── redis.js         (user/admin scoped feed cache + graceful bypass) │
│  └── seedAdmin.js     (auto-seeds/verifies default admin on DB connect)│
└──────────────┬─────────────────────────────────────────┬───────────────┘
               │ Mongoose ODM                            │ HTTP REST
               ▼                                         ▼
┌──────────────────────────────┐        ┌────────────────────────────────┐
│          MongoDB             │        │   AI Microservice (FastAPI)    │
│ (Atlas / Local / In-Memory)  │        │   openai/clip-vit-base-patch32 │
│ • users   • items   • matches│        │   8-view EXIF-aware embeddings │
└──────────────────────────────┘        │   /health /embed /match        │
                                        └────────────────────────────────┘
```

---

## Database Models (Mongoose)

1. **`User` (`backend/src/models/User.js`):**
   - `name`, `email` (unique lowercase), `password` (`bcryptjs` pre-save hash, `select: false`), `role` (`"student"` | `"admin"`).
   - Email OTP verification fields: `isVerified`, `emailOtpHash`, `emailOtpExpiresAt`, `emailOtpAttempts`, `emailOtpLastSentAt` (OTP fields `select: false`).

2. **`Item` (`backend/src/models/Item.js`):**
   - `type` (`"lost"` | `"found"`), `title`, `description`, `category`, `brand`, `color`, `location`, `date`, `mobileNo` (validated 7–15 digits), `additionalDetails`.
   - Multi-angle images: `imageUrls: [String]` (up to 4) + backward-compatible primary `imageUrl`.
   - Status & Trust fields: `status` (`"active"` | `"resolved"` | `"closed"`), `verifiedRecovered`, `verifiedRecoveredAt`, `verifiedRecoveredBy`, `flags: [{ reportedBy, reason, details, createdAt }]`, `reportedBy` ref.

3. **`Match` (`backend/src/models/Match.js`):**
   - `lostItem` ref, `foundItem` ref (unique compound index preventing duplicates), `similarityScore`, `modelVersion`, `status` (`"pending"` | `"accepted"` | `"rejected"`), `notified`.

4. **`Notification` (`backend/src/models/Notification.js`):**
   - `user` ref, `type` (`"match"` | `"match_accepted"` | `"match_rejected"` | `"recovery_verified"` | `"item_flagged"` | `"info"`), `title`, `message`, `link`, `itemId`, `foundItemId`, `matchId`, `dedupeKey` (partial unique index per user), `read`, `readAt`.

---

## Multi-Angle AI & Metadata Matching Pipeline

1. **Image Normalization & 8-View Encoding (`ai-service/main.py`):**
   - `bytes_to_image()` applies `ImageOps.exif_transpose` before RGB conversion.
   - `build_image_views()` generates 8 canonical views (`orig`, `mirror`, `72% crop`, `rot90`, `rot180`, `rot270`, `+15° tilted crop`, `-15° tilted crop`) encoded in one batched CLIP pass.
   - `compare_view_embeddings()` anchors similarity in upright space (`0.50 * max(orig_sim, upright_mean)`) and combines it with symmetric reciprocal rotation alignment (`0.50 * best_consistent_align`) to avoid false spikes on unrelated items.
2. **Bidirectional All-Pairs Scanning (`matchService.js`):**
   - Fires asynchronously on `reportLostItem`, `reportFoundItem`, and active `updateItem` uploads (`lost ↔ found`).
   - Compares every uploaded angle of the source item against every uploaded angle of active candidate items using cached `/embed` view vectors (with `/match` fallback).
3. **Metadata Score Fusion (`computeMetadataAdjustment`):**
   - Adjusts visual similarity using item metadata before comparing against `AI_MATCH_THRESHOLD` (`0.75`):
     - Non-`Other` category: `+0.015` match / `-0.05` mismatch
     - Brand match: `+0.03`
     - Overlapping color token: `+0.01`
     - Overlapping location token: `+0.015`
4. **Notification & Direct Navigation:**
   - Persists new `Match` documents and emits a Socket.IO `"notification"` payload with `foundItemId` to the lost-item owner.
   - Clicking the interactive `Toast` in `DashboardLayout.jsx` navigates directly to `/dashboard/items/${foundItemId}`.

---

## Security & Privacy Design

- **Email OTP Gate:** Both signup and sign-in use cryptographic 6-digit OTPs (SHA-256 hashed, `crypto.timingSafeEqual`, 10m TTL, 30s resend cooldown, 5-attempt lockout). Unverified accounts cannot access protected routes (`403`).
- **User-Scoped Privacy:** `GET /api/items` returns only `reportedBy: req.user._id` for students (isolated in Redis under `items:user:<id>:*`) while returning all campus items for admins (`items:admin:*`). `GET /api/items/:id` authorizes only the owner, an admin, or a lost-item owner with a non-rejected `Match` to that found item.
- **Role-Based Admin Portal:** All `/api/admin/*` routes enforce `protect` + `adminOnly` (`403` for non-admins), and frontend `/dashboard/admin` is guarded by `AdminRoute.jsx`.
