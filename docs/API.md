# VisionTracker — REST API Reference

**Base URL (Local Dev):** `http://localhost:5000/api` (or `https://<your-deployed-host>/api` in production)

All JSON error responses follow:
```json
{
  "success": false,
  "message": "Human-readable error description"
}
```

---

## 1. Health Check

| Method | Endpoint | Auth | Description |
|--------|----------|------|-------------|
| `GET` | `/api/health` | None | API liveness & uptime check |

**Response (`200`):**
```json
{
  "success": true,
  "message": "VisionTracker API is running.",
  "timestamp": "2026-12-02T06:00:00.000Z",
  "uptime": 120.4
}
```

---

## 2. Authentication & Email OTP (`/api/auth`)

### `POST /api/auth/register`
Creates an unverified user account, hashes password with `bcryptjs`, and sends a 6-digit signup OTP via SMTP (or dev log preview when SMTP is unconfigured).

**Request Body:**
```json
{
  "name": "Gurroop Singh",
  "email": "gurroop@chitkara.edu.in",
  "password": "secure123"
}
```
**Success (`201`):**
```json
{
  "success": true,
  "requiresVerification": true,
  "message": "Verification OTP sent to gurroop@chitkara.edu.in.",
  "email": "gurroop@chitkara.edu.in",
  "deliveredVia": "smtp"
}
```
**Errors:** `400` (validation / email already verified), `429` (30s resend cooldown), `502` (SMTP delivery failed).

---

### `POST /api/auth/login`
Validates credentials and sends a 6-digit Sign-In OTP to verified accounts (reusing an active OTP within the 30s cooldown window). The seeded local placeholder admin (`admin@visiontracker.edu.in`) signs in directly with password only.

**Request Body:**
```json
{
  "email": "gurroop@chitkara.edu.in",
  "password": "secure123"
}
```
**Success (`200` — OTP required):**
```json
{
  "success": true,
  "requiresOtp": true,
  "requiresVerification": false,
  "cooldownRemainingSec": 30,
  "email": "gurroop@chitkara.edu.in",
  "deliveredVia": "smtp",
  "message": "Sign-in OTP sent to gurroop@chitkara.edu.in."
}
```
**Errors:** `400`, `401` (invalid credentials), `502` (SMTP error).

---

### `POST /api/auth/verify-otp`
Verifies the 6-digit OTP (SHA-256 hashed, timing-safe check, max 5 attempts, 10-minute TTL). Marks newly registered users `isVerified: true`, dispatches a **Welcome Email** asynchronously, and returns a JWT.

**Request Body:**
```json
{
  "email": "gurroop@chitkara.edu.in",
  "otp": "482910"
}
```
**Success (`200`):**
```json
{
  "success": true,
  "token": "<JWT>",
  "user": {
    "id": "...",
    "name": "Gurroop Singh",
    "email": "gurroop@chitkara.edu.in",
    "role": "student"
  }
}
```
**Errors:** `400` (invalid/expired OTP), `404` (user not found), `429` (too many failed attempts).

---

### `POST /api/auth/resend-otp`
Resends a fresh signup or sign-in OTP after the 30-second cooldown expires.

**Request Body:** `{ "email": "gurroop@chitkara.edu.in" }`  
**Success (`200`):** `{ "success": true, "message": "A new OTP has been sent...", "email": "...", "deliveredVia": "smtp" }`  
**Errors:** `400`, `404`, `429` (cooldown active), `502`.

---

### `GET /api/auth/me`
Returns the authenticated user's profile (`protect` middleware verifies JWT and `isVerified`).

**Headers:** `Authorization: Bearer <JWT>`  
**Success (`200`):** `{ "success": true, "user": { "id": "...", "name": "...", "email": "...", "role": "student", "createdAt": "..." } }`

---

## 3. Items (`/api/items`) — All Protected (`Authorization: Bearer <JWT>`)

### `GET /api/items`
Lists items scoped by role:
- **Students:** only items reported by `req.user._id` (privacy-scoped).
- **Admins:** all campus items.

**Query Parameters:**
| Param | Description |
|-------|-------------|
| `type` | `lost` \| `found` |
| `category` | Category name (e.g., `Electronics`, `Bags & Luggage`) |
| `status` | `active` \| `resolved` \| `closed` |
| `location` | Case-insensitive partial location match |
| `startDate` | Inclusive lower bound on `date` (`YYYY-MM-DD`) |
| `endDate` | Inclusive upper bound on `date` (`YYYY-MM-DD`) |
| `search` | Keyword match across `title`, `description`, `location`, `brand`, `color` |
| `sort` | `createdAt`, `-createdAt`, `date`, `-date`, `title`, `category`, `status` |
| `page` / `limit` | Pagination (`default: page=1, limit=12, max=50`) |

**Success (`200`):** `{ "success": true, "count": 4, "total": 4, "page": 1, "pages": 1, "items": [...] }`

---

