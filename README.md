# HireMind AI – Smart ATS

AI-powered applicant tracking system with three panels (Student, Recruiter, Super Admin).
Final Year Project, built in 12 phases — see `docs/PROGRESS.md` for where the build stands.

| Part | Path | Stack |
| --- | --- | --- |
| Web app | `apps/web` | React 18, Vite, Tailwind CSS, Recharts |
| API | `apps/api` | Node 20, Express, Mongoose (MongoDB) |
| AI service | `services/ai` | Python 3.11–3.13, FastAPI, LLM gateway |
| Contracts | `packages/contracts` | OpenAPI 3 |

## Quick start (no Docker)

Setting up a new computer from scratch (Windows, macOS or Linux)? Follow **[docs/SETUP.md](docs/SETUP.md)**: it covers
installing Node, Python and MongoDB, the configuration files, and troubleshooting.

**Deploy it for free** on Render + MongoDB Atlas + Brevo, no server to manage: [docs/DEPLOY-RENDER.md](docs/DEPLOY-RENDER.md) (blueprint: [`render.yaml`](render.yaml)). Alternative on one Oracle Cloud server with Docker Compose: [docs/DEPLOY.md](docs/DEPLOY.md).

Requirements: Node 20.19+ or 22, Python 3.11+, a MongoDB database (Atlas free tier works), and **Tesseract OCR** for scanned
resumes (`sudo apt install tesseract-ocr` · `brew install tesseract` · Windows: install from
https://github.com/UB-Mannheim/tesseract/wiki and add it to PATH). Without Tesseract everything works except scanned PDFs.

```bash
npm install
cp apps/api/.env.example apps/api/.env          # set MONGODB_URI to your Atlas URI
cp services/ai/.env.example services/ai/.env
cp apps/web/.env.example apps/web/.env
python -m venv services/ai/.venv && services/ai/.venv/bin/pip install -r services/ai/requirements-dev.txt
#   Windows: services\ai\.venv\Scripts\pip install -r services/ai/requirements-dev.txt

npm run seed        # loads the demo data set into MongoDB
npm run dev:all     # web :5173 · api :4000 · ai :8000
```

`npm run dev:all` starts the AI service with `services/ai/.venv`'s Python automatically (Windows included).

### If resume parsing fails with "AI service unreachable"
1. Open http://127.0.0.1:8000/health. No answer means the AI service isn't running: look at the `[ai]` lines in the
   `npm run dev:all` output (usually a missing venv or missing packages; reinstall with
   `services/ai/.venv/bin/pip install -r services/ai/requirements-dev.txt`, or `services\ai\.venv\Scripts\pip ...` on Windows).
2. The health page's `"parsing"` shows `pdf`, `docx` and `ocr`. `"ocr": false` means Tesseract isn't installed (only scanned
   PDFs need it).
3. In `apps/api/.env`, use `AI_SERVICE_URL=http://127.0.0.1:8000` (not `localhost`: Node can resolve it to IPv6, which uvicorn
   doesn't listen on).
4. Then press **Try again** on the failed resume.

Open http://localhost:5173 — the status bar on the home page should show **API online · Database up · AI service up**.

### AI provider (resume parsing)

Resume parsing works without any key: `LLM_PROVIDER=mock` (default) uses the rule-based extractor. To add AI structuring,
set in `services/ai/.env` (never commit this file or paste keys anywhere):

```
LLM_PROVIDER=anthropic      # or openai / gemini
ANTHROPIC_API_KEY=...       # or OPENAI_API_KEY / GEMINI_API_KEY
```
Restart the AI service. The review screen then says “Parsed with AI (anthropic)” instead of “Rule-based extraction”.
If the provider fails, parsing falls back to the rules automatically.

### Optional: better semantic embeddings

`pip install -r services/ai/requirements-embeddings.txt` (into the venv) adds the bge-small model (about 130 MB, downloaded once).
Without it, the AI service uses a built-in embedder; everything still works.

### Demo accounts

Every seeded account uses the password **`Demo@12345`** (the seed prints it too).

| Panel | Email | Role |
| --- | --- | --- |
| Student | `ayesha.khan@mail.example.com` | Student with a full profile |
| Recruiter | `bilal.ahmed@nexora.example.com` | Company owner, Nexora Technologies |
| Recruiter | `mehwish.anwar@nexora.example.com` | Recruiter, Nexora Technologies |
| Super Admin | `sana.mirza@hiremind.example.com` | Platform admin |

Emails (verification, password reset, team invites) are printed with their links in the **API console**
while `MAIL_DRIVER=log` (the default). In Docker they go to Mailpit at http://localhost:8025.
API docs: http://localhost:4000/api/docs

## With Docker

```bash
docker compose up --build                       # uses MONGODB_URI from apps/api/.env
docker compose --profile local-db up --build    # runs MongoDB locally too (MONGODB_URI=mongodb://mongo:27017/hiremind)
```
Web: http://localhost:8080 · Mail catcher: http://localhost:8025 · MinIO console: http://localhost:9001

## Tests

```bash
npm run test:all                                   # API + web unit tests + AI service tests
MONGODB_URI_TEST=<uri> npm test -w @hiremind/api   # also runs database tests (seed)
npm run test:e2e                                   # Playwright: signs in, opens every page, runs journeys
#   needs the full stack running with test settings, e.g. in apps/api/.env:
#   ENABLE_DEV_ROUTES=true MAIL_DRIVER=memory AUTH_RATE_LIMIT=1000 API_RATE_LIMIT=100000, then npm run seed && npm run dev:all
#   or let Playwright start the API + AI service itself: E2E_BACKEND=start E2E_MONGODB_URI=<uri> npm run test:e2e
#   no Playwright browsers? CHROME_PATH=/path/to/chrome npm run test:e2e
```

Quality checks added in Phase 11 (all run in CI):

```bash
cd services/ai && .venv/bin/python eval/run_eval.py --tag local --check   # AI evaluation, C1–C8 against targets
node apps/api/src/scripts/explain.js --check     # frequent queries use indexes (real MongoDB; seeds MONGODB_URI)
node load/autocannon.mjs --check                 # small load test (or: k6 run load/k6-smoke.js)
```

Results: [docs/reports/AI-EVALUATION.md](docs/reports/AI-EVALUATION.md) and [docs/reports/TEST-REPORT.md](docs/reports/TEST-REPORT.md).

## How pages go live

Every page was built first as an interactive prototype on mock data, and each phase switched more of it to the live
API. Since Phase 10 (Milestone M4) every page runs on the API; the prototype's data set is only used to seed the
database (`apps/api/src/scripts/seed-data`), and CI checks that none of it is in the web build.

| Since | Live modules |
| --- | --- |
| Phase 2 | sign-in & accounts, student profile & settings, company & team, admin users, audit log |
| Phase 3 | jobs (search, detail, create/publish), applications (apply, withdraw, stage moves), saved jobs, live notifications |
| Phase 4 | resumes: upload, live parsing progress, review and confirm into the profile, download; recruiter resume tab |
| Phase 5 | match scores from the AI service (cached, re-scored on edits); job editor AI: paste-a-JD extraction, Generate with AI, bias check, talent pool preview |
| Phase 6 | recruiter AI: ranked applicants with screening summary, cited evaluations, compare; team notes with @mentions and activity; company pipeline stages; server-side blind review. Pages still on demo data show a “Demo page” note |
| Phase 7 | student AI: résumé analysis (30-check rubric, ATS from the file's layout), résumé improvement (no invented numbers), recommendations with thumbs up/down, career assistant with what-if, Job Match Lab, live student overview, weekly digest |
| Phase 8 (M3) | AI talent search with a protected-attribute guard, invitations and rediscovery, interviews in both panels (.ics invites, reminders, AI kit and prep, scorecards), messages with templates and AI drafts, live recruiter overview |
| Phase 9 | trust & safety: job risk (rules + fraud model, blind-set precision 0.92 / recall 0.80), held posts and admin moderation, company verification and suspension (admin-only), risk center with a nightly anomaly scan, AI-triaged support tickets with drafted replies, reports and complaints, hidden-text detection in résumés |
| Phase 10 (M4) | every page on real data (mock data removed from the build, checked in CI): recruiter analytics with AI insights and a fairness (4/5 rule) report on consented data, CSV reports with email schedules; admin overview with AI briefing, platform analytics, AI operations (cost, latency, versions, taxonomy queue), plans and subscriptions with enforced limits, configuration and feature flags, roles editor, announcements and email log, system activity, security settings, Prometheus metrics |
