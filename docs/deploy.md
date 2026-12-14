# Put Job Search Hunter on a server (private, for you and your friends)

One small server runs everything: the web app, the API, the worker, PostgreSQL, Redis and Caddy
(the front door that does HTTPS). Only people you invite can make an account.

Cost: about €7 a month (Hetzner CX23 server with IPv4, plus a domain). Hetzner's own server
backups add 20% of the server price, about €1.10.

```text
friends' browsers / phones
        │  https
        ▼
  Caddy (ports 80, 443) ── app.<domain> ──► web (Next.js)
                         └─ api.<domain> ──► api (RUN_MODE=api) ─┐
                                              worker ─────────────┤
                                              postgres, redis ◄───┘  (private, no open ports)
```

The files are in `deploy/`: `Dockerfile`, `docker-compose.prod.yml`, `Caddyfile`,
`.env.example` and `backup.sh`.

## 1. Buy a domain (you)

Any shop works (for example INWX, Namecheap or Hetzner). You only need two addresses on it,
`app.<domain>` and `api.<domain>`. Both must be on the same main domain, so your login works for
both.

## 2. Rent the server (you)

1. Make an account on [hetzner.com/cloud](https://www.hetzner.com/cloud).
2. **Security › SSH keys**: add your public key. On Windows, in PowerShell:

   ```powershell
   ssh-keygen -t ed25519      # press Enter for the defaults, choose a passphrase
   Get-Content $HOME\.ssh\id_ed25519.pub   # copy this text into Hetzner
   ```

3. **Create server**: location Nuremberg or Falkenstein, image **Ubuntu 24.04**, type **CX23**
   (2 CPU, 4 GB). Tick your SSH key and **Backups**. If CX23 is sold out, wait a day or take CX33.
4. **Firewalls › Create firewall**: allow inbound TCP 22, TCP 80, TCP 443 and UDP 443 only.
   Apply it to the server.
5. In your Hetzner account settings ([accounts.hetzner.com](https://accounts.hetzner.com)), find the
   data processing agreement (AVV) and accept it.
   The privacy policy says we have one.
6. At your domain shop, add two DNS **A records** pointing at the server's IPv4 address:
   `app` and `api`.

## 3. Set up the server (once)

Log in from PowerShell (`ssh root@<server-ip>`), then:

```bash
# Updates, Docker and git
apt update && apt upgrade -y
curl -fsSL https://get.docker.com | sh
apt install -y git

# 4 GB of swap: building the web app needs more memory than the server has free
fallocate -l 4G /swapfile && chmod 600 /swapfile && mkswap /swapfile && swapon /swapfile
echo '/swapfile none swap sw 0 0' >> /etc/fstab

# The code
git clone https://github.com/mohamedfaizel/job-search-dashboard.git /opt/jobsearch
cd /opt/jobsearch/deploy
cp .env.example .env
```

Fill in `deploy/.env` with `nano .env`:

- The addresses already use `jobsearchhunter.online`. If the domain changes, change them all.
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

Open `https://app.jobsearchhunter.online`. Caddy gets the HTTPS certificate on the first visit.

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

It keeps 14 days of database copies in `deploy/backups`. Hetzner's server backups copy the
whole server, backups included, so they are also stored off the disk. Test a restore once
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

**iPhone**: Apple charges $99 a year to share an app. Friends use the web app instead: open
`https://app.<domain>` in Safari › Share › **Add to Home Screen**.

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
