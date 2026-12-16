# Running HireMind AI on a new machine

This guide takes a computer with nothing installed to a running HireMind with demo data, on **Windows 10/11, macOS or
Linux (Ubuntu/Debian)**. It takes about 30–45 minutes, most of it downloads.

You will run four things:

| Part | What it is | Port |
| --- | --- | --- |
| Web app | React + Vite (the three panels) | http://localhost:5173 |
| API | Node.js + Express | http://localhost:4000 (docs: `/api/docs`) |
| AI service | Python + FastAPI (parsing, matching, fraud, insights) | http://127.0.0.1:8000 |
| Database | MongoDB (Atlas in the cloud, or local) | 27017 |

`npm run dev:all` starts the first three together. Nothing else is required: no Redis, no LLM key and no email server.
Without an LLM key the AI features use their built-in rules and templates, and every page still works.

---

## 1. Install the prerequisites

| Tool | Version | Needed for |
| --- | --- | --- |
| Git | any recent | getting the code |
| Node.js | **22 LTS** (or 20.19+; npm 10 comes with it) | web app and API |
| Python | **3.11, 3.12 or 3.13** | AI service |
| MongoDB | **7** (Atlas free tier, a local install, or Docker) | database |
| Tesseract OCR | 5 (optional) | reading *scanned* PDF résumés only |

### Windows 10/11 (PowerShell)

```powershell
winget install --id Git.Git -e
winget install --id OpenJS.NodeJS.LTS -e          # Node 20/22 LTS
winget install --id Python.Python.3.12 -e
winget install --id UB-Mannheim.TesseractOCR -e   # optional; then add C:\Program Files\Tesseract-OCR to PATH
```

Close and reopen PowerShell after installing, so the new commands are on your PATH. If `winget` isn't available,
download the installers from nodejs.org, python.org (tick **“Add python.exe to PATH”**) and git-scm.com.

### macOS (Homebrew)

```bash
/bin/bash -c "$(curl -fsSL https://raw.githubusercontent.com/Homebrew/install/HEAD/install.sh)"   # if you don't have brew
brew install git node@20 python@3.12 tesseract
brew link --overwrite node@20
```

### Ubuntu / Debian

```bash
sudo apt update
sudo apt install -y git curl python3 python3-venv python3-pip tesseract-ocr
curl -fsSL https://deb.nodesource.com/setup_20.x | sudo -E bash -
sudo apt install -y nodejs
```

### Check the versions

```bash
git --version
node -v          # v20.x or v22.x
npm -v           # 10.x
python --version # 3.11–3.13   (macOS/Linux: python3 --version; Windows: py --version also works)
tesseract --version   # optional
```

## 2. Choose a database

Pick **one**.

**A. MongoDB Atlas (recommended: nothing to install)**
1. Create a free account at https://www.mongodb.com/cloud/atlas and create a free **M0** cluster.
2. *Database Access* → add a database user with a password (avoid `@`, `/`, `:` in the password, or URL-encode them).
3. *Network Access* → **Add IP Address** → your current IP (or `0.0.0.0/0` for a demo).
4. *Connect* → *Drivers* → copy the connection string and add a database name before the `?`:
   `mongodb+srv://USER:PASSWORD@cluster0.xxxxx.mongodb.net/hiremind?retryWrites=true&w=majority`

**B. Local MongoDB Community Server 7**
Install it from https://www.mongodb.com/try/download/community (Windows/macOS) or follow the MongoDB docs for your Linux
distribution, and start the service. Your connection string is `mongodb://localhost:27017/hiremind`.

**C. MongoDB in Docker** (if you already use Docker Desktop)

```bash
docker run -d --name hiremind-mongo -p 27017:27017 -v hiremind-mongo:/data/db mongo:7
```

Connection string: `mongodb://localhost:27017/hiremind`.

## 3. Get the code

```bash
git clone https://github.com/Muhammad-Fahad-Mahmood/hiremind.git
cd hiremind
```

From a backup zip instead (for example `hiremind-phase-10.zip`): unzip it and `cd hiremind`.

## 4. Install the JavaScript dependencies

From the project root (this installs the web app and the API together, as npm workspaces):

```bash
npm install
```

## 5. Create the AI service's Python environment

The AI service runs in its own virtual environment at `services/ai/.venv`. `npm run dev:all` uses it automatically.

