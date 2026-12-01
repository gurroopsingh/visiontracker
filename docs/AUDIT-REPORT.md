# VisionTracker — Complete Team Audit & Contribution Report
**Course:** Back End Engineering (24CAI0303)  
**University:** Chitkara University  
**Project:** VisionTracker (AI-Powered Campus Lost & Found System)

This audit report documents the consolidated, full-project contributions of each team member verified directly against the Git commit history (`30a4bd8` through `4252adb`). Where multiple members contributed to the same module or file, their respective implementations and enhancements are explicitly acknowledged.

---

## 1. Gurroop Singh (`@gurroopsingh`)

**Role Focus:** Authentication Frontend, Protected Routing, Initial AI Matching Integration & Fixes, Socket.IO Real-Time System, MongoDB Fallback, Admin Portal & User Management, Persistent Notification Bell & Documentation

### Core Contributions & Commit Evidence
- **Authentication Frontend, Context & Protected Routing:**
  - Built `LoginPage.jsx`, `RegisterPage.jsx`, `Spinner.jsx`, `Toast.jsx` (`5c2129d`).
  - Implemented global `AuthContext.jsx`, Axios client `api.js` (JWT request interceptor & error normalization), and `authService.js` (`3ae5e24`).
  - Configured `App.jsx` nested routing, `ProtectedRoute.jsx`, and `DashboardLayout.jsx` (`46c4e39`).
- **MongoDB In-Memory Fallback & UI Refinement:**
  - Added automatic `MongoMemoryServer` fallback in `backend/src/config/db.js` and refined the delete modal in `ItemDetailPage.jsx` (`5cb50bc`).
  - Added lockfiles, frontend assets (`fe43f09`), and documentation/screenshots (`c5ffc6d`, `775aa8f`).
- **AI Matching Integration & Socket.IO Real-Time Delivery:**
  - Fixed cross-user matching, deduplicated match upsert, and CLIP inference pipeline in `aiService.js` and `matchService.js` (`6e6d05e`).
  - Implemented end-to-end Socket.IO real-time notification delivery in `backend/src/config/socket.js`, `SocketContext.jsx`, `nginx.conf`, and `vite.config.js` (`df1fbb0`).
  - Updated dependencies/gitignore (`7a1579c`) and performed README/frontend accuracy polish (`a78108b`).
- **Admin Portal & Complete User Management:**
  - Built `adminController.js`, `adminRoutes.js`, `seedAdmin.js`, `AdminRoute.jsx`, `adminService.js`, and `AdminPortalPage.jsx` with user list, search, Add/Edit/Delete user, role toggling, flagged-item moderation, and `adminOnly` middleware (`0a39e78`).
- **Persistent Notification Bell & Documentation Alignment:**
  - Built `Notification.js`, `notificationService.js` (backend & frontend), `notificationController.js`, `notificationRoutes.js`, and `NotificationBell.jsx`, and wired persistent real-time notifications across `DashboardLayout.jsx`, `matchService.js`, `matchController.js`, `itemController.js`, and `adminController.js` (`4252adb`).

---

## 2. Himanshu Bansal (`@Himanshu-bansal07`)

**Role Focus:** Core Express Backend, MongoDB Schemas, Item APIs & Forms, Match Accept/Reject APIs, Redis Caching, Postman & E2E Testing, Email OTP Authentication & Welcome Emails

### Core Contributions & Commit Evidence
- **Core Express Backend & Mongoose Schemas:**
  - Initialized Express REST API, `db.js`, `authMiddleware.js` (`protect`), `errorMiddleware.js`, and `generateToken.js` (`669a905`).
  - Designed `User.js` (`bcryptjs` password hashing) and `Item.js` schemas (`e6342df`).
  - Connected `authController.js`, `itemController.js`, `authRoutes.js`, and `itemRoutes.js` (`32ed040`).
- **Lost & Found Item Interfaces & Forms:**
  - Built `ItemCard.jsx`, `DashboardPage.jsx`, `ItemDetailPage.jsx`, `ItemsListPage.jsx`, `ProfilePage.jsx`, and `itemService.js` (`23ff079`).
  - Built controlled `ReportLostPage.jsx` and `ReportFoundPage.jsx` forms (`975239c`).
