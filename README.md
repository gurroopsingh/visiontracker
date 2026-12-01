# VisionTracker — AI-Powered Campus Lost & Found

> **Course:** Back End Engineering (24CAI0303)  
> **University:** Chitkara University  
> **Status:** Phase 1, Phase 2 & Final Enhancements Complete

---

## Problem Statement

Students on campus lose belongings daily — laptops, ID cards, water bottles, keys, backpacks. Informal channels (WhatsApp groups, notice boards, word of mouth) scatter reports across chats with no structured search, no verification, and no automated visual matching. VisionTracker centralizes lost and found reporting with email-verified authentication, multi-angle CLIP image similarity matching, real-time clickable alerts, recovery verification, fake/duplicate listing reporting, and an Admin Moderation Portal.

---

## Implemented Features

| Feature | Status |
|---------|--------|
| User registration with email 6-digit OTP verification | ✅ Implemented |
| Sign-in with 6-digit email OTP verification (Nodemailer SMTP) | ✅ Implemented |
| Automated Welcome Email on account verification | ✅ Implemented |
| JWT authentication, `bcryptjs` password hashing & protected routes | ✅ Implemented |
| Report Lost & Found items (with contact mobile number validation) | ✅ Implemented |
| Multi-angle photo upload (up to 4 photos per item via Multer) | ✅ Implemented |
| Edit own reports (keep/remove existing angles + append new photos) | ✅ Implemented |
| Advanced search & filters (keywords, category, location, status, date range, sort) | ✅ Implemented |
| User-scoped privacy (students see own feeds; matched found items unlocked on match) | ✅ Implemented |
| Multi-view angle-invariant CLIP AI matching (`openai/clip-vit-base-patch32`, 8 views) | ✅ Implemented |
| Bidirectional AI match scanning (`lost ↔ found`) + metadata fusion (category, brand, color, location) | ✅ Implemented |
| Real-time Socket.IO match notifications (clickable toast → matched item detail page) | ✅ Implemented |
| Persistent Notification Bell in navbar (unread badge, dropdown, mark read / read-all, MongoDB history) | ✅ Implemented |
| Match review (`Accept` / `Reject`) & Recovery Verification (`Verify Item Recovered`) | ✅ Implemented |
| Fake / Duplicate / Spam listing reporting & admin flag moderation | ✅ Implemented |
| Admin Portal (`/dashboard/admin`) — Stats, Items, Flagged Reports, AI Matches, User Management (List, Search, Add, Update, Role Toggle, Delete) | ✅ Implemented |
| Redis feed caching (user/admin isolated keys, graceful DB fallback) | ✅ Implemented |
| Rate limiting (`apiLimiter`, `authLimiter`), Winston structured logging & centralized error handling | ✅ Implemented |
| In-memory MongoDB fallback (`MongoMemoryServer`) & automatic default admin seeding | ✅ Implemented |
| Docker Compose & Kubernetes manifests | ✅ Manifests ready (local Docker verified; live cloud deployment pending) |

---

## Technology Stack

### Frontend
| Technology | Purpose |
|------------|---------|
| React 19 | UI library (functional components + hooks) |
| Vite 8 | Build tool & dev server proxy (`/api`, `/uploads`, `/socket.io`) |
| Tailwind CSS v4 | Responsive utility-first styling |
| React Router v7 | Client-side routing, nested routes, `ProtectedRoute` & `AdminRoute` |
| Axios | HTTP client with JWT request & error response interceptors |
| Socket.IO Client | Real-time match alert delivery |
| Context API | Global `AuthContext` and `SocketContext` state |

### Backend
| Technology | Purpose |
|------------|---------|
| Node.js 20+ & Express.js | REST API framework |
| MongoDB & Mongoose | Database, schemas, indexes & population |
| `bcryptjs` & `jsonwebtoken` | Password hashing & stateless JWT auth |
| Nodemailer & `crypto` | Gmail SMTP OTP/Welcome emails, SHA-256 OTP hashing (`timingSafeEqual`) |
| Multer | Multi-file image upload (`images` up to 4 files, MIME & size validation) |
| Socket.IO | Real-time user-mapped notifications |
| Redis (`ioredis`) | Scoped item-feed caching (optional, graceful fallback) |
| `express-rate-limit` & Winston | Rate limiting & structured logging |
| `mongodb-memory-server` | Automatic non-persistent fallback when MongoDB is unreachable |

