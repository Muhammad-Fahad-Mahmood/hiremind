# HireMind AI – Smart ATS

AI-powered applicant tracking system with three panels (Student, Recruiter, Super Admin).
Final Year Project, built in 12 phases — see `docs/PROGRESS.md` for where the build stands.

| Part | Path | Stack |
| --- | --- | --- |
| Web app | `apps/web` | React 18, Vite, Tailwind CSS, Recharts |
| API | `apps/api` | Node 20, Express, Mongoose (MongoDB) |
| AI service | `services/ai` | Python 3.11+, FastAPI, LLM gateway |
| Contracts | `packages/contracts` | OpenAPI 3 |

## Quick start (no Docker)

Requirements: Node 20+, Python 3.11+, a MongoDB database (Atlas free tier works).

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

On Windows, or if `python` isn't the venv's Python, run the AI service in a second terminal instead:
`cd services/ai && .venv\Scripts\python -m uvicorn app.main:app --reload --port 8000`.

Open http://localhost:5173 — the status bar on the home page should show **API online · Database up · AI service up**.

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
#   ENABLE_DEV_ROUTES=true MAIL_DRIVER=memory AUTH_RATE_LIMIT=1000, then npm run seed && npm run dev:all
#   or let Playwright start the API + AI service itself: E2E_BACKEND=start E2E_MONGODB_URI=<uri> npm run test:e2e
#   no Playwright browsers? CHROME_PATH=/path/to/chrome npm run test:e2e
```

## How pages go live

Every page was built first as an interactive prototype on mock data. `apps/web/src/api` routes each
module to either its **mock adapter** or the **live API**; `VITE_LIVE_MODULES` (in `apps/web/.env`)
can override the default. Each phase switches more modules to live.

| Since | Live modules |
| --- | --- |
| Phase 2 | sign-in & accounts, student profile & settings, company & team, admin users, audit log |
| Phase 3 | jobs (search, detail, create/publish), applications (apply, withdraw, stage moves), saved jobs, live notifications |
