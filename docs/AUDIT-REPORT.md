# VisionTracker — Complete Team Audit & Contribution Report
**Course:** Back End Engineering (24CAI0303)  
**University:** Chitkara University  
**Project:** VisionTracker (AI-Powered Campus Lost & Found System)

This audit report maps every page, component, route, controller, middleware, and service across Phase 1, Phase 2, and Final Enhancements to the three team members (**Ishpreet Singh**, **Gurroop Singh**, and **Himanshu Bansal**) so that every module in the live system has clear ownership and complete team understanding.

---

## 1. Ishpreet Singh (`@ishpreet7226`)

**Role Focus:** UI Foundation, Layout & Navigation, Multi-Angle Upload UI, Admin Portal UI, Logging/Rate Limiting & Container Deployment

### Modules & Pages Owned
- **Project Setup & Documentation:**
  - `README.md`, `documentation/README.md`, `docs/ARCHITECTURE.md`, `docs/PHASE-1.md`, `.gitignore`
  - `backend/package.json`, `backend/.env.example`, `backend/.gitignore`
- **Frontend Foundation & Pages:**
  - `frontend/package.json`, `frontend/vite.config.js`, `frontend/index.html`, `frontend/src/main.jsx`, `frontend/src/index.css`
  - `frontend/src/pages/LandingPage.jsx` — Public hero, workflow steps, features, CTA
  - `frontend/src/pages/NotFoundPage.jsx` — 404 fallback page
  - `frontend/src/pages/EditItemPage.jsx` — Edit report page (`existingImageUrls` keep/remove + new angle uploads + `mobileNo`)
  - `frontend/src/pages/AdminPortalPage.jsx` — Admin Portal UI (Stats overview, All/Lost/Found/Flagged moderation tabs, Users CRUD list/add/edit/role/delete, AI Matches review)
- **Frontend Components:**
  - `frontend/src/components/AnglePhotoPicker.jsx` — Reusable up-to-4-angle photo picker with live previews and duplicate/limit guards
  - `frontend/src/components/AdminRoute.jsx` — Role-based route guard (`role === "admin"`)
  - `frontend/src/components/Spinner.jsx`, `frontend/src/components/Toast.jsx` (including clickable notification actions)
- **Backend Operations & Deployment:**
  - `backend/src/middleware/uploadMiddleware.js` — Multer storage, MIME filtering, up to 4 angle images (`uploadItemImages`, `handleUploadError`)
  - `backend/src/middleware/rateLimitMiddleware.js` — `apiLimiter` and `authLimiter`
  - `backend/src/utils/logger.js` — Winston structured logger
  - `docker-compose.yml`, `backend/Dockerfile`, `frontend/Dockerfile`, `frontend/nginx.conf`, `ai-service/Dockerfile`

---

## 2. Himanshu Bansal (`@Himanshu-bansal07`)

**Role Focus:** Backend REST API, Database Schemas, Admin & Moderation APIs, Advanced Search, Verification/Flagging, Redis Caching & API Testing

### Modules & Pages Owned
- **Backend Models & Core Server:**
  - `backend/src/server.js` — Express + HTTP server bootstrap, CORS, EJS `/admin` diagnostics, static `/uploads`, route mounting
  - `backend/src/models/User.js` — User schema, `bcryptjs` pre-save hook, `comparePassword`, OTP fields
  - `backend/src/models/Item.js` — Item schema, `imageUrls[]`, validated `mobileNo`, `verifiedRecovered`, `flags[]`, indexes
  - `backend/src/models/Match.js` — Match schema, unique compound `(lostItem, foundItem)` index
- **Controllers, Routes & Middleware:**
  - `backend/src/controllers/itemController.js` — `getItems` (user/admin scoped + keywords/category/location/status/date-range filters + Redis caching), `getMyItems`, `getItemById` (privacy guard), `reportLostItem`, `reportFoundItem`, `updateItem`, `deleteItem`, `verifyItemRecovery`, `flagItemListing`
  - `backend/src/controllers/matchController.js` — `getMatches`, `acceptMatch`, `rejectMatch`
  - `backend/src/controllers/adminController.js` — `getAdminStats`, `getAllItemsAdmin`, `dismissItemFlagsAdmin`, `getAllUsersAdmin`, `createUserAdmin`, `updateUserAdmin`, `updateUserRoleAdmin`, `deleteUserAdmin`, `getAllMatchesAdmin`
  - `backend/src/routes/itemRoutes.js`, `backend/src/routes/adminRoutes.js`
  - `backend/src/middleware/errorMiddleware.js`, `backend/src/config/redis.js`, `backend/src/utils/seedAdmin.js`
