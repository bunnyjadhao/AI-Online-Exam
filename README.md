# AI-Based Online Examination System

React (Vite, JavaScript) + Node/Express + MongoDB, with consent-based smart proctoring (MediaPipe face landmarks, Web Audio level, tab/fullscreen signals).

## Quick start (Windows PowerShell)

Prerequisites: Node.js 18+ and MongoDB (local) or a MongoDB Atlas connection string.

```powershell
# 1) Backend
cd backend
npm install
# backend/.env is included with LOCAL DEV values. Replace JWT_SECRET (and MONGO_URI for Atlas) for anything real.
npm run seed        # DEV ONLY: demo users + sample exam
npm run dev         # http://localhost:5000

# 2) Frontend (new PowerShell window)
cd frontend
npm install
npm run dev         # http://localhost:5173
```

Demo logins (development only, password `Password@123`):
`admin@demo.local`, `examiner@demo.local`, `student@demo.local`

Generate a strong secret: `node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"`

### MongoDB Atlas
Create a free cluster, add a database user, allow your IP (Network Access), copy the connection string and put it in `backend/.env` as `MONGO_URI=mongodb+srv://<user>:<password>@<cluster>/ai_online_exam`.

## How it works
- **Roles:** admin (manages users), examiner (creates/publishes exams, reviews results and flagged events), student (takes exams). Public registration only creates students.
- **Exam flow:** examiner creates exam (draft) → publishes → student sees it in the window → instructions + privacy notice + consent + camera check → exam (one question at a time, palette, mark-for-review, server-controlled countdown, autosave with retry) → submit → server scores → results shown once the examiner releases them.
- **Security:** answer keys are `select:false` in MongoDB and never serialized to students; scoring and deadlines are server-side; submit is idempotent; auto-submit sweeper runs every 30 s; students can only read their own attempts; examiners only their own exams; Helmet, CORS allowlist, rate limits, bcrypt, JWT.
- **Proctoring (privacy-minimising):** face/audio analysis runs in the browser; nothing is recorded or uploaded. Only small events (type, time, confidence, duration) are stored. Severity is set by the server. Events are "flagged for review", never auto-penalised, and never touch the score. Examiners must record a decision with a rationale; students can send an appeal/comment from the result page.

## API summary (`/api`)
| Area | Endpoints |
|---|---|
| Auth | `POST /auth/register` · `POST /auth/login` · `GET /auth/me` |
| Admin | `GET /admin/stats` · `GET/POST /admin/users` · `PATCH /admin/users/:id` |
| Exams | `GET /exams/available` · `GET /exams/info/:id` (student) · `POST/GET /exams` · `GET/DELETE /exams/:id` · `PUT /exams/:id/publish` · `POST /exams/:id/release-results` · `GET /exams/:id/results` |
| Attempts | `GET /attempts/mine` · `POST /attempts/start/:examId` · `GET /attempts/:id` · `PUT /attempts/:id/answer` · `POST /attempts/:id/submit` · `GET /attempts/:id/result` |
| Proctor | `POST /proctor/events` · `GET /proctor/exam/:examId` · `PUT /proctor/events/:id/review` · `POST /proctor/attempts/:id/appeal` |

## Deployment
- Backend (Render/Railway/etc.): set `MONGO_URI`, `JWT_SECRET`, `CLIENT_URL` (your frontend URL), `NODE_ENV=production`; start command `npm start`. Use HTTPS.
- Frontend (Netlify/Vercel/etc.): build `npm run build`, publish `dist`, set `VITE_API_URL=https://<your-api>/api`. Add an SPA fallback (all routes → `index.html`). Camera access requires HTTPS.
- Never run `npm run seed` in production; never commit `.env`.

## Known limitations / not included yet
- Question types: single and multiple choice only (no true/false type, short or descriptive answers, images, shuffling, question banks).
- No Excel/CSV import, PDF/Excel export, password-reset email flow, charts, or audit-log UI.
- Eye-gaze estimation is NOT implemented (only approximate head direction). Browsers cannot reliably detect all tab/screen behaviour.
- Models load from public CDNs (jsDelivr / Google storage); self-host them for offline or strict-CSP deployments.
- Written but not run: dependencies could not be installed in the build environment, so test it locally and report any error text.

## Troubleshooting
- `ECONNREFUSED 27017`: MongoDB is not running / wrong `MONGO_URI`.
- CORS error: `CLIENT_URL` in `backend/.env` must match the frontend origin exactly.
- Camera blocked: allow it in the browser address bar; use `localhost` or HTTPS.
- "Face monitoring unavailable": model download blocked by network; this logs a technical event and does not flag the student.
