# PRE-HOSTING FULL SYSTEM AUDIT REPORT — LearningHub LMS

**Project:** Eco Friendly Tech Solutions – LearningHub LMS  
**Audit Date:** 2026-11-28  
**Production Readiness Status:** **PARTIALLY VERIFIED** *(All code-level fixes, 8 backend unit/integration test suites [32/32 tests], and the Vite production build passed; live MongoDB Atlas, local MongoDB/Socket.IO TCP loopback suites, live Cloudflare R2, and Playwright browser E2E tests could not execute inside the network/socket-restricted sandbox and must be run locally before deploying to Render).*

---

## 1. Project Architecture Inspected

- **Frontend:** React 18 + Vite 5 + Tailwind CSS + Recharts + Socket.IO Client (`client/src/`)
  - Portals: Admin (`client/src/pages/admin/*`), Trainer (`client/src/pages/trainer/*`), Student (`client/src/pages/student/*`), Shared (`client/src/pages/shared/*`), Landing (`client/src/pages/landing/*`).
  - API & Media Client: `client/src/services/api.js`, `client/src/socket/socket.js`, `client/vite.config.js`.
- **Backend:** Node.js (ESM) + Express 4 + Mongoose 8 + Socket.IO 4 + Multer + Zod (`server/`)
  - Entry & App: `server/server.js`, `server/app.js`, `server/config/env.js`, `server/config/db.js`.
  - Models: `User.js`, `Course.js` (`Course`, `Team`), `Learning.js` (`Video`, `Quiz`, `QuizAttempt`, `VideoProgress`, `StudyMaterial`, `Certificate`, `Assignment`, `AssignmentSubmission`), `Comms.js` (`LiveClass`, `Attendance`, `Conversation`, `Message`, `Notification`, `ActivityLog`).
  - Routes: `auth.js`, `profile.js`, `adminAccounts.js`, `adminOrg.js`, `adminMonitor.js`, `videos.js`, `quizzes.js`, `trainer.js`, `student.js`, `materials.js`, `assignments.js`, `live.js`, `chat.js`, `notifications.js`, `certificates.js`, `storage.js`, `enquiries.js`.
  - Services: `r2.js`, `storage.js`, `access.js`, `learning.js`, `metrics.js`, `reports.js`, `attendance.js`, `chat.js`, `trainerDeletion.js`, `quizJob.js`, `googleSheets.js`, `gemini.js`, `certificatePdf.js`, `notify.js`, `activity.js`, `realtime.js`.

---

## 2. Bugs Identified & Fixed

