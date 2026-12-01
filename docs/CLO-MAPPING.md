# VisionTracker — CLO Implementation Mapping
## Back End Engineering (24CAI0303) — Complete System

This document maps Course Learning Outcome (CLO) topics to the exact files and implementations in the live VisionTracker codebase.

---

## 1. Frontend Engineering (React 19, Router, Context, Axios, Tailwind)

### Functional Components & Hooks (`useState`, `useEffect`, `useCallback`, `useRef`)
- **Controlled Forms (`useState`):**
  - `frontend/src/pages/LoginPage.jsx`, `RegisterPage.jsx`, `components/OtpVerificationForm.jsx`
  - `frontend/src/pages/ReportLostPage.jsx`, `ReportFoundPage.jsx`, `EditItemPage.jsx`
  - `frontend/src/pages/AdminPortalPage.jsx` (tabs, filters, Add/Edit user forms)
  - `frontend/src/pages/ItemDetailPage.jsx` (delete confirmation, recovery verification, fake/duplicate flag form)
- **Side Effects (`useEffect`):**
  - `AuthContext.jsx` — verifies stored JWT (`GET /api/auth/me`) on mount (`[]`)
  - `SocketContext.jsx` — connects/disconnects Socket.IO when `user` changes (`[user]`)
  - `DashboardPage.jsx` — fetches user stats + matches on mount and refreshes live on `"notification"` events
  - `ItemsListPage.jsx` — debounced refetch when `type`, `category`, `status`, `locationFilter`, `startDate`, `endDate`, `sortBy`, or `search` changes
  - `ItemDetailPage.jsx` — fetches item by route param `[id]`
  - `AdminPortalPage.jsx` — loads stats, items, users, and matches via `useCallback`

### React Router v7 (`frontend/src/App.jsx`)
- **Public Routes:** `/`, `/login`, `/register`
- **Protected Nested Routes:** `<ProtectedRoute />` → `<DashboardLayout />` (`<Outlet />`) → `/dashboard`, `/dashboard/items/lost`, `/dashboard/items/found`, `/dashboard/items/:id`, `/dashboard/items/:id/edit`, `/dashboard/report-lost`, `/dashboard/report-found`, `/dashboard/profile`
- **Role-Gated Admin Route:** `<AdminRoute />` → `/dashboard/admin` (`AdminPortalPage`)
- **Route Parameters:** `useParams()` in `ItemDetailPage.jsx` and `EditItemPage.jsx`

### Context API & Axios
- `frontend/src/context/AuthContext.jsx` (`createContext`, `useAuth()` hook, `vt_token` persistence)
- `frontend/src/context/SocketContext.jsx` (`useSocket()` hook)
- `frontend/src/services/api.js` (central Axios instance, `Authorization: Bearer <token>` request interceptor, error normalization response interceptor)
- Dedicated service modules: `authService.js`, `itemService.js`, `adminService.js`

---

## 2. Backend Engineering (Node.js, Express, MongoDB, Security)

### Express Architecture & Middleware (`backend/src/server.js`)
- **Routes & Controllers:**
  - `authRoutes.js` → `authController.js` (`register`, `verifyOtp`, `resendOtp`, `login`, `getMe`)
  - `itemRoutes.js` → `itemController.js` + `matchController.js`
  - `adminRoutes.js` → `adminController.js` (Admin stats, items, flag moderation, full user CRUD, matches)
- **Middleware:**
  - `authMiddleware.js` — `protect` (verifies JWT + `user.isVerified`) and `adminOnly` (enforces `role === "admin"`)
  - `errorMiddleware.js` — centralized 4-argument `(err, req, res, next)` handler for Mongoose `CastError`, `11000` duplicate key, `ValidationError`, and JWT errors
  - `rateLimitMiddleware.js` — `apiLimiter` (100 req / 15 min) and `authLimiter` (15 req / 15 min)
  - `uploadMiddleware.js` — Multer disk storage, MIME/extension filtering, up to 4 angle images (`uploadItemImages`, `handleUploadError`)

### Database, Validation & Security
- **Mongoose Models:** `User.js` (`bcryptjs` pre-save hook, `select: false` for password and OTP hashes), `Item.js` (`imageUrls`, `mobileNo` validator, `verifiedRecovered`, `flags[]`, compound indexes), `Match.js` (unique `(lostItem, foundItem)` index)
- **Email & Cryptography (`backend/src/utils/emailService.js`):**
  - `crypto.randomInt` 6-digit OTP generation, SHA-256 hashing, constant-time `crypto.timingSafeEqual`, Nodemailer SMTP delivery for OTP and Welcome emails
- **Database Resilience (`backend/src/config/db.js`):**
  - Connects to MongoDB URI with automatic `MongoMemoryServer` fallback and `seedAdmin()` execution

---

## 3. Advanced Backend, Microservices & DevOps

- **AI Microservice (`ai-service/main.py`):** FastAPI + `openai/clip-vit-base-patch32` with EXIF normalization, 8-view batched embeddings, `/embed`, `/match`, `/match-batch`
- **Asynchronous Matching (`backend/src/services/matchService.js`):** Non-blocking `setImmediate` bidirectional scan (`lost ↔ found`) combining multi-angle visual similarity with `category`, `brand`, `color`, and `location` metadata
- **Real-Time & Persistent Notifications (`backend/src/config/socket.js`, `Notification.js`, `notificationController.js`, `NotificationBell.jsx`):** User-mapped Socket.IO events (`"notification"`) backed by MongoDB persistence, unread badge, mark-read/read-all APIs, and direct navigation (`/dashboard/items/:id`)
- **Caching (`backend/src/config/redis.js`):** Role/user-scoped Redis keys (`items:user:<id>:*`, `items:admin:*`) with pattern invalidation and graceful DB-only fallback
- **Logging (`backend/src/utils/logger.js`):** Structured Winston logging
- **Containerization (`docker-compose.yml`, `*/Dockerfile`, `frontend/nginx.conf`, `k8s/*.yaml`):** Multi-service container definitions and Nginx reverse proxy for API, `/uploads`, and WebSocket `/socket.io/`
