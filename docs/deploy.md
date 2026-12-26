# Put Job Search Hunter on a server (private, for you and your friends)

One small server runs everything: the web app, the API, the worker, PostgreSQL, Redis and Caddy
(the front door that does HTTPS). Only people you invite can make an account.

Cost: about €8.26 a month with VAT: a netcup VPS 500 (2 CPU, 4 GB) on a 12-month contract in
"No preference Europe", plus the domain.

```text
friends' browsers / phones
        │  https
        ▼
  Caddy (ports 80, 443) ──── <domain> ──► web (Next.js)
                         └─ api.<domain> ──► api (RUN_MODE=api) ─┐
                                              worker ─────────────┤
                                              postgres, redis ◄───┘  (private, no open ports)
```

The files are in `deploy/`: `Dockerfile`, `docker-compose.prod.yml`, `Caddyfile`,
`.env.example` and `backup.sh`.

## 1. Buy a domain (you)

Any shop works (we use `jobsearchhunter.online`). The website is on the main domain
(`<domain>`) and the API on `api.<domain>`. Both must be on the same main domain, so your login
works for both. `app.<domain>` and `www.<domain>` forward to the main domain (`REDIRECT_DOMAINS`).
At the domain shop, point `@` (the main domain), `*` and `www` at the server's IP address.

## 2. Rent the server (you)

1. Make an SSH key on your PC (your "key" to the server). In PowerShell:

   ```powershell
   ssh-keygen -t ed25519      # press Enter for the defaults, choose a passphrase
   Get-Content $HOME\.ssh\id_ed25519.pub   # the line starting "ssh-ed25519 AAAA..."
   ```