| # | Severity | Module / File | Issue Identified | Fix Applied |
|---|---|---|---|---|
| 1 | **Critical** | `.env.example` (root) | Real `GEMINI_API_KEY`, `R2_ACCOUNT_ID`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`, and `ADMIN_PASSWORD` were committed in root `.env.example`. | Sanitized `.env.example` to placeholders only and added Google Sheets placeholder keys; updated `server/.env.example`. |
| 2 | **High** | `server/services/r2.js` | `getEndpointUrl()` only stripped trailing slashes, causing `R2_ENDPOINT` values with `/<bucket>` appended to double-prefix the bucket name in signed URLs. | Normalized `getEndpointUrl()` via `new URL(trimmed).origin` and added unit test in `tests/r2_storage_unit.test.js`. |
| 3 | **High** | `server/services/r2.js` | `r2GetCors()` treated `HTTP 403 AccessDenied` (missing `GetBucketCORS` admin token scope) as a failure (`ok: false`). | Updated `r2GetCors()` to return `{ ok: true, configured: 'unknown', status: 403, permissionDenied: true }` without marking R2 unhealthy. |
| 4 | **High** | `server/routes/adminMonitor.js` | Admin dashboard (`GET /api/admin/dashboard`), quiz filter (`GET /api/admin/quizzes`), and quiz stats (`GET /api/admin/quizzes/stats`) queried single `trainer` instead of `trainers[]`, missing co-trainers on multi-trainer courses. | Updated queries to use `courseQueryForTrainer()` / `courseTrainerIds()` and `{ $or: [{ trainer: { $ne: null } }, { 'trainers.0': { $exists: true } }] }`. |
| 5 | **High** | `server/services/reports.js` | `REPORTS.trainers`, `REPORTS.courses`, and `REPORTS.quizzesAssignments` queried single `trainer` field, omitting co-trainer courses. | Updated to use `courseQueryForTrainer()`, `courseTrainerList()`, and `courseTrainerIds()`. |
| 6 | **Medium** | `server/services/chat.js` | `resolvePair()` queried `{ trainer: trainerId }` instead of `courseQueryForTrainer(trainerId)`, failing to resolve course-scoped chats for co-trainers. | Updated `resolvePair()` to use `courseQueryForTrainer(trainerId)`. |
| 7 | **Medium** | `server/routes/videos.js` | `streamRouter.get('/:id/stream')` checked `String(v.trainer) !== String(req.user._id)`, blocking co-trainers from streaming course videos. | Updated to `await assertTrainerOwnsCourse(req.user._id, v.course)`. |
| 8 | **Medium** | `server/routes/materials.js` | `DELETE /api/materials/:id` only allowed `trainer` role, blocking `admin` cleanup. | Allowed `requireRole('trainer', 'admin')` while keeping `assertTrainerOwnsCourse` for trainers. |
| 9 | **Medium** | `server/routes/assignments.js` | `POST /api/trainer/assignments` persisted reference files before `Assignment` creation (landing in `general/`); `DELETE` skipped `s.history` files; draft resubmissions didn't clean up replaced draft files. | Pre-instantiated `Assignment` ID before `persistFile`, added `s.history` file deletion, and cleaned up replaced draft files. |
| 10 | **Low** | `server/services/storage.js`, `adminOrg.js`, `profile.js` | Replacing a course cover image or user avatar left old public images in R2. | Added `deletePublicImage()` and wired cleanup after saving new images. |
| 11 | **Medium** | `server/config/env.js` | `corsOrigins()` only read `CLIENT_URL || FRONTEND_URL` instead of merging both. | Merged and deduplicated both `CLIENT_URL` and `FRONTEND_URL` in `corsOrigins()`. |
| 12 | **Feature** | `server/routes/enquiries.js`, `server/services/googleSheets.js`, `CourseInquiryModal.jsx` | Landing-page enrollment modal only switched local state without saving to Google Sheets. | Added Google Sheets-only `POST /api/enquiries` using `appendEnrollmentToSheet()`, Zod validation, 3-min duplicate protection (`409`), and frontend loading/error/retry states (no email sending). |

---

## 3. Verification & Test Matrix

| Test / Verification | Expected Result | Actual Result | Status |
|---|---|---|---|
| `tests/atlas_r2_audit.test.js` | All 17 Mongoose models, JWT, CORS, `r2GetCors` 403 handling, `assertConfig` pass | 5/5 tests passed | **PASS** |
| `tests/r2_storage_unit.test.js` | Key hierarchy, presign, endpoint normalization, mocked PUT/HEAD/GET/DELETE pass | 6/6 tests passed | **PASS** |
| `tests/google_sheets_enquiry.test.js` | Credential load, 400 validation, 201 append (`Status = New`), 502 error, 401 auth, 409 dedup | 6/6 tests passed | **PASS** |
| `tests/trainer_safe_deletion.test.js` | Trainer deletion preserves R2 files, courses, submissions, progress | Passed | **PASS** |
| `tests/multi_trainer_course.test.js` | Up to 3 trainers per course, access & student aggregation | Passed | **PASS** |
| `tests/certificate_pdf_unit.test.js` | Certificate PDF generation | Passed | **PASS** |
| `tests/xlsx_unit.test.js` | XLSX report export generation | Passed | **PASS** |
| `tests/weekly_gemini.test.js` | Weekly quiz generation helpers | Passed | **PASS** |
| `client` Vite production build (`npm run build`) | Clean production bundle in `client/dist/` | `vite build` succeeded (2321 modules) | **PASS** |
| `tests/verify_atlas_r2_live.mjs` | Live MongoDB Atlas CRUD + live R2 PUT/HEAD/GET/DELETE | `querySrv ETIMEOUT` in sandbox (no outbound network) | **BLOCKED** |
| DB/Socket Jest suites (`audit_new`, `engagement`, `learning`, `certificates_workflow`, `admin_reports`, `admin_video_preview`, `audit_functional_sandbox`, `slice1`) | Full Supertest + MongoDB + Socket.IO tests | `connect EACCES 127.0.0.1:27017` in sandbox (loopback TCP blocked) | **BLOCKED** |
| Playwright browser E2E (`e2e/browser_smoke.py`) | Live multi-viewport browser interaction across all 3 portals | Requires running local servers outside sandbox | **BLOCKED** |

**Summary Counts:**
- **Sandbox-executable Jest suites run:** 8 suites passed (32/32 tests passed), 0 failed.
- **Frontend production build:** 1 passed (`vite build`).
- **Blocked by sandbox network/loopback restrictions:** Live Atlas + R2 script, 9 MongoDB/Supertest/Socket.IO suites, and browser E2E.
- **Bugs fixed:** 12 (1 critical security, 4 high, 6 medium, 1 low).

---

## 4. Remaining External & Pre-Hosting Checks (Run Locally Outside Sandbox)

Run these commands in your local terminal (outside the sandbox) before pushing to GitHub and deploying to Render:

1. **Verify Live MongoDB Atlas + Cloudflare R2:**
   ```powershell
   cd server
   node tests/verify_atlas_r2_live.mjs
   ```
2. **Run Full Backend Integration + Socket.IO Suite (requires local MongoDB on `127.0.0.1:27017` or `TEST_MONGODB_URI`):**
   ```powershell
   cd server
   npm test
   ```
3. **Run Browser E2E Smoke Test (with `npm run dev` running in `server` and `client`):**
   ```powershell
   python e2e/browser_smoke.py
   ```
4. **Post-Render Deployment Checklist:**
   - Set `NODE_ENV=production`, `MONGODB_URI`, strong `JWT_SECRET` (≥ 32 chars), `CLIENT_URL`, `FRONTEND_URL`, `R2_*`, `GEMINI_API_KEY`, and `GOOGLE_*` in Render environment variables.
   - Update Cloudflare R2 bucket CORS policy in the Cloudflare Dashboard with your actual Render frontend URL (`AllowedOrigins`, methods `GET, PUT, POST, DELETE, HEAD`, `AllowedHeaders: *`, `ExposeHeaders: ETag`, `MaxAgeSeconds: 3600`).
   - Rotate `R2_ACCESS_KEY_ID` / `R2_SECRET_ACCESS_KEY` / `GEMINI_API_KEY` if the old `.env.example` was ever pushed to GitHub.


---

## 5. Sakthiganesh Special Upload Permission & Permanent File Retention

### Root Causes Identified
1. Trainer upload pages ([Videos.jsx](file:///c:/Users/acer/Downloads/eco-friendly-tech-lms-redesign-v2/client/src/pages/trainer/Videos.jsx) and [Materials.jsx](file:///c:/Users/acer/Downloads/eco-friendly-tech-lms-redesign-v2/client/src/pages/trainer/Materials.jsx)) disabled their upload buttons when `GET /api/trainer/courses` returned `[]` (no assigned courses/team).
2. Backend routes `POST /api/trainer/videos`, `POST /api/materials`, and `POST /api/storage/multipart/init` enforced `assertTrainerOwnsCourse()`, returning `403` when the trainer had no course/team assignment.
3. `DOC_EXT` / `DOC_MIMES` in [upload.js](file:///c:/Users/acer/Downloads/eco-friendly-tech-lms-redesign-v2/server/middleware/upload.js) did not allow `.zip` learning materials.
4. `PATCH /api/admin/courses/:id` in [adminOrg.js](file:///c:/Users/acer/Downloads/eco-friendly-tech-lms-redesign-v2/server/routes/adminOrg.js) only called `reassignCourseContent()` when `ch.removed` was non-empty, missing courses whose previous trainer had already been deleted.

### Changes Implemented
- **`User` Schema (`server/models/User.js`)**: Added `canUploadWithoutTeam: { type: Boolean, default: false }`.
- **Startup Permission Backfill (`server/utils/ensureAdmin.js`)**: Added `ensureSpecialTrainerPermissions()` (runs on startup via `ensureAdmin()`), setting `canUploadWithoutTeam: true` on the existing Sakthiganesh trainer account by DB `_id` without elevating role to `admin`.
- **Backend Authorization (`server/services/access.js`, `trainer.js`, `videos.js`, `materials.js`, `storage.js`)**:
  - Added `assertTrainerCanUploadToCourse(user, courseId)` checking `user.canUploadWithoutTeam === true` (never display name at runtime).
  - Updated `GET /api/trainer/courses`, `GET/POST/PATCH/DELETE /api/trainer/videos`, `GET/POST/PATCH/DELETE /api/materials`, `GET /api/videos/:id/stream`, `GET /api/materials/:id/file`, and `/api/storage/multipart/*` to honor `canUploadWithoutTeam` while keeping strict course-ownership checks for all other trainers.
  - Added `.zip` support to `DOC_EXT` and `DOC_MIMES` in `server/middleware/upload.js` and `Materials.jsx`.
- **Frontend (`client/src/pages/trainer/Videos.jsx`, `client/src/pages/trainer/Materials.jsx`)**: Enabled upload buttons when `user?.canUploadWithoutTeam` is true without changing the existing UI layout.
- **Trainer Deletion Retention & Later Reassignment (`server/services/trainerDeletion.js`, `adminOrg.js`, `videos.js`)**:
  - `deleteTrainerSafely()` never deletes R2 objects or course content (`Video`, `StudyMaterial`, `Quiz`, `Assignment`, `VideoProgress`), preserving `uploadedBy` and `uploadedByName`.
  - Updated `PATCH /api/admin/courses/:id` to invoke `reassignCourseContent()` whenever a new trainer is assigned, even if the prior trainer was already deleted.
  - Updated `GET /api/admin/videos` to fall back to `uploadedByName (deleted)` when the original trainer account has been removed.

### Test Results (`tests/sakthiganesh_upload_retention.test.js` & `client` build)
- `tests/sakthiganesh_upload_retention.test.js`: **6/6 tests passed** (`canUploadWithoutTeam` default & backfill, Sakthiganesh upload authorization without team, `.pdf`/`.ppt`/`.pptx`/`.doc`/`.docx`/`.zip` support, other trainers still restricted, zero R2/MongoDB content deletions on Sakthiganesh deletion, later Admin reassignment).
- `client` production build (`npm run build`): **PASS** (2321 modules).
- Live end-to-end browser + Atlas + R2 verification (Tests 1–9 against live servers): **BLOCKED in sandbox** (no outbound network/loopback TCP); run locally outside the sandbox.