### `GET /api/items/my`
Returns items reported by the currently authenticated user (`type`, `status`, `page`, `limit`, `sort`).

---

### `GET /api/items/:id`
Returns a single item if the requester is the item owner, an `admin`, or a lost-item owner with a non-rejected AI `Match` referencing this found item.

**Errors:** `403` (unauthorized viewer), `404` (not found).

---

### `POST /api/items/lost` & `POST /api/items/found`
Create a lost or found report (`multipart/form-data` or JSON). Supports up to **4 angle photos** (`images` field, or legacy `image`, JPEG/PNG/WebP ≤ 10 MB) and triggers **bidirectional** async AI match scanning (`runMatchSearch`).

**Form Fields:**
- `title` (required), `description` (required), `category` (required), `location` (required), `date` (required)
- `mobileNo` (optional, validated 7–15 digits)
- `brand`, `color`, `additionalDetails` (optional)
- `images` (optional, up to 4 files)

**Success (`201`):** `{ "success": true, "item": { ... } }`

---

### `PUT /api/items/:id`
Updates an item (owner or `admin` only). Supports `existingImageUrls` (JSON array of retained URLs) + new `images` files (capped at 4 total). Re-runs AI matching if new photos are uploaded on an active item.

---

### `DELETE /api/items/:id`
Deletes an item (owner or `admin` only) and cascades deletion of related `Match` records.

---

### `PATCH /api/items/:id/verify-recovery`
Marks an item as recovered and verified (`verifiedRecovered: true`, `verifiedRecoveredAt`, `verifiedRecoveredBy`, `status: "resolved"`). Accessible by the item owner, an AI-matched lost-item owner (also accepts their pending match), or an `admin`.

**Success (`200`):** `{ "success": true, "message": "Item marked as recovered and verified.", "item": { ... } }`

---

### `POST /api/items/:id/flag`
Allows an authorized non-owner viewer (e.g., matched user or `admin`) to report a fake, duplicate, or spam listing for admin review (1 report per user per item).

**Request Body:**
```json
{
  "reason": "duplicate",
  "details": "Duplicate report of the same bag posted earlier."
}
```
- `reason`: `"fake"` | `"duplicate"` | `"spam"` | `"other"`  
**Success (`201`):** `{ "success": true, "message": "Listing reported for admin review.", "item": { ... } }`

---

## 4. AI Matches (`/api/items/matches`) — Protected

| Method | Endpoint | Description |
|--------|----------|-------------|
| `GET` | `/api/items/matches` | List AI matches for the logged-in user's lost items |
| `PATCH` | `/api/items/matches/:id/accept` | Accept a match (lost-item owner or admin; notifies found-item owner) |
| `PATCH` | `/api/items/matches/:id/reject` | Reject a match (lost-item owner or admin; notifies found-item owner) |

---

## 5. Notifications (`/api/notifications`) — Protected

| Method | Endpoint | Description |
|--------|----------|-------------|
| `GET` | `/api/notifications` | List current user's persistent notifications (`?limit=30`) and `unreadCount` |
| `PATCH` | `/api/notifications/:id/read` | Mark a single notification as read (owner only) |
| `PATCH` | `/api/notifications/read-all` | Mark all unread notifications as read for current user |

---

## 5. Admin Portal (`/api/admin`) — Protected (`protect` + `adminOnly`)

| Method | Endpoint | Description |
|--------|----------|-------------|
| `GET` | `/api/admin/stats` | System counts (users, items, flagged, verified recoveries, matches) |
| `GET` | `/api/admin/items` | All items across campus (`type`, `status`, `category`, `location`, `startDate`, `endDate`, `flagged`, `search`, `page`, `limit`) |
| `PATCH` | `/api/admin/items/:id/dismiss-flags` | Clear flags on a reviewed item |
| `GET` | `/api/admin/users` | List all users with per-user `reportCount` |
| `POST` | `/api/admin/users` | Create a new user (`name`, `email`, `password`, `role`, `isVerified`) |
| `PUT` | `/api/admin/users/:id` | Update user (`name`, `email`, `role`, `isVerified`, optional `password`) |
| `PATCH` | `/api/admin/users/:id/role` | Toggle user role (`student` \| `admin`) |
| `DELETE` | `/api/admin/users/:id` | Delete user + cascade items, matches & caches |
| `GET` | `/api/admin/matches` | List all AI matches across campus |

---

## 6. AI Microservice (`http://localhost:8000`)

| Method | Endpoint | Description |
|--------|----------|-------------|
| `GET` | `/health` | Readiness probe (`status`, `model`, `threshold`, `device`) |
| `POST` | `/embed` | Returns 8-view L2-normalized CLIP embeddings (`embedding` + `view_embeddings`) |
| `POST` | `/match` | Multi-view comparison of two uploaded images (`image_a`, `image_b`) |
| `POST` | `/match-batch` | Multi-view comparison of one `query_image` against multiple `candidate_images` |