2. Order a **VPS 500 G12.5** on [netcup.com](https://www.netcup.com/en/server/vps), location
   **No preference Europe** (the cheapest; any EU data centre is fine). netcup may check your identity first, so it can take a few hours.
3. In the **SCP** (server control panel), reinstall the server with **Ubuntu 24.04** and paste
   the `ssh-ed25519 ...` line when it asks for an SSH key.
4. In the **CCP** (customer control panel), accept the data processing agreement (AVV). The
   privacy policy says we have one.
5. Note the server's **IPv4 address** (shown in the SCP).
6. At your domain shop, add two DNS **A records** pointing at the server's IPv4 address:
   `app` and `api`.

## 3. Set up the server (once)

Log in from PowerShell (`ssh root@<server-ip>`), then:

```bash
# Updates, Docker and git
apt update && apt upgrade -y
curl -fsSL https://get.docker.com | sh
apt install -y git ufw

# Firewall: only SSH, HTTP and HTTPS come in
ufw allow 22/tcp && ufw allow 80/tcp && ufw allow 443/tcp && ufw allow 443/udp
ufw --force enable

# 4 GB of swap: building the web app needs more memory than the server has free
fallocate -l 4G /swapfile && chmod 600 /swapfile && mkswap /swapfile && swapon /swapfile
echo '/swapfile none swap sw 0 0' >> /etc/fstab

# The code
git clone https://github.com/mohamedfaizel/job-search-dashboard.git /opt/jobsearch
cd /opt/jobsearch/deploy
cp .env.example .env
```

Fill in `deploy/.env` with `nano .env`:

- The addresses already use `jobsearchhunter.online`. If the domain changes, change them all,
  including `REDIRECT_DOMAINS` and `SESSION_COOKIE_DOMAIN` (without it the login works but the web app sends you back to
  the login page).
- Make each password and secret with `openssl rand -hex 32` and paste it in. The same database and
  Redis passwords go into `DATABASE_URL` and `REDIS_URL`.
- Paste your JobsPipe token into `JOBHUNTER_API_TOKEN` (only for the first start).
- Paste your postal address into `NEXT_PUBLIC_LEGAL_ADDRESS` (lines split by `|`).
- Save a copy of the whole file in your password manager. Without `SETTINGS_KEY`, saved API keys
  can't be read again.

Start everything (the first build takes about 10 minutes):

```bash
docker compose -f docker-compose.prod.yml up -d --build
docker compose -f docker-compose.prod.yml ps        # all "running", migrate "exited (0)"
```

Open `https://jobsearchhunter.online`. Caddy gets the HTTPS certificate on the first visit.

## 4. Right after the first start

1. **Sign up first.** The first account is always allowed and becomes the admin.
2. Delete the `JOBHUNTER_API_TOKEN=...` line from `deploy/.env` (it is now in your account), then
   `docker compose -f docker-compose.prod.yml up -d`.
3. **Admin › Sign-up & access**: choose **Invite only** and make an invite link for each friend.
   (Sign-up starts closed, and closed also blocks invite links.)
4. Each friend adds their own job-site and AI keys in **Settings › API keys**.

## 5. Nightly backup

```bash
crontab -e
# add this line: every night at 03:15
15 3 * * * /opt/jobsearch/deploy/backup.sh >> /opt/jobsearch/deploy/backups/backup.log 2>&1
```

It keeps 14 days of database copies in `deploy/backups`. Those sit on the server's own disk, so
once a week copy them to your PC as well (PowerShell):

```powershell
mkdir D:\JobSearchBackups -Force
scp "root@<server-ip>:/opt/jobsearch/deploy/backups/*.dump" D:\JobSearchBackups\
```

A snapshot in netcup's SCP before big updates is a good extra. Test a restore once
(`backup.sh` shows how). Redis needs no backup: if it loses its data,
`docker compose -f docker-compose.prod.yml exec api node dist/queue-cli.js rebuild` fills it again.

## 6. Gmail and Calendar (optional)

In [Google Cloud Console](https://console.cloud.google.com/) › your OAuth client:

1. Add the redirect URI `https://api.<domain>/gmail/callback`.
2. Add your domain under the consent screen's authorized domains.
3. Set publishing status to **In production**. In "Testing", Google signs people out after 7 days.
4. Put the client id and secret in `deploy/.env` and restart.

The app is not verified by Google. Friends see a "Google hasn't verified this app" warning once
and click **Advanced › Go to …**. Up to 100 people can connect Gmail this way.

## 7. Phone app

**Android** (free): build an install file (APK) that points at your server.

```powershell
cd apps\mobile
npx eas-cli env:create --name EXPO_PUBLIC_API_URL --value https://api.<domain>/graphql --environment preview --visibility plaintext
npx eas-cli build --platform android --profile preview
```

When it finishes, Expo shows a download link. Send it to friends; they allow "install unknown
apps" once. After app changes, build again and send the new link. If you already had your own
`apps/mobile/eas.json`, keep the `preview` part from this one.

### Updating the phone app

Most changes (screens, texts) reach phones by themselves with **Expo updates**: send them once,
and each phone downloads them in the background and shows **Update ready › Restart now**.

```powershell
cd apps\mobile
npx eas-cli update --channel preview --environment preview --message "What changed"
```

An update only reaches phones built with the same app `version` (in `apps/mobile/app.json`).
When the phone's own parts change (a new package in `apps/mobile/package.json`), raise that
version (for example `0.2.0` to `0.3.0`), build a new APK as above, and paste its version and
link in **Admin › Phone app**. It works at once: About us › Get the app shows the new download,
and phones on an older version show **New app version › Download APK**. (`PHONE_APK_VERSION` and
`PHONE_APK_URL` in `deploy/.env` still work when nothing is saved there.) An iPhone link (App
Store or TestFlight) goes in the same tab later.

**iPhone**: Apple charges $99 a year to share an app. Friends use the web app instead: open
`https://<domain>` in Safari › Share › **Add to Home Screen**.

## Extras: PDF designs and Resume-Matcher (optional)

Both run on the same server, inside Docker's private network (no open ports). Together they need
about 4 GB more disk and 1 GB more memory; the 4 GB swap file covers busy moments.

- **PDF designs** (`pdf-renderer`): resumes and cover letters in the template you pick. Without
  it, downloads are a plain PDF.
- **Resume-Matcher**: match score and tailored resumes. It uses each user's own AI key.

Add these lines to `deploy/.env`, then rebuild (the first build takes about 10 minutes):

```bash
cd /opt/jobsearch/deploy
echo "COMPOSE_PROFILES=tools" >> .env
echo "PDF_RENDERER_URL=http://pdf-renderer:8090" >> .env
echo "RESUME_MATCHER_URL=http://resume-matcher:3000" >> .env
docker compose -f docker-compose.prod.yml up -d --build
```

To switch them off again, delete the three lines and run the same `up -d --build`, then
`docker compose -f docker-compose.prod.yml --profile tools stop pdf-renderer resume-matcher`.

## Updating the server

After a PR is merged:

```bash
cd /opt/jobsearch && git pull
cd deploy && docker compose -f docker-compose.prod.yml up -d --build
```

New database migrations run by themselves (the `migrate` service) before the API starts.

## When something is wrong

```bash
docker compose -f docker-compose.prod.yml ps
docker compose -f docker-compose.prod.yml logs --tail 100 api worker web caddy
```

`https://api.<domain>/health` answers `{"status":"ok"}` when the API runs. A free uptime monitor
(for example UptimeRobot) can watch it and email you.
