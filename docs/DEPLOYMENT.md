# Deployment (one VPS with Docker)

Tested on 2026-12-08: the production compose stack starts from a clean volume. MongoDB runs with authentication and a replica set, a transaction succeeds, the API reports itself healthy, and backup and restore were verified.

## 1. Server

- Any VPS with 2 vCPU and 4 GB RAM (for example a Hetzner CX22), running Ubuntu 24.04. The malware scanner (ClamAV) alone uses about 1.5 GB of that.
- Install Docker Engine and the compose plugin.
- Point your domain's A record at the server.
- Open ports 80 and 443 only.

## 2. Configure

```bash
git clone https://github.com/AbdelkarimDouadjia/FreelySlah.git /opt/freelyslah
```

```bash
cd /opt/freelyslah && cp .env.example .env && chmod 600 .env
```

Fill in `.env`:
- `JWT_KEY`: generate with `openssl rand -hex 48`.
- `MONGO_ROOT_PASSWORD`: generate with `openssl rand -hex 24`.
- `FRONTEND_URL`, `API_PUBLIC_URL`, `DOMAIN`.
- `ADMIN_EMAIL` and `ADMIN_PASSWORD`.
- Payment keys: start with Chargily **test** keys. See [PAYMENTS.md](PAYMENTS.md).
- Keep `ENABLE_MOCK_PAYMENTS=false`. The API refuses to start otherwise (unless `DEMO_MODE=true`).
- **Release gate.** Live (real-money) payments stay off until both `LIVE_PAYMENTS_APPROVED=true` and the provider is listed in `LIVE_PAYMENT_PROVIDERS` (for example `chargily`). A live API key alone enables nothing. Set these only after the legal and payment-model questions in [REMAINING_BLOCKERS.md](REMAINING_BLOCKERS.md) are settled. Withdrawals in production need the same approval.
- `DEMO_MODE=true` is for a public demo with seeded data only. It can't be combined with live payments: the API refuses to start.
- Keep `MALWARE_SCAN=clamav`. The API refuses to start without it (unless `DEMO_MODE=true`), and uploads are refused while the scanner is unreachable. See [FILE_STORAGE.md](FILE_STORAGE.md).
- `BACKUP_GPG_RECIPIENT`: the public key backups are encrypted to. Without it `deploy/backup.sh` refuses to run. See [OPERATIONS.md](OPERATIONS.md).

`.env` is git-ignored. Never commit it.

## 3. Start

```bash
docker compose --profile tls --profile scan up -d --build
```

```bash
docker compose ps
```

The first start initialises the replica set; this takes about 30 seconds. ClamAV needs a few more minutes to download its signatures; uploads are refused (503) until it is ready. Check that it worked:

```bash
curl -s https://your-domain/api/health
curl -s https://your-domain/api/health/ready   # 503 until MongoDB and, with scanning on, ClamAV are ready
```

## Upgrading an existing server whose database was created without a password

Before this release, MongoDB ran without authentication or a replica set. Setting a password on an existing data volume does not create the user. To migrate:
1. Run `docker compose exec mongo mongodump --archive --gzip > before-auth.archive.gz` (with the old stack still running).
2. Run `docker compose down`, then `docker volume rm freelyslah_mongo-data`.
3. Set `MONGO_ROOT_USER` and `MONGO_ROOT_PASSWORD` in `.env`, then run `docker compose up -d`.
4. Run `FORCE=yes deploy/backup.sh restore before-auth.archive.gz`, then `docker compose exec api node scripts/reconcile.js`.

Balances from before this release have no ledger entries. The reconcile script reports them as drift. Post one opening `adjustment` entry per affected user before going live (ask for a one-off script if needed).

## Updating

```bash
git pull && docker compose --profile tls --profile scan --profile monitoring up -d --build
```

Take a backup first (see [OPERATIONS.md](OPERATIONS.md)). To roll back, check out the previous commit and run the same command. If data was migrated, restore the backup taken before the update.

## Using MongoDB Atlas instead

Set `MONGO=mongodb+srv://…` in `.env`. Atlas clusters are replica sets, so transactions work. You can then remove the `mongo` service.

## Public demo: one service on Render

The public demo runs at https://freelyslah.onrender.com as a single Render web service (free plan, Frankfurt), built from `Dockerfile.render` on the `main` branch. That image builds the web app and serves it from the API (`WEB_DIR=/app/web`), so pages, `/api`, `/uploads` and `/socket.io` share one origin. This matters because `onrender.com` is a public suffix: two Render services count as different sites, and browsers that block third-party cookies (Brave, Safari) would drop the session cookie.

- Database: a free MongoDB Atlas M0 cluster in Paris, seeded with `node scripts/seed.js --reset`.
- Settings live in the Render dashboard: `NODE_ENV=production`, `DEMO_MODE=true`, `ENABLE_MOCK_PAYMENTS=true`, `EMAIL_VERIFICATION_REQUIRED=false`, `MALWARE_SCAN=off`, `AI_PROVIDER=rules`, `ASSISTANT_PROVIDERS=rules`, `FRONTEND_URL`, `API_PUBLIC_URL` and `CORS_ORIGINS` set to the site address, plus `MONGO`, `JWT_KEY`, `ADMIN_EMAIL` and `ADMIN_PASSWORD`. The secret values are kept outside the repository.
- Email: `BREVO_API_KEY` and `MAIL_FROM`. The API asks Brevo at start and every hour whether it accepts the key. If it doesn't, the admin overview says so, the log has "the mail service refuses this server", and the reset page tells visitors that no email can be sent. To replace a key: create one in Brevo, put it in `BREVO_API_KEY`, save (Render restarts), check the admin overview.
- People who are away get their unread notifications by email: 5 minutes after the news, at most one email an hour each, only to verified addresses, and at most `NOTIFICATION_MAIL_DAILY_LIMIT` (200) a day for the whole site. Each person chooses in Settings → Notifications.
- Payments are simulated; no Stripe or Chargily key is set. The site assistant answers from the help centre, because no AI provider key is set.
- Every push to the branch redeploys automatically. Health check: `/api/health`.
- Limits of the free plan: the service sleeps after about 15 minutes idle, so the first visit afterwards waits about 50 seconds. The disk is wiped at each restart, so `Dockerfile.render` sets `FILES_IN_DB=true` and uploads are kept in MongoDB (300 MB in all, 40 MB per account; the free cluster holds 512 MB). Use Cloudinary or the VPS setup for more.

## Not done yet

- No CD pipeline: CI (GitHub Actions) tests every push, deploying is by hand.
- No staging environment. Use a second VPS or a second compose project name, with Chargily test keys.
- Monitoring: Prometheus with alert rules is included (`--profile monitoring`, see [OPERATIONS.md](OPERATIONS.md#monitoring)), but alerts aren't sent anywhere until an Alertmanager receiver (email, Telegram…) is set up. Page crashes and server errors are listed in Admin → Errors. GitHub checks the public site every hour ([OPERATIONS.md](OPERATIONS.md#is-the-public-site-up)).
