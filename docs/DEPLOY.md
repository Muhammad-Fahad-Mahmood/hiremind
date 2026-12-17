# Deploying HireMind for free (Oracle Cloud + Atlas + Brevo + DuckDNS)

This puts the whole app on one free, always-on server, at an HTTPS address like `https://hiremind.duckdns.org`. It takes
about an hour the first time, most of it waiting for sign-ups and the first build. Nothing here costs money.

| Part | Service | Free allowance we use |
|---|---|---|
| Server (website, API, AI service) | Oracle Cloud **Always Free** ARM VM | 2 OCPU, up to 12 GB RAM, 50 GB disk |
| Database | MongoDB **Atlas** free cluster | Enough for testing (one free cluster per project) |
| Email (verification, invites, resets) | **Brevo** | 300 emails a day |
| Web address + HTTPS | **DuckDNS** subdomain + Let's Encrypt (automatic) | Free |

How it fits together: Caddy (HTTPS) on the server sends `/api` to the API and everything else to the React app, so the
browser sees one address (the sign-in cookie needs that). Files you upload stay on the server's disk. The database is in
Atlas. Everything restarts by itself after a reboot.

> **Secrets:** your Atlas password, Brevo key and DuckDNS token are typed only into the server, when the setup script
> asks. Never paste them into chat, GitHub, or a screenshot.

---

## 1. Create the free accounts (about 20 minutes)

**MongoDB Atlas** (you may already have one)
1. At https://cloud.mongodb.com create a project (e.g. *HireMind Live*) and a **free** cluster. Choose **AWS, Mumbai
   (ap-south-1)**, close to the server and to Pakistan.
2. *Database Access* → add a database user with a password (letters and numbers only is easiest).
3. *Network Access* → add IP address. For now choose **Allow access from anywhere (0.0.0.0/0)**; in step 6 you replace
   it with the server's IP.
4. *Connect* → *Drivers* → copy the connection string. Replace `<db_password>` with the password, and put the database
   name before the `?`: `...mongodb.net/hiremind?retryWrites=true&w=majority`. Keep it for step 6.

**Brevo** (email)
1. Sign up at https://www.brevo.com (free plan).
2. *Senders, domains & dedicated IPs* → *Senders* → add your email (e.g. your Gmail) and verify it from the email Brevo sends.
3. *SMTP & API* → *SMTP* tab → note the **login** (looks like `1234ab@smtp-brevo.com`) and create an **SMTP key**.
   Keep both for step 6.

**DuckDNS** (your address)
1. Sign in at https://www.duckdns.org (with Google or GitHub).
2. Add a sub domain, e.g. `hiremind` → you get `hiremind.duckdns.org`. Leave the IP for now.
3. The **token** is shown at the top of the page. Keep it for step 6.

## 2. Create the Oracle Cloud server (about 20 minutes)

1. Sign up at https://signup.oraclecloud.com. Use a real Visa/Mastercard (not prepaid or virtual); Oracle places a small
   temporary hold to verify it and doesn't charge you.
   **Home region:** pick one close to Pakistan, e.g. **India West (Mumbai)**, **India South (Hyderabad)** or **UAE East
   (Dubai)**. You can't change it later, and free servers can only be made in the home region.
