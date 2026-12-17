#!/usr/bin/env bash
# One-time setup of a fresh Ubuntu server (Oracle Cloud Always Free ARM VM, Ubuntu 22.04/24.04) for HireMind.
#   curl -fsSL https://raw.githubusercontent.com/Muhammad-Fahad-Mahmood/hiremind/main/deploy/setup-server.sh -o setup-server.sh
#   bash setup-server.sh
# It installs Docker, opens ports 80/443 in the server's firewall, adds swap, clones the app, keeps a DuckDNS name
# pointed at this server, and writes the three config files in deploy/ (asking you for the values; secrets are typed
# hidden and generated where possible). Safe to run again: it keeps files that already exist.
set -euo pipefail

REPO_URL="${REPO_URL:-https://github.com/Muhammad-Fahad-Mahmood/hiremind.git}"
APP_DIR="${APP_DIR:-$HOME/hiremind}"
say() { printf '\n\033[1m==> %s\033[0m\n' "$*"; }
ask() { local v; read -r -p "$1: " v; printf '%s' "$v"; }
ask_secret() { local v; read -r -s -p "$1 (hidden): " v; echo >&2; printf '%s' "$v"; }
rand() { openssl rand -base64 48 | tr -d '\n/+=' | cut -c1-48; }

[ "$(id -u)" -eq 0 ] && { echo "Run this as your normal user (e.g. ubuntu), not root. It uses sudo where needed."; exit 1; }

say "Updating the system and installing tools"
sudo apt-get update -y
sudo DEBIAN_FRONTEND=noninteractive apt-get upgrade -y
sudo DEBIAN_FRONTEND=noninteractive apt-get install -y git curl ca-certificates openssl cron iptables-persistent

if ! command -v docker >/dev/null; then
  say "Installing Docker"
  curl -fsSL https://get.docker.com | sudo sh
fi
sudo usermod -aG docker "$USER"
sudo systemctl enable --now docker

say "Opening ports 80 and 443 in the server firewall"
# Oracle's Ubuntu images reject everything except SSH by default. (You also open them in the cloud console: DEPLOY.md step 3.)
for p in 80 443; do
  sudo iptables -C INPUT -p tcp --dport "$p" -m state --state NEW -j ACCEPT 2>/dev/null \
    || sudo iptables -I INPUT -p tcp --dport "$p" -m state --state NEW -j ACCEPT
done
sudo iptables -C INPUT -p udp --dport 443 -j ACCEPT 2>/dev/null || sudo iptables -I INPUT -p udp --dport 443 -j ACCEPT
sudo netfilter-persistent save

if [ ! -f /swapfile ]; then
  say "Adding 2 GB of swap (room for building the images)"
  sudo fallocate -l 2G /swapfile && sudo chmod 600 /swapfile && sudo mkswap /swapfile && sudo swapon /swapfile
  echo '/swapfile none swap sw 0 0' | sudo tee -a /etc/fstab >/dev/null
fi

say "Getting the app"
if [ -d "$APP_DIR/.git" ]; then git -C "$APP_DIR" pull --ff-only; else git clone "$REPO_URL" "$APP_DIR"; fi
cd "$APP_DIR/deploy"
chmod +x deploy.sh backup.sh

say "Your web address"
if [ ! -f .env ]; then
  echo "Use your DuckDNS name (e.g. hiremind.duckdns.org) or your own domain."
  DOMAIN=$(ask "Domain (no https://)")
  ACME_EMAIL=$(ask "Your email (for HTTPS certificate notices)")
  printf 'DOMAIN=%s\nACME_EMAIL=%s\n' "$DOMAIN" "$ACME_EMAIL" > .env
else
  DOMAIN=$(grep '^DOMAIN=' .env | cut -d= -f2-)
  echo "Keeping deploy/.env (domain $DOMAIN)."
fi