**macOS / Linux**

```bash
python3 -m venv services/ai/.venv
services/ai/.venv/bin/python -m pip install --upgrade pip
services/ai/.venv/bin/pip install -r services/ai/requirements-dev.txt
```

**Windows (PowerShell)**

```powershell
py -3.12 -m venv services\ai\.venv          # or: python -m venv services\ai\.venv
services\ai\.venv\Scripts\python -m pip install --upgrade pip
services\ai\.venv\Scripts\pip install -r services\ai\requirements-dev.txt
```

`requirements-dev.txt` includes the test tools. To only run the service, `requirements.txt` is enough.
Optional, for better semantic search (downloads a ~130 MB model once): `pip install -r services/ai/requirements-embeddings.txt`
into the same environment.

## 6. Create the three configuration files

Copy the examples:

```bash
# macOS / Linux
cp apps/api/.env.example apps/api/.env
cp services/ai/.env.example services/ai/.env
cp apps/web/.env.example apps/web/.env
```

```powershell
# Windows (PowerShell)
Copy-Item apps\api\.env.example apps\api\.env
Copy-Item services\ai\.env.example services\ai\.env
Copy-Item apps\web\.env.example apps\web\.env
```

Then edit **`apps/api/.env`** and set your connection string from step 2:

```
MONGODB_URI=mongodb+srv://USER:PASSWORD@cluster0.xxxxx.mongodb.net/hiremind?retryWrites=true&w=majority
```

The other defaults are right for local use:
- `AI_SERVICE_URL=http://127.0.0.1:8000`: keep `127.0.0.1`, not `localhost`.
- `MAIL_DRIVER=log`: emails (verification and reset links, invitations, reports) are printed in the API's console.

**Optional: an LLM key.** To have the AI write résumé structuring, summaries, insights and drafts with a real model,
set in **`services/ai/.env`** only:

```
LLM_PROVIDER=anthropic          # or openai / gemini
ANTHROPIC_API_KEY=your-key      # or OPENAI_API_KEY / GEMINI_API_KEY
```

