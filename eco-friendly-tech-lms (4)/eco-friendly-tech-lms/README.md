# Eco Friendly Tech Solutions – Learning Management System

A real-time MERN LMS with three connected portals (**Super Admin**, **Trainer**, **Student**), sequential video learning with a server-enforced quiz gate, Gemini-generated quizzes, live classes with automatic attendance, chat, notifications, reports and certificates.

**Stack:** React 18 + Vite + Tailwind CSS + React Router + Lucide + Recharts + Socket.IO client · Node.js + Express + MongoDB (Mongoose) + Socket.IO · JWT + bcrypt · Gemini Files API · Cloudinary (optional) · Jitsi Meet.

---
## 1. Quick start (VS Code)

Requirements: **Node.js 18+** (tested on 22), **npm**, and a **MongoDB** (local or Atlas).

```bash
# 1. open the folder in VS Code, then in the integrated terminal:
npm run install:all            # installs root, server and client dependencies

# 2. configure the server
cp .env.example server/.env    # Windows: copy .env.example server\.env
#    edit server/.env  → set MONGODB_URI, JWT_SECRET, ADMIN_PASSWORD (see sections 2–5)

# 3. (optional, development only) create demo accounts, courses and a team
npm run seed

# 4. run API + web app together
npm run dev
```
* Web app: http://localhost:5173 · API/Socket.IO: http://localhost:5000
* Separate terminals: `npm run dev:server` and `npm run dev:client`.
* The first Super Admin is created automatically on server start from `ADMIN_EMAIL` / `ADMIN_PASSWORD` if no admin exists. **There is no public registration**: the Super Admin creates all trainer and student accounts (Accounts page) and receives the generated credentials once.

### Development login credentials (created by `npm run seed` only)
| Role | Email | Password |
|---|---|---|
| Super Admin | `admin@ecofriendlytech.com` (or your `ADMIN_EMAIL`) | `Admin@12345` (or your `ADMIN_PASSWORD`) |
| Trainer | `anita.trainer@ecofriendlytech.com` / `vikram.trainer@ecofriendlytech.com` | `Trainer@12345` |
| Students | `rahul.student@…`, `sneha.student@…`, `arjun.student@…`, `meera.student@…` (@ecofriendlytech.com; Meera is unassigned) | `Student@12345` |

Seed data refuses to run when `NODE_ENV=production`. Never use these passwords outside development.

## 2. MongoDB
* **Local:** install MongoDB Community, keep `MONGODB_URI=mongodb://127.0.0.1:27017/lms`.
* **Atlas:** create a free cluster → *Database Access* user → *Network Access* allow your IP → *Connect → Drivers* → copy the URI into `MONGODB_URI` (include the database name, e.g. `/lms`).
* Indexes are created automatically by Mongoose.

## 3. Gemini quiz generation
1. Create a key at https://aistudio.google.com/apikey and set `GEMINI_API_KEY` in `server/.env` (the key never reaches the browser).
2. `GEMINI_MODEL` defaults to `gemini-2.5-flash` (free-tier compatible); `GEMINI_FALLBACK_MODELS` are tried automatically if a model is unavailable.
3. **How it works:** after each video upload the server sends the *actual video file* to the **Gemini Files API**, waits until it is processed, asks for exactly five MCQs (JSON schema: question, 4 options, correct index, explanation) based only on what the video teaches, then deletes the Gemini copy. Questions are saved as a **draft** for the trainer to edit/regenerate/preview/publish.
4. **Fallback:** if video analysis fails or the format is unsupported (e.g. MKV), the trainer-supplied **transcript/subtitles** are used. If neither works the video shows "Quiz failed" with the reason, and the trainer can paste a transcript and regenerate or create the five questions manually.
5. Weekly quizzes: write manually or generate from a topic plus the transcripts of selected lessons.
Free-tier limits apply; jobs run one at a time so bulk uploads stay within rate limits.

## 4. Cloud storage (Cloudinary)
Set `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET` (Cloudinary dashboard → *API Keys*). Videos, materials, chat files and certificates are then uploaded with `type: authenticated` (not publicly addressable) and delivered through short-lived signed URLs after the server has checked permissions. Avatars/course covers are normal public images.
Without these variables files are stored under `server/uploads/` (fine for development, **not** for production). Large videos are never stored in MongoDB.
Note: Cloudinary's free plan limits video file size (about 100 MB per upload); upgrade the plan or lower `MAX_VIDEO_MB` accordingly.

