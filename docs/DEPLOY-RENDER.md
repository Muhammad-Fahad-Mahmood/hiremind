# Deploying HireMind on Render (free)

The live test deployment runs on [Render](https://render.com)'s free plan, defined in [`render.yaml`](../render.yaml).
A beginner, click-by-click version of these steps is in the team's deployment guide (Claude Doc). The server-based
alternative (Oracle Cloud, Docker Compose, Caddy) is still in [DEPLOY.md](DEPLOY.md).

## What runs where

| Piece | Where | Free limit |
| --- | --- | --- |
| `hiremind`: API + the built web app (one origin) | Render web service, Singapore, `deploy/render/Dockerfile` | 0.1 CPU, 512 MB, sleeps after 15 min idle |
| `hiremind-ai`: Python AI service | Render web service, Singapore, `services/ai/Dockerfile` | same |
| Database and uploaded files (GridFS bucket `uploads`) | MongoDB Atlas free cluster, AWS Singapore | 512 MB |
| Email | Brevo SMTP on port 2525 | 300 emails/day |

Render's free plan has no persistent disk and blocks SMTP ports 25, 465 and 587, so the blueprint sets
`STORAGE_DRIVER=db` (files in MongoDB) and `SMTP_PORT=2525`. Monthly free instance hours (750 per workspace) are
shared by both services; they are only used while a service is awake.

## Settings made for this host

| Variable | Value on Render | Why |
| --- | --- | --- |
| `WEB_DIST` | `/app/web` (Dockerfile) | The API serves the React build, so cookies and Socket.IO stay same-origin |
| `STORAGE_DRIVER` | `db` | Files in GridFS; the disk is wiped when a free service sleeps |
| `APP_URL`, `CORS_ORIGIN` | from `RENDER_EXTERNAL_URL` | Set automatically unless given explicitly |
| `AI_SERVICE_URL`, `AI_SERVICE_KEY` | from the `hiremind-ai` service | Its public URL and its generated `INTERNAL_KEY` |
| `TRUST_PROXY` | `3` | Render's proxies in front of the app; client IPs for rate limits |
| `AI_KEEPALIVE_MINUTES` | `10` | The API pings the AI service so it stays awake while the site is used |
| `BOOTSTRAP_ADMIN_EMAIL` | your email | No shell on the free plan: the first start creates this super admin and emails a password link |
| `PARSE_TIMEOUT_MS` | `180000` | CV parsing at 0.1 CPU takes longer |

Browser tabs that stay hidden for 5 minutes close their live-update connection (and reopen it when shown), so a
forgotten tab doesn't keep the services awake and use up the free hours.

## Steps (summary)

1. Merge the deployment pull request into `main`.
2. MongoDB Atlas: a new project, a free cluster on AWS Singapore, a database user, Network Access `0.0.0.0/0`
   (Render has no fixed outbound IP on the free plan), the connection string with `/hiremind` as the database.
3. Brevo: verify a sender email, copy the SMTP login, generate an SMTP key.
4. Render: sign in with GitHub → **New → Blueprint** → this repository, branch `main` → fill in `MONGODB_URI`,
   `SMTP_USER`, `SMTP_PASS`, `MAIL_FROM`, `BOOTSTRAP_ADMIN_EMAIL` → **Deploy Blueprint**. The first build takes about
   10–15 minutes.
5. Open `https://hiremind.onrender.com` (or the name Render shows), set the admin password from the email link,
   and run through the check list in the guide.

Every merge into `main` redeploys automatically (only the services whose files changed).

## Expect

- The first visit after 15 idle minutes takes about a minute (both services start).
- CV parsing takes a few seconds at 0.1 CPU; scanned CVs (OCR) up to about half a minute.
- Scheduled emails (interview reminders, digests) run only while the API is awake.
- No automatic backups on Atlas's free tier: export data from MongoDB Compass if needed.

## Troubleshooting

| Symptom | Check |
| --- | --- |
| Build fails | The service's **Events/Logs** tab on Render; send the error lines |
| `MongoDB connection failed` in logs | `MONGODB_URI` (password, `/hiremind`), Atlas Network Access has `0.0.0.0/0` |
| Health shows `"ai":"down"` for minutes | `hiremind-ai` logs; `AI_SERVICE_URL` must be its `https://…onrender.com` address |
| No emails | Spam folder; Brevo **Transactional → Logs**; `SMTP_USER`/`SMTP_PASS`; `SMTP_PORT` must be `2525` |
| No admin created | Logs say why (e.g. the email is already registered): set another `BOOTSTRAP_ADMIN_EMAIL` and redeploy |
| "Free instance hours used up" | Services are suspended until the next month; close idle tabs, or upgrade one service |
