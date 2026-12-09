# Deploying AccessGo for free (from scratch)

After this guide, AccessGo has a public `https://` address that works on any phone, tablet or
computer, including voice input and Google sign-in.

| Part | Where it runs | Cost |
|---|---|---|
| Frontend (React, `frontend/`) | Vercel | Free (Hobby plan: personal, non-commercial use) |
| Backend (.NET API, `backend/`) | Render | Free (sleeps after 15 minutes idle; wakes in about a minute) |
| Database and Google login | Supabase (your existing project) | Free |

Every time you push code to GitHub, Vercel and Render rebuild and redeploy automatically.

Time needed: about 45 minutes the first time.

---

## Step 0 — Accounts and tools

1. **GitHub** account: https://github.com
2. **Git for Windows**: https://git-scm.com/download/win (install with the default options).
   Check in PowerShell: `git --version`
3. **Vercel** account: https://vercel.com → Sign up → *Continue with GitHub*.
4. **Render** account: https://render.com → Sign up → *GitHub*.
5. Your **Supabase** project (the one in `frontend/.env`).

Keep `frontend\.env` and `backend\.env` open in Notepad. You will copy values from them.
They are never uploaded to GitHub.

---

## Step 1 — Put the project in place and test it locally

```powershell
cd C:\Users\jelan\Downloads\AccessGo
Expand-Archive -Path "C:\Users\jelan\Downloads\AccessGo_Complete_Project.zip" -DestinationPath "C:\Users\jelan\Downloads\AccessGo" -Force
cd AccessGo-Integrated
Test-Path frontend\.env      # must print True
Test-Path backend\.env       # must print True
```

Start the backend in one terminal:

```powershell
cd C:\Users\jelan\Downloads\AccessGo\AccessGo-Integrated\backend
dotnet run --project AccessGo.Api --urls http://localhost:8000
```

Start the frontend in a second terminal:

```powershell
cd C:\Users\jelan\Downloads\AccessGo\AccessGo-Integrated\frontend
npm.cmd install
npm.cmd run dev
```

Open http://localhost:5173 and check that a search works. Then stop both with `Ctrl+C`.

---

## Step 2 — Supabase database setup (once)

In Supabase → **SQL Editor** → **New query**, run `supabase/bookings.sql` if you have not already
(paste the whole file, press **Run**, expect "Success"). This enables seat booking.

---

## Step 3 — Upload the project to GitHub

1. On https://github.com click **New repository**.
   - Name: `accessgo`
   - Visibility: **Private** is fine (Vercel and Render can read private repositories).
   - Do **not** add a README, .gitignore or licence.
   - Click **Create repository**.
2. In PowerShell:

```powershell
cd C:\Users\jelan\Downloads\AccessGo\AccessGo-Integrated
git init
git add .
git ls-files | findstr /i ".env"
```

The last command must list **only** `.env.example` files. If it shows `frontend/.env` or
`backend/.env`, stop and ask for help. Those files contain your keys.

```powershell
git commit -m "AccessGo: first deployment"
git branch -M main
git remote add origin https://github.com/YOUR-GITHUB-USERNAME/accessgo.git
git push -u origin main
```

If Git asks who you are, run these and then the `git commit` again:

```powershell
git config --global user.name "Ambarreesh Rajprabu"
git config --global user.email "you@example.com"
```

The first push opens a browser window to sign in to GitHub.

---

## Step 4 — Backend on Render

1. Render dashboard → **New +** → **Web Service** → choose **Git Provider** → select `accessgo`.
2. Fill in:

| Field | Value |
|---|---|
| Name | `accessgo-api` (this becomes `https://accessgo-api.onrender.com`; if taken, pick another and use it below) |
| Region | **Singapore** (closest to India) |
| Branch | `main` |
| Root Directory | `backend` |
| Language / Runtime | **Docker** |
| Dockerfile Path | `./Dockerfile` (default) |
| Instance Type | **Free** |

3. **Environment Variables** → add (copy the values from `backend\.env`):

| Key | Value |
|---|---|
| `FRONTEND_ORIGINS` | `http://localhost:5173` for now (you will add the Vercel address in Step 6) |
| `SUPABASE_URL` | from `backend\.env` |
| `SUPABASE_ANON_KEY` | from `backend\.env` |
| `SUPABASE_SERVICE_ROLE_KEY` | from `backend\.env`, if it has one (keep it secret; never put it in the frontend) |

4. **Advanced** → **Health Check Path**: `/health`
5. Click **Deploy Web Service**. The first build takes 5–10 minutes. Wait for **Live**.
6. Test in a browser:
   - `https://accessgo-api.onrender.com/health` should show a small JSON status.
   - `https://accessgo-api.onrender.com/api/transit/status` should show the timetable status.

---

## Step 5 — Frontend on Vercel

1. Vercel dashboard → **Add New…** → **Project** → **Import** the `accessgo` repository.
2. Fill in:

| Field | Value |
|---|---|
| Root Directory | click **Edit** → choose `frontend` |
| Framework Preset | **Vite** (detected automatically) |
| Build Command | `npm run build` (default) |
| Output Directory | `dist` (default) |

3. **Environment Variables** (copy from `frontend\.env`):

| Key | Value |
|---|---|
| `VITE_SUPABASE_URL` | from `frontend\.env` |
| `VITE_SUPABASE_ANON_KEY` | from `frontend\.env` |
| `VITE_API_BASE_URL` | `https://accessgo-api.onrender.com` (your Render address, no `/` at the end) |

4. Click **Deploy**. After about a minute you get an address like
   `https://accessgo-abc123.vercel.app`. Copy it. Below it is called **YOUR-SITE**.

---

## Step 6 — Connect the pieces

**Render (allow the website to call the API):**
Render → `accessgo-api` → **Environment** → edit `FRONTEND_ORIGINS`:

```
https://YOUR-SITE.vercel.app,http://localhost:5173
```

(No spaces, no `/` at the end.) Click **Save, rebuild, and deploy**.

**Supabase (let Google sign-in come back to the website):**
Supabase → **Authentication** → **URL Configuration**:
- **Site URL**: `https://YOUR-SITE.vercel.app`
- **Redirect URLs** → **Add URL**:
  - `https://YOUR-SITE.vercel.app/**`
  - keep `http://localhost:5173/**` for local work

Nothing changes in Google Cloud Console. Google still sends users back to Supabase, and Supabase
then sends them to the site.

---

## Step 7 — Test on real devices

Open `https://YOUR-SITE.vercel.app` on your phone and computer.

- [ ] The page loads on phone, tablet and desktop.
- [ ] Route search works. The **first** search after a quiet period can take up to a minute while
      Render wakes up. The app pings the backend as soon as the page opens to start this early.
- [ ] **Sign in** with Google returns you to the site, signed in.
- [ ] **Book seats** shows a ticket, and it appears under **My bookings**.
- [ ] **Voice** (Alt+V or the voice button) in Chrome, Edge, or Safari on iPhone: allow the
      microphone when asked.

---

## Updating the live site later

Make changes, test locally, then:

```powershell
cd C:\Users\jelan\Downloads\AccessGo\AccessGo-Integrated
git add .
git commit -m "Describe the change"
git push
```

Vercel and Render redeploy automatically within a few minutes.

If you change an environment variable in **Vercel**, open **Deployments** → latest → **⋯** →
**Redeploy**. `VITE_` values are built into the site, so they only apply after a rebuild.

---

## Troubleshooting

| Problem | Fix |
|---|---|
| Routes never load; the browser console mentions **CORS** | `FRONTEND_ORIGINS` on Render must exactly match the Vercel address (`https://…vercel.app`, no `/` at the end). Save and wait for the redeploy. |
| Sign-in goes back to `localhost` or shows "redirect not allowed" | Add `https://YOUR-SITE.vercel.app/**` to Supabase **Redirect URLs** and set **Site URL** (Step 6). |
| "Seat booking is not set up in your Supabase project" | Run `supabase/bookings.sql` (Step 2). |
| First search is slow | Normal on Render's free plan (it wakes after 15 minutes idle). Optional: a free monitor such as UptimeRobot or cron-job.org can open `https://accessgo-api.onrender.com/health` every 10 minutes. That keeps one service awake within the 750 free hours a month. |
| Render build fails | Open **Logs** in Render, copy the red error lines, and ask for help with them. |
| Vercel build fails | Check that **Root Directory** is `frontend` and all three `VITE_` variables are set. |
| Voice does not work on a phone | Use the `https://` Vercel address (not an IP address), and Chrome on Android or Safari on iPhone. Firefox has no speech recognition. |

## Free-plan limits to know

- **Render free**: sleeps after 15 minutes idle and wakes in about a minute; 750 instance hours a
  month per workspace; the server's disk is wiped on each restart. AccessGo keeps no data on the
  server, so this is fine.
- **Vercel Hobby**: for personal, non-commercial projects. For a commercial launch, move to Vercel
  Pro, or host the `frontend` folder on Cloudflare Pages or Netlify (same settings: root
  `frontend`, build `npm run build`, output `dist`, same three variables).
- **Supabase free**: projects pause after a period of inactivity. Open the Supabase dashboard to
  resume one if sign-in stops working after a long break.

## What was added to the project for deployment

- `backend/Dockerfile` and `backend/.dockerignore`: Render builds the .NET 10 API from these and
  includes the Chennai GTFS timetable.
- `backend/AccessGo.Api/Program.cs`: uses the `PORT` that Render provides. Locally it still runs
  on `http://localhost:8000`.
- `frontend/vercel.json`: lets Vercel serve the single-page app correctly.
- The frontend sends a wake-up request to the backend when the page opens.
- The Vite dev server forwards `/api` to the local backend, so `VITE_API_BASE_URL` only matters
  for the deployed build.