- **Match Accept/Reject APIs, Redis & E2E Testing:**
  - Implemented `matchController.js` (`GET /matches`, `PATCH /accept`, `PATCH /reject`) and `Match.js` with unique `(lostItem, foundItem)` index (`1577688`).
  - Built the Docker & local end-to-end test suites (`e2e_test_docker.mjs`, `e2e_test.mjs`), `download_test_images.py`, and CLIP test fixtures (`5fac547`).
- **Email OTP Authentication & Welcome Emails:**
  - Implemented `emailService.js` (Nodemailer SMTP, cryptographic 6-digit OTP, SHA-256 `timingSafeEqual`, Welcome Email), `User.js` OTP fields, `authController.js` (`register`, `verifyOtp`, `resendOtp`, `login`), `authRoutes.js`, `isVerified` gate in `authMiddleware.js`, `OtpVerificationForm.jsx`, and OTP integration in `LoginPage.jsx` and `RegisterPage.jsx` (`3cbc2ed`).

---

## 3. Ishpreet Singh (`@ishpreet7226`)

**Role Focus:** React/Vite Foundation, UI Design, Multer Uploads, Logging, Rate Limiting, Pagination, Docker, Kubernetes, Advanced CLIP Matching, Filters, Recovery Verification & Item Reporting

### Core Contributions & Commit Evidence
- **Project Initialization, React/Vite Foundation & UI Design:**
  - Initialized repository structure, `.gitignore`, `backend/package.json`, `.env.example`, and initial `docs/` (`30a4bd8`).
  - Set up React 19 + Vite (`9b49f9b`), Tailwind CSS design system (`31093bb`), and `LandingPage.jsx` + `NotFoundPage.jsx` (`adb9224`).
- **Backend Operations, Multer Uploads, Docker & Kubernetes:**
  - Implemented Winston `logger.js`, `rateLimitMiddleware.js`, pagination, `/api/items/my`, and EJS `/admin` diagnostics (`a3d8394`).
  - Configured Multer `uploadMiddleware.js` for image uploads, plus `docker-compose.yml`, Dockerfiles, Nginx, and Kubernetes manifests (`f48397e`, `b25900c`, `02d74b4`).
- **Advanced Multi-Angle CLIP Matching, Filters, Verification & Reporting:**
  - Upgraded `ai-service/main.py` (EXIF orientation, 8-view CLIP embeddings, `compare_view_embeddings`), `aiService.js`, and `matchService.js` (bidirectional `lost ↔ found` + category/brand/color/location metadata fusion) (`e582cb1`).
  - Added multi-angle `AnglePhotoPicker.jsx`, `itemValidation.js` (`mobileNo`), `EditItemPage.jsx`, advanced search/filters (`location`, `startDate`, `endDate`, `status`, `sort`) in `ItemsListPage.jsx` & `itemController.js`, recovery verification (`PATCH /verify-recovery`), fake/duplicate flagging (`POST /flag`), clickable `Toast.jsx` navigation, and documentation updates (`e582cb1`).

---

## Shared Module Collaboration

Several core files were built and enhanced collaboratively across multiple commits:
- **`backend/src/controllers/itemController.js` & `itemRoutes.js`:** Initial CRUD by Himanshu Bansal (`32ed040`), pagination & `/my` by Ishpreet Singh (`a3d8394`), advanced filters, recovery verification & flagging by Ishpreet Singh (`e582cb1`), and notification triggers by Gurroop Singh (`4252adb`).
- **`backend/src/services/matchService.js`:** Cross-user matching & dedup fixes by Gurroop Singh (`6e6d05e`), bidirectional multi-angle & metadata fusion by Ishpreet Singh (`e582cb1`), and persistent notification integration by Gurroop Singh (`4252adb`).
- **`backend/src/middleware/authMiddleware.js`:** Initial JWT `protect` by Himanshu Bansal (`669a905`), `isVerified` OTP gate by Himanshu Bansal (`3cbc2ed`), and `adminOnly` by Gurroop Singh (`0a39e78`).
- **`frontend/src/layouts/DashboardLayout.jsx`:** Initial layout & routing by Gurroop Singh (`46c4e39`), Admin Portal nav & badge (`0a39e78`), clickable toast navigation by Ishpreet Singh (`e582cb1`), and `NotificationBell` integration by Gurroop Singh (`4252adb`).