- **Frontend Item Pages & Services:**
  - `frontend/src/pages/DashboardPage.jsx` — User stats, recent reports, live AI Matches panel (`Accept`/`Reject`)
  - `frontend/src/pages/ItemsListPage.jsx` — Lost & Found feeds with Advanced Search & Filters (keywords, location, category, status, date range, sort)
  - `frontend/src/pages/ItemDetailPage.jsx` — Full details, multi-angle gallery, `tel:` contact link, `Verify Item Recovered`, `Report Fake / Duplicate`, Edit/Delete actions
  - `frontend/src/pages/ReportLostPage.jsx`, `frontend/src/pages/ReportFoundPage.jsx`, `frontend/src/pages/ProfilePage.jsx`
  - `frontend/src/components/ItemCard.jsx`, `frontend/src/utils/itemValidation.js`
  - `frontend/src/services/itemService.js`, `frontend/src/services/adminService.js`
- **Testing & API Docs:**
  - `docs/API.md`, `docs/VisionTracker.postman_collection.json`, `TESTING.md`, `backend/e2e_test.mjs`

---

## 3. Gurroop Singh (`@gurroopsingh`)

**Role Focus:** Authentication + Email OTP Flow, AI Visual Matching Microservice, Metadata Fusion, Real-Time Socket.IO Notifications & Routing

### Modules & Pages Owned
- **Authentication & Email Verification:**
  - `backend/src/controllers/authController.js` — `register`, `verifyOtp`, `resendOtp`, `login`, `getMe`
  - `backend/src/routes/authRoutes.js`, `backend/src/middleware/authMiddleware.js` (`protect`, `adminOnly`), `backend/src/utils/generateToken.js`
  - `backend/src/utils/emailService.js` — Nodemailer SMTP transport, cryptographic 6-digit `generateOtp`, SHA-256 `hashOtp` / `timingSafeEqual`, `sendOtpEmail` (`signup`/`login`), `sendWelcomeEmail`
  - `frontend/src/pages/LoginPage.jsx`, `frontend/src/pages/RegisterPage.jsx`, `frontend/src/components/OtpVerificationForm.jsx`
  - `frontend/src/context/AuthContext.jsx`, `frontend/src/services/api.js`, `frontend/src/services/authService.js`
- **Routing & Dashboard Shell:**
  - `frontend/src/App.jsx` — Route tree (public, `ProtectedRoute`, `AdminRoute`, nested `DashboardLayout`)
  - `frontend/src/components/ProtectedRoute.jsx`, `frontend/src/layouts/DashboardLayout.jsx` (sidebar navigation, live Socket.IO toast listener → click-to-navigate to matched item)
- **AI Microservice & Matching Engine:**
  - `ai-service/main.py`, `ai-service/run.py`, `ai-service/requirements.txt` — FastAPI service loading `openai/clip-vit-base-patch32`, EXIF orientation normalization, 8-view batched CLIP embeddings (`/embed`, `/match`, `/match-batch`), `compare_view_embeddings`
  - `backend/src/services/aiService.js` — Node client for `/embed` & `/match` + JS `compareViewEmbeddings`
  - `backend/src/services/matchService.js` — Bidirectional (`lost ↔ found`) all-pairs multi-angle visual scan + metadata score fusion (`category`, `brand`, `color`, `location`)
- **Real-Time Events, Persistent Notifications, DB Fallback & Orchestration:**
  - `backend/src/models/Notification.js`, `backend/src/utils/notificationService.js`, `backend/src/controllers/notificationController.js`, `backend/src/routes/notificationRoutes.js` — Persistent MongoDB notification history with partial-unique `dedupeKey` and user-scoped read/read-all APIs
  - `frontend/src/components/NotificationBell.jsx`, `frontend/src/services/notificationService.js` — Navbar notification bell with unread badge, responsive dropdown, mark read / read-all, and click-to-navigate
  - `backend/src/config/socket.js`, `frontend/src/context/SocketContext.jsx`
  - `backend/src/config/db.js` — MongoDB connection + automatic `MongoMemoryServer` fallback + `seedAdmin()`
  - `k8s/*.yaml`, `docs/CLO-MAPPING.md`, `docs/VIVA-GUIDE*.md`

---

## Coverage Verification

Every page in `frontend/src/pages/`, every reusable component in `frontend/src/components/`, every controller/route/service/middleware in `backend/src/`, and all files in `ai-service/` are explicitly assigned above with zero unattended features.