Never commit `.env` files or paste keys into chats or documents (they're in `.gitignore`). Every feature falls back to
its rules/templates if the provider fails.

## 7. Load the demo data

```bash
npm run seed
```

This **erases** the database named in `MONGODB_URI` and loads the demo data set: companies, jobs, students, applications,
interviews, trust-and-safety cases, plans and subscriptions, and consented diversity data for the fairness report. It
prints the counts and the demo password. Run it again whenever you want a clean demo.

## 8. Start everything

```bash
npm run dev:all
```

You'll see three coloured logs: `web`, `api` and `ai`. Wait until the API prints `API listening on
http://localhost:4000` and the AI service prints `Application startup complete`.

Open **http://localhost:5173**.

To run the parts in separate terminals instead (handy for reading logs):

```bash
npm run dev -w @hiremind/api     # terminal 1
npm run dev:ai                   # terminal 2
npm run dev -w @hiremind/web     # terminal 3
```

## 9. Check that it works

1. http://127.0.0.1:8000/health shows `"status":"ok"` and, under `"parsing"`, `pdf`, `docx` (and `ocr` if Tesseract is installed).
2. http://localhost:4000/api/health shows `"db":"up"` and `"ai":"up"`.
3. The home page's status bar reads **API online · Database up · AI service up**.
4. Sign in with a demo account (every one uses the password **`Demo@12345`**; the sign-in page has one-click buttons):

| Panel | Email | Try |
| --- | --- | --- |
| Student | `ayesha.khan@mail.example.com` | Find jobs → open a job → see why it matches → Apply |
| Recruiter (owner) | `bilal.ahmed@nexora.example.com` | Jobs → applicants ranked by AI → Analytics → Reports |
| Super Admin | `sana.mirza@hiremind.example.com` | Overview briefing → Configuration → Job moderation |

## 10. Run the tests (optional)

Use a **separate** database for tests: they erase it.

```bash
# API (needs MongoDB)
MONGODB_URI_TEST=mongodb://localhost:27017/hiremind_test npm test -w @hiremind/api
#   Windows PowerShell:  $env:MONGODB_URI_TEST="mongodb://localhost:27017/hiremind_test"; npm test -w @hiremind/api

# AI service
cd services/ai && .venv/bin/python -m pytest -q && cd ../..
#   Windows:  cd services\ai; .venv\Scripts\python -m pytest -q; cd ..\..

# Web unit tests, build, and the "no demo data in the build" check
npm test -w @hiremind/web
npm run build -w @hiremind/web && npm run check:no-mock -w @hiremind/web

# End-to-end (Playwright): start the stack with test settings, seed, then
npx playwright install chromium        # once
npm run test:e2e
```

For end-to-end tests, the API needs `ENABLE_DEV_ROUTES=true MAIL_DRIVER=memory AUTH_RATE_LIMIT=1000 API_RATE_LIMIT=100000`
(add them to `apps/api/.env` on a test machine only), or let Playwright start everything:
`E2E_BACKEND=start E2E_MONGODB_URI=mongodb://localhost:27017/hiremind_e2e npm run test:e2e`.

## 11. Alternative: everything in Docker

With Docker Desktop installed, after step 6:

```bash
docker compose up --build                          # uses MONGODB_URI from apps/api/.env (e.g. Atlas)
docker compose --profile local-db up --build       # also runs MongoDB (set MONGODB_URI=mongodb://mongo:27017/hiremind)
docker compose exec api node src/scripts/seed.js   # load the demo data
```

Web: http://localhost:8080 · API docs: http://localhost:8080/api/docs · emails: http://localhost:8025 (Mailpit).
This also runs Redis (background jobs), a separate worker, and MinIO for file storage.

## 12. Troubleshooting

| Symptom | Fix |
| --- | --- |
| `npm install` fails with an engine error | Node is too old (Vite 8 and Mongoose 9 need 20.19+ or 22.12+). Install Node 22 LTS and reopen the terminal. |
| `[ai] No virtual environment…` or `No module named uvicorn` | Step 5 wasn't done, or packages went into another Python. Re-run the `pip install -r services/ai/requirements-dev.txt` line using the venv's own `pip`. |
| Résumé upload says “AI service unreachable” | Open http://127.0.0.1:8000/health. If there's no answer, read the `[ai]` lines in the `dev:all` output. Keep `AI_SERVICE_URL=http://127.0.0.1:8000` in `apps/api/.env`. Then press **Try again** on the résumé. |
| `"ocr": false` in the AI health page | Tesseract isn't installed or not on PATH. Only scanned PDFs need it. |
| Seed or API: `querySrv ENOTFOUND` / `ECONNREFUSED` | Atlas: check the connection string and that your IP is in *Network Access*; some networks block DNS SRV lookups, so use the “standard connection string” (`mongodb://…` with three hosts) from Atlas instead. Local: make sure the MongoDB service or Docker container is running. |
| `bad auth : authentication failed` | Wrong Atlas user/password, or the password has special characters that need URL-encoding. |
| “Couldn’t load data” right after signing in | The API can't reach MongoDB. Check `http://localhost:4000/api/health`. |
| Port already in use (5173, 4000 or 8000) | Another program (or an old `dev:all`) is using it. Close it, or on macOS/Linux find it with `lsof -i :4000`; on Windows `netstat -ano \| findstr :4000`, then end that process. |
| You don't receive emails | With `MAIL_DRIVER=log`, emails aren't sent: the API console prints each one with its link. Docker uses Mailpit (http://localhost:8025). |
| “Too many failed sign-ins” | The account is locked for 15 minutes after 5 wrong passwords. An admin can unlock it (Students & recruiters → user menu), or run `npm run seed` for a clean demo. |
| “Your plan allows N active jobs” | Plan limits are enforced. As the admin, open Subscriptions and change the company's plan, or close a job. |
| A feature says “turned off by the platform administrator” | Admin → Configuration → Feature flags. |
| Windows: `running scripts is disabled on this system` | You don't need to activate the venv (the commands above call its Python directly). For npm itself: `Set-ExecutionPolicy -Scope CurrentUser RemoteSigned`. |

## 13. Updating to a newer version

```bash
git pull                      # or unzip the newer backup over a fresh folder
npm install
services/ai/.venv/bin/pip install -r services/ai/requirements-dev.txt   # Windows: services\ai\.venv\Scripts\pip …
npm run seed                  # only if you want fresh demo data (erases the database)
npm run dev:all
```

Compare your `.env` files with the `.env.example` files after an update: new settings appear there first.