2. Wait for the "your account is ready" email, then sign in.
3. Menu → *Compute* → *Instances* → **Create instance**:
   - **Name:** `hiremind`
   - **Image:** *Change image* → **Canonical Ubuntu 24.04** (not "Minimal")
   - **Shape:** *Change shape* → *Ampere* → **VM.Standard.A1.Flex**, **2 OCPUs**, **8 GB memory**. It must say
     *Always Free-eligible*.
   - **Networking:** keep the default new network, and make sure **Assign a public IPv4 address** is on
   - **SSH keys:** *Generate a key pair for me* → **Download private key** (keep this file safe; it's how you log in)
   - **Boot volume:** leave the default
   - Click **Create**. If you see *Out of capacity*, try another *Availability domain* in the same form, or try again
     an hour later. That's common and not your fault.
4. When it's *Running*, copy its **Public IP address**.

Why 8 GB and not 12: HireMind needs about 2 GB. Oracle may reclaim a free server whose CPU, network **and** memory all
stay under 20% for a week, so a smaller VM keeps the app's normal memory use above that line. 8 GB is still plenty.

## 3. Open the web ports in Oracle (5 minutes)

Instance page → *Primary VNIC* → the **Subnet** link → its **Security List** (*Default Security List for ...*) →
**Add Ingress Rules**, twice:

| Source CIDR | IP Protocol | Destination Port Range |
|---|---|---|
| `0.0.0.0/0` | TCP | `80` |
| `0.0.0.0/0` | TCP | `443` |

(Port 22 for SSH is already open. The setup script opens 80/443 in the server's own firewall too.)

## 4. Point your DuckDNS name at the server

On duckdns.org paste the server's public IP next to your sub domain and click **update ip**. (The setup script keeps it
up to date afterwards.)

## 5. Log in to the server

On Windows use **PowerShell**; on macOS/Linux the Terminal. Replace the file name and IP with yours:

```bash
ssh -i C:\Users\you\Downloads\ssh-key-2026-12-17.key ubuntu@YOUR.SERVER.IP
```

- *"UNPROTECTED PRIVATE KEY FILE"* (Windows): run once
  `icacls C:\Users\you\Downloads\ssh-key-2026-12-17.key /inheritance:r /grant:r "$($env:USERNAME):(R)"`, then retry.
- macOS/Linux: `chmod 600 ~/Downloads/ssh-key-*.key` first.
- Type `yes` the first time it asks about the fingerprint.

## 6. Run the setup script (about 10 minutes)

```bash
git clone https://github.com/Muhammad-Fahad-Mahmood/hiremind.git
bash hiremind/deploy/setup-server.sh
```

It updates the server, installs Docker, opens ports 80/443, adds swap, then asks for:

| It asks | You type |
|---|---|
| Domain | `hiremind.duckdns.org` (yours) |
| Your email | for HTTPS certificate notices |
| DuckDNS token | from step 1 (hidden) |
| MongoDB Atlas connection string | from step 1 (hidden) |
| Brevo SMTP login, SMTP key, sender email | from step 1 (key hidden) |

It generates the other secrets itself and writes them to `deploy/api.env` and `deploy/ai.env`, which only your server user
can read. It also schedules a daily backup.

**Now lock Atlas to your server:** in Atlas *Network Access*, add the server's public IP and delete `0.0.0.0/0`.

## 7. Start HireMind

```bash
exit                                   # log out once so Docker works without sudo
ssh -i ...key ubuntu@YOUR.SERVER.IP    # log in again
cd ~/hiremind/deploy && ./deploy.sh
```

The first build takes 10–15 minutes. It ends with `Live: https://hiremind.duckdns.org`.

## 8. Create the super admin

```bash
cd ~/hiremind/deploy
docker compose exec api node src/scripts/create-admin.js --email you@example.com --name "Your Name"
```

It asks for the password twice, without showing it (10+ characters, with a letter and a number). Then open your address,
sign in with that email, and you land on the admin panel. Create everything else from the app, as in the test guide:
companies register as Recruiter, the admin verifies them, owners invite their team.

## 9. Check it works (5 minutes)

- [ ] `https://` address opens with a padlock; the sign-in page shows no demo-account buttons
- [ ] Register a student with a real email: the verification email arrives (check spam the first time)
- [ ] Upload a resume: the *Review what AI extracted* dialog appears
- [ ] Register a recruiter, verify the company as admin, publish a job, apply as the student
- [ ] Admin → *AI operations* shows the AI service healthy

---

## Everyday operations

**Update to the latest version** (after a pull request is merged into `main`):
```bash
cd ~/hiremind/deploy && ./deploy.sh
```
Data, uploads and configuration are kept. To go back to an earlier version: `./deploy.sh <commit or tag>`.

**See what's happening:**
```bash
cd ~/hiremind/deploy
docker compose ps                 # are all four running and healthy?
docker compose logs -f api        # live API log (Ctrl+C to stop); also: ai, web, caddy
docker stats --no-stream          # memory and CPU per service
```

**Restart:** `docker compose restart api` (one service) or `docker compose up -d` (all). After a server reboot
everything starts by itself.

**Change a setting or add an LLM key later:** edit `deploy/api.env` or `deploy/ai.env` with `nano`, then `./deploy.sh`.

## Backups

Every night at 03:00 the server saves the database and the uploaded files to `~/hiremind-backups` (the newest 7 of
each). Run one now with `~/hiremind/deploy/backup.sh`. To copy them to your PC (from your PC):
`scp -i ...key ubuntu@YOUR.SERVER.IP:hiremind-backups/* .`

Restore (overwrites the current data):
```bash
cd ~/hiremind/deploy
URI=$(grep '^MONGODB_URI=' api.env | cut -d= -f2- | tr -d "'")
docker run --rm -v ~/hiremind-backups:/backup mongo:7 mongorestore --drop --gzip --uri="$URI" --archive=/backup/db-YYYYMMDD-HHMM.archive.gz
docker run --rm -v hiremind_uploads:/data -v ~/hiremind-backups:/backup alpine sh -c "cd /data && tar xzf /backup/uploads-YYYYMMDD-HHMM.tgz"
```

## Troubleshooting

| Problem | Fix |
|---|---|
| Site doesn't open; `deploy.sh` says HTTPS isn't answering | Ports 80/443 open in step 3? DuckDNS IP = server IP? `docker compose logs caddy` shows the certificate error. |
| `api` unhealthy, log says *MongoServerSelectionError* | The Atlas IP list doesn't include the server's IP, or the connection string/password is wrong (`nano deploy/api.env`, then `./deploy.sh`). |
| `api` exits: *Refusing to start: set JWT_ACCESS_SECRET...* | `api.env` still has empty secrets; delete it and run `setup-server.sh` again. |
| No emails arrive | Check spam; is `MAIL_FROM` the exact sender verified in Brevo? `docker compose logs api | grep -i email` shows the error. Admin → *Notifications & email* lists each email. |
| Signed out after refresh | Use the `https://` address, not the IP. |
| *Out of capacity* creating the VM | Another availability domain, or retry later (step 2). |
| Oracle emails that the instance is idle | Use the app (testers) or start it again from the console; it's stopped, not deleted. See step 2 for sizing. |
| Out of disk | `docker system prune -af` removes old images (not your data). |

## What it costs

Nothing, as long as you stay on Oracle's **Always Free** resources (the instance shape says *Always Free-eligible*). You
get a 30-day trial credit too; after it ends, Always Free resources keep running. Don't upgrade the account to *Pay As
You Go* unless you mean to pay for more.
