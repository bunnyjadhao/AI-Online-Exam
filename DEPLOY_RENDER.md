# Deploy on Render

1. **MongoDB Atlas**: create a free cluster, a database user, and allow `0.0.0.0/0` under Network Access. Copy the connection string (add a db name, e.g. `/ai_online_exam`).
2. **Push this project to GitHub** (`.env` files are git-ignored).
3. On Render: **New > Blueprint**, select the repo. `render.yaml` creates both services.
4. When prompted, fill in:
   - `MONGO_URI` - Atlas string
   - `ADMIN_EMAIL` / `ADMIN_PASSWORD` - your first admin login (min 8 chars)
   - `CLIENT_URL` - temporary value, fix in step 6
   - `VITE_API_URL` - temporary value, fix in step 6
5. Deploy. Note the two URLs, e.g. `https://ai-exam-api.onrender.com` and `https://ai-exam-web.onrender.com`.
6. Set `CLIENT_URL=https://ai-exam-web.onrender.com` (no trailing slash) on the API service, and `VITE_API_URL=https://ai-exam-api.onrender.com/api` on the web service. Then **redeploy the web service** (Vite bakes this in at build time).
7. Open the web URL and log in with the admin email/password. Create examiners/students from the Admin dashboard.

Notes: free instances sleep after ~15 min idle (first request is slow). Webcam/mic need HTTPS, which Render provides. Don't use `npm run seed` in production.