## 5. Live classes (Jitsi)
Each class gets a Jitsi room link. Students join inside the portal (embedded Jitsi) and attendance is recorded from Socket.IO (join, leave, duration; a dropped connection gets a 20-second reconnect grace). The public `meet.jit.si` server limits embedding (time-limited, moderator login); for production set `JITSI_DOMAIN` to a **self-hosted Jitsi** or **8x8.vc (JaaS)** domain. If the embed cannot load, the student gets an "open in new tab" fallback and attendance stays recorded while the LMS tab is open.

## 6. Features
**Super Admin:** live dashboard with filters · create/edit/delete/activate/deactivate trainer & student accounts (credentials generated, bcrypt-hashed, immediate lock-out on deactivation) · teams (one trainer, many students, duplicate/invalid assignments blocked) · courses & trainer assignment · trainer profile pages (courses, students, videos, quiz performance) · timetable (all live classes, edit/cancel) · chat monitoring (response times from real timestamps, search/filter, delete one/bulk) · video monitoring (per-student progress) · quiz monitoring · 7 reports with CSV & PDF export · broadcast notifications with read status · certificate eligibility, issue (generated PDF or uploaded file), revoke · activity history · profile with password change.
**Trainer:** dashboard · my courses (live when assigned) · my students & per-student progress · bulk video upload → one Gemini quiz per video → review/edit/regenerate/preview/publish · video & weekly quiz management · study materials · results · WhatsApp-style chat (attachments, emoji, read/delivered ticks, typing, unread) · live classes with live attendance · notifications · profile.
**Student:** dashboard · courses · full-screen player with **sequential unlock** · quizzes (history, explanations after submission) · live classes · materials · chat · performance charts · notifications · certificates (only after the admin issues them) · profile.

## 7. How the learning lock works (all enforced on the server)
* A video is accessible only if it is published, belongs to the student's trainer's course, and the previous published video's quiz was **passed (≥ 4/5)**. Streaming, progress, quiz start and submit all re-check this; URL/API tampering returns 403.
* **Watch tracking:** the player sends heartbeats; the server only lets the "furthest watched" position advance by the real time elapsed since the last heartbeat (so seeking ahead or forged positions cannot complete a video). Paused or background (hidden-tab) playback earns nothing. Playback speed is locked to 1×. The quiz opens only after ≥ 95 % (`WATCH_COMPLETION_RATIO`) is genuinely watched; progress resumes from the last valid position.
* **Quiz:** 5 questions, options shuffled per attempt (correct slot differs from the previous attempt), correct answers never sent before submission, all five must be answered, every attempt stored, retry unlimited until passed, explanations shown after submission.

## 8. Team / course model (design decision)
A **student belongs to exactly one team**; a team has one trainer. A student sees all active courses assigned to their team's trainer. A course has one trainer. (Single-team-per-student is enforced by a unique multikey index.)

## 9. Security
JWT (12 h) loaded against MongoDB on every request (deactivated/deleted users lose access immediately, sockets are disconnected) · bcrypt (cost 11) · role middleware + ownership checks on every resource · zod validation · extension + MIME whitelist and size limits · protected media via short-lived media tokens (GET only, cannot call the API) · helmet, CORS, rate limits (global, login, chat sends) · secrets only in `server/.env` (git-ignored) · CSV export neutralises formula injection.

## 10. Tests
```bash
npm test                      # backend (needs a MongoDB on localhost; TEST_MONGODB_URI to override)
npm run build                 # client production build
```
Backend suites (`server/tests`): `slice1` auth/accounts/teams, `learning` upload→Gemini (mocked Files API)→publish→lock→quiz→unlock→weekly quizzes, `engagement` chat/live classes/attendance/notifications/materials/certificates/dashboards/reports.
Browser smoke test (`e2e/`, optional): `node e2e/setup.mjs` then `python e2e/browser_smoke.py` (needs Selenium, headless Firefox + geckodriver, and the app running with seed data; see file header). It visits every page of all three portals, fails on console errors, and plays the student learning flow.

## 11. Production notes
Set `NODE_ENV=production`, a strong `JWT_SECRET`, Cloudinary credentials, a real Jitsi domain and `CLIENT_URL`. `npm run build` then `SERVE_CLIENT=true npm start` serves the API and built app from one process, or host `client/dist` separately and set `VITE_API_URL`. Run behind HTTPS and a reverse proxy.

## 12. Project structure
```
client/src/{components,layouts,pages/{admin,trainer,student,shared,auth},hooks,context,services,socket,utils,assets}
server/{config,middleware,models,routes,services,sockets,utils,tests,uploads}  server.js  app.js
e2e/   .env.example   package.json   README.md
```
(Route handlers live in `server/routes` with business logic in `server/services`; there is no separate controllers folder.)