if [[ "$DOMAIN" == *.duckdns.org ]] && [ ! -f "$HOME/duckdns/duck.sh" ]; then
  say "Keeping $DOMAIN pointed at this server (DuckDNS, every 5 minutes)"
  TOKEN=$(ask_secret "DuckDNS token (duckdns.org, top of the page after you sign in)")
  mkdir -p "$HOME/duckdns"
  printf '#!/bin/sh\ncurl -fsS "https://www.duckdns.org/update?domains=%s&token=%s&ip=" -o %s/duckdns/duck.log\n' \
    "${DOMAIN%.duckdns.org}" "$TOKEN" "$HOME" > "$HOME/duckdns/duck.sh"
  chmod 700 "$HOME/duckdns/duck.sh"
  "$HOME/duckdns/duck.sh" && echo "DuckDNS says: $(cat "$HOME/duckdns/duck.log") (OK = updated)"
  (crontab -l 2>/dev/null | grep -v duckdns/duck.sh; echo "*/5 * * * * $HOME/duckdns/duck.sh >/dev/null 2>&1") | crontab -
fi

say "App configuration (deploy/api.env and deploy/ai.env)"
if [ ! -f api.env ]; then
  INTERNAL=$(rand)
  MONGO=$(ask_secret "MongoDB Atlas connection string")
  SMTP_USER=$(ask "Brevo SMTP login (looks like 1234ab@smtp-brevo.com)")
  SMTP_PASS=$(ask_secret "Brevo SMTP key")
  FROM=$(ask "Sender email you verified in Brevo")
  # Values are written literally (connection strings contain & and ?, which sed would mangle).
  DOMAIN="$DOMAIN" MONGO="$MONGO" SMTP_USER="$SMTP_USER" SMTP_PASS="$SMTP_PASS" FROM="$FROM" INTERNAL="$INTERNAL" \
  JWT_A="$(rand)" JWT_R="$(rand)" FILE_S="$(rand)" python3 - <<'PY'
import os
e = os.environ
def q(v):
    # Single quotes: docker compose reads the value literally (no $ expansion, no # comments).
    if "'" in v or "\n" in v:
        raise SystemExit("A value contains a ' or a line break; change it (e.g. a new Atlas password) and run setup again.")
    return f"'{v}'"
def fill(src, dst, values):
    out = []
    for line in open(src):
        key = line.split("=", 1)[0]
        out.append(f"{key}={q(values[key])}\n" if not line.startswith("#") and "=" in line and key in values else line)
    open(dst, "w").write("".join(out))
fill("api.env.example", "api.env", {
    "APP_URL": f"https://{e['DOMAIN']}", "CORS_ORIGIN": f"https://{e['DOMAIN']}", "MONGODB_URI": e["MONGO"],
    "JWT_ACCESS_SECRET": e["JWT_A"], "JWT_REFRESH_SECRET": e["JWT_R"], "FILE_URL_SECRET": e["FILE_S"],
    "AI_SERVICE_KEY": e["INTERNAL"], "SMTP_USER": e["SMTP_USER"], "SMTP_PASS": e["SMTP_PASS"],
    "MAIL_FROM": f"HireMind AI <{e['FROM']}>"})
fill("ai.env.example", "ai.env", {"INTERNAL_KEY": e["INTERNAL"]})
PY
  chmod 600 api.env ai.env .env
  echo "Wrote api.env and ai.env (secrets generated; only you can read these files)."
else
  echo "Keeping the existing api.env and ai.env."
fi

say "Daily backup at 03:00 (database + uploaded files, last 7 kept, in ~/hiremind-backups)"
(crontab -l 2>/dev/null | grep -v deploy/backup.sh; echo "0 3 * * * $APP_DIR/deploy/backup.sh >> $HOME/hiremind-backup.log 2>&1") | crontab -

say "Done. Next:"
cat <<EOF
  1. Log out and back in (so Docker works without sudo):  exit   then ssh in again
  2. Start the app:                                          cd $APP_DIR/deploy && ./deploy.sh
  3. Create the super admin:                                 docker compose exec api node src/scripts/create-admin.js --email YOU@example.com --name "Your Name"
  4. Open https://$DOMAIN
EOF