### AI Microservice
| Technology | Purpose |
|------------|---------|
| Python 3.10+ & FastAPI | Microservice framework |
| OpenAI CLIP (`openai/clip-vit-base-patch32`) | 8-view batched visual embeddings |
| PyTorch & Transformers | CPU inference backend |
| Pillow & NumPy | EXIF orientation normalization, view augmentation & cosine similarity |

---

## Architecture

```
Browser (React 19 + Vite + Tailwind CSS)
  ├─ Context API (AuthContext, SocketContext)
  ├─ Routes: Public (/ /login /register) · Protected (/dashboard/*) · Admin (/dashboard/admin)
  └─ Services (api.js, authService.js, itemService.js, adminService.js)
       │ HTTP REST + WebSocket (/api, /uploads, /socket.io)
       ▼
Node.js + Express API (port 5000)
  ├─ /api/auth   → register, verify-otp, resend-otp, login, me
  ├─ /api/items  → CRUD, advanced filters, verify-recovery, flag, matches
  ├─ /api/admin  → stats, all items, dismiss-flags, users (list/add/update/role/delete), matches
  ├─ emailService (Nodemailer SMTP — OTP + Welcome emails)
  ├─ matchService (Bidirectional all-pairs CLIP + category/brand/color/location fusion)
  ├─ Socket.IO    (real-time clickable match alerts → /dashboard/items/:id)
  └─ Redis        (optional user/admin scoped cache)
       │ HTTP (/embed, /match, /match-batch)
       ▼
FastAPI AI Microservice (port 8000)
  └─ CLIP (openai/clip-vit-base-patch32) — 8 augmented views per image
       │ cosine + metadata score ≥ 0.75 → Match saved + alert emitted
       ▼
MongoDB (Atlas / Local / Automatic MongoMemoryServer fallback)
  ├─ users   (isVerified, SHA-256 OTP fields, role)
  ├─ items   (imageUrls[], mobileNo, verifiedRecovered, flags[])
  └─ matches (lostItem, foundItem, similarityScore, status)
```

---

## Project Structure

```
visiontracker/
├── backend/
│   ├── src/
│   │   ├── config/          # db.js, redis.js, socket.js
│   │   ├── controllers/     # authController.js, itemController.js, matchController.js, adminController.js, notificationController.js
│   │   ├── middleware/      # authMiddleware.js, errorMiddleware.js, rateLimitMiddleware.js, uploadMiddleware.js
│   │   ├── models/          # User.js, Item.js, Match.js, Notification.js
│   │   ├── routes/          # authRoutes.js, itemRoutes.js, adminRoutes.js, notificationRoutes.js
│   │   ├── services/        # aiService.js, matchService.js
│   │   ├── utils/           # emailService.js, generateToken.js, logger.js, notificationService.js, seedAdmin.js
│   │   ├── views/admin.ejs  # Legacy EJS diagnostics page (/admin)
│   │   └── server.js
│   ├── .env.example
│   ├── Dockerfile
│   └── package.json
│
├── ai-service/
│   ├── main.py              # FastAPI: /health, /embed, /match, /match-batch
│   ├── run.py               # Uvicorn launcher
│   ├── requirements.txt
│   └── Dockerfile
│
├── frontend/
│   ├── src/
│   │   ├── components/      # AdminRoute, AnglePhotoPicker, ItemCard, NotificationBell, OtpVerificationForm, ProtectedRoute, Spinner, Toast
│   │   ├── context/         # AuthContext.jsx, SocketContext.jsx
│   │   ├── layouts/         # DashboardLayout.jsx
│   │   ├── pages/           # Landing, Login, Register, Dashboard, ItemsList, ItemDetail, EditItem, ReportLost, ReportFound, Profile, AdminPortal, NotFound
│   │   ├── services/        # api.js, authService.js, itemService.js, adminService.js, notificationService.js
│   │   ├── utils/           # itemValidation.js
│   │   └── App.jsx
│   ├── nginx.conf
│   ├── Dockerfile
│   └── vite.config.js
│
├── documentation/           # Project PPT & submission docs folder
├── docs/                    # API, Architecture, Audit Report, CLO Mapping, Postman & Viva Guides
├── k8s/                     # Kubernetes manifests
└── docker-compose.yml
```

---

## Setup Instructions

### Prerequisites
- **Node.js** v18+
- **Python** 3.10+
- **MongoDB** (Atlas or local — falls back automatically to `MongoMemoryServer` if unreachable)
- **Redis** (optional — gracefully bypassed if unavailable)

### 1. AI Microservice (`port 8000`)
```bash
cd ai-service
python -m venv venv
# Windows: venv\Scripts\activate   |   macOS/Linux: source venv/bin/activate
pip install -r requirements.txt
python run.py
```

### 2. Backend API (`port 5000`)
```bash
cd backend
cp .env.example .env   # Configure MONGODB_URI, JWT_SECRET, SMTP_*, ADMIN_*
npm install
npm run dev
```

### 3. Frontend (`port 5173`)
```bash
cd frontend
npm install
npm run dev
```

### 4. Docker Compose (Local Multi-Container)
```bash
docker compose up --build
```

---

## API Summary

See [`docs/API.md`](docs/API.md) for complete request/response schemas and [`docs/VisionTracker.postman_collection.json`](docs/VisionTracker.postman_collection.json) for the Postman collection.

- **Auth (`/api/auth`):** `POST /register`, `POST /verify-otp`, `POST /resend-otp`, `POST /login`, `GET /me`
- **Items (`/api/items`):** `GET /` (with `type`, `category`, `status`, `location`, `startDate`, `endDate`, `search`, `sort`, `page`, `limit`), `GET /my`, `GET /:id`, `POST /lost`, `POST /found`, `PUT /:id`, `DELETE /:id`, `PATCH /:id/verify-recovery`, `POST /:id/flag`
- **Matches (`/api/items/matches`):** `GET /`, `PATCH /:id/accept`, `PATCH /:id/reject`
- **Notifications (`/api/notifications`):** `GET /`, `PATCH /:id/read`, `PATCH /read-all`
- **Admin (`/api/admin`):** `GET /stats`, `GET /items`, `PATCH /items/:id/dismiss-flags`, `GET /users`, `POST /users`, `PUT /users/:id`, `PATCH /users/:id/role`, `DELETE /users/:id`, `GET /matches`
- **AI Service (`:8000`):** `GET /health`, `POST /embed`, `POST /match`, `POST /match-batch`

---

## Team Contributions

| Member | Consolidated Full-Project Contributions |
|--------|----------------------------------------|
| **Gurroop Singh** (`@gurroopsingh`) | Authentication frontend (`LoginPage`, `RegisterPage`, `AuthContext`, `api.js`), protected routing (`App.jsx`, `ProtectedRoute`, `DashboardLayout`), MongoDB in-memory fallback (`db.js`), initial AI matching integration & fixes (`aiService.js`, `matchService.js`), Socket.IO real-time delivery (`socket.js`, `SocketContext`), Admin Portal & user management (`adminController.js`, `AdminPortalPage.jsx`, `seedAdmin.js`), persistent Notification Bell (`Notification.js`, `notificationController.js`, `NotificationBell.jsx`), and documentation alignment |
| **Himanshu Bansal** (`@Himanshu-bansal07`) | Core Express backend (`server.js`, `errorMiddleware.js`, `authMiddleware.js`, `generateToken.js`), MongoDB schemas (`User.js`, `Item.js`, `Match.js`), item APIs & forms (`itemController.js`, `ReportLostPage`, `ReportFoundPage`, `ItemsListPage`, `DashboardPage`, `ProfilePage`), match accept/reject APIs (`matchController.js`), Redis caching, Postman collection, E2E test suites (`e2e_test.mjs`, `e2e_test_docker.mjs`), email OTP authentication & welcome emails (`emailService.js`, `OtpVerificationForm.jsx`) |
| **Ishpreet Singh** (`@ishpreet7226`) | Project initialization, React/Vite & Tailwind UI foundation (`LandingPage`, `NotFoundPage`), Multer multi-angle uploads (`uploadMiddleware.js`, `AnglePhotoPicker.jsx`), Winston logging (`logger.js`), rate limiting (`rateLimitMiddleware.js`), pagination, Docker Compose & Kubernetes manifests (`k8s/*.yaml`), advanced 8-view CLIP matching & metadata fusion (`ai-service/main.py`, `matchService.js`), advanced search filters, recovery verification & fake/duplicate item reporting (`ItemDetailPage`, `EditItemPage`, `itemValidation.js`) |

> Full commit-by-commit evidence and shared-module acknowledgements are documented in [`docs/AUDIT-REPORT.md`](docs/AUDIT-REPORT.md).
