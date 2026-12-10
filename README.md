# FreelySlah

A marketplace for Algerian freelancers and sellers. Clients hire freelancers for **services** (gigs), post **projects** that freelancers bid on, and buy physical or digital **products** from seller stores. Money is held in **escrow** until the buyer accepts the delivery. Prices are in **DZD**.

Stack: MongoDB · Express · React (Vite, Tailwind, React Query) · Node.js · Socket.IO · Docker

## Features

| Area | What works |
| --- | --- |
| Accounts | Email/password signup and login (httpOnly JWT cookie), Google sign-in (Firebase), forgot/reset password by email, onboarding wizard, buyer ↔ seller mode switch |
| Services | Create, edit and pause gigs with 3 pricing tiers and a gallery, search and filters, checkout |
| Projects | Clients post projects with attachments; freelancers send proposals; the client hires a freelancer and pays into escrow |
| Team projects | One budget split into roles (for example designer, developer, marketer); each role is hired and paid separately; the platform blocks hires that go over the budget; the team gets a group chat |
| Supervisor (intermediary) | The client can hire an optional, independent, experienced supervisor (not FreelySlah) and reserve a percentage of the budget (1–30 %) for the supervision fee. The supervisor sees every proposal, recommends candidates and joins the team chat |
| Matching | New projects notify the best-matching freelancers (skills, categories, rating, wilaya); clients see recommended freelancers and invite them; freelancers get a "Best matches for you" feed |
| AI recommendations | From a title and description, Claude suggests the category, the skills, whether a team is needed, the roles with a budget split, and whether a supervisor is worth it (a keyword planner is used when no API key is set) |
| Near me | Services, products and talent can be filtered by wilaya, with a one-click "Near me" filter |
| Products | Seller stores, product catalog, cart, checkout with delivery address (58 wilayas), invoices |
| Orders | Escrow flow: paid → in progress → delivered → completed, with revision requests, cancellation and disputes; reviews and ratings after completion |
| Payments | **Chargily Pay** (CIB / EDAHABIA), **Stripe** (international cards, converted from DZD), **cash on delivery**, plus a test-payment mode for demos |
| Wallet | Seller earnings (after the platform fee), pending vs. available balance, payout methods (CCP, BaridiMob, bank), withdrawal requests |
| Messaging | Real-time chat, typing indicator, online presence, unread counters |
| Notifications | Real-time in-app notifications for orders, proposals, messages and payouts |
| Admin | Dashboard, users (suspend, verify, roles), orders and disputes (refund or release), withdrawals, content moderation, news, contact messages |
| Platform | Rate limiting, Helmet, input validation (zod), HTML sanitising, code-split frontend, health check, Docker deployment |

## Documentation

| Document | What's in it |
| --- | --- |
| [docs/audit/CURRENT_STATE.md](docs/audit/CURRENT_STATE.md) | Independent audit: findings, evidence, what's fixed, prioritised backlog |
| [docs/RELEASE_READINESS.md](docs/RELEASE_READINESS.md) | Readiness for demo, private beta, public beta and live payments |
| [docs/REQUIREMENTS_TRACEABILITY.md](docs/REQUIREMENTS_TRACEABILITY.md) | Original thesis and pitch requirements mapped to code and tests |
| [docs/PAYMENTS.md](docs/PAYMENTS.md) | Payment methods, the "escrow" caveat, refunds, webhooks |
| [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) | Structure and design decisions |
| [docs/SECURITY.md](docs/SECURITY.md) | Controls in place and known gaps |
| [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md) / [docs/OPERATIONS.md](docs/OPERATIONS.md) | Server setup, upgrades, backups, reconciliation, daily admin work |
| [docs/AI_EVALUATION.md](docs/AI_EVALUATION.md) | What the AI and matching do today, and the evaluation plan |
| [docs/REMAINING_BLOCKERS.md](docs/REMAINING_BLOCKERS.md) | What only you (or a provider or lawyer) can unblock |

## Project layout

```
api/        Express REST API + Socket.IO (Node 20, ESM)
frontend/   React app (Vite), served by nginx in production
e2e/        Browser smoke test (Playwright)
deploy/     Caddyfile for automatic HTTPS
docker-compose.yml
```

## Local development

Requirements: Node 20+ and MongoDB running as a **replica set**, because money operations use transactions. A single node is enough:

```bash
docker run -d -p 27017:27017 --name mongo mongo:7 --replSet rs0 --bind_ip_all
```

```bash
docker exec mongo mongosh --quiet --eval 'rs.initiate({_id:"rs0",members:[{_id:0,host:"127.0.0.1:27017"}]})'
```

A plain standalone MongoDB still works for development, but without transactions. The API prints a warning, and the concurrency tests can fail.

```bash
npm run install:all
```

```bash
cp api/.env.example api/.env
```

```bash
npm run seed
```

```bash
npm run dev:api
```

In a second terminal:

```bash
npm run dev:web
```

Open http://localhost:5173. The Vite dev server proxies `/api`, `/uploads` and `/socket.io` to the API on port 8800.

Demo accounts created by the seed script (password `password123`):

| Role | Email |
| --- | --- |
| Client | client@demo.freelyslah.com |
| Freelancer | amina@demo.freelyslah.com |
| Store owner | ahmed@demo.freelyslah.com |

An admin is created on boot from `ADMIN_EMAIL` / `ADMIN_PASSWORD`, or later with `npm --prefix api run create-admin`.

In development, without payment keys, checkout offers **Test payment** (`ENABLE_MOCK_PAYMENTS=true`) and cash on delivery.

### Checks

```bash
npm test
```

```bash
npm run lint
```

```bash
BASE_URL=http://localhost:5173 ADMIN_EMAIL=you@example.com ADMIN_PASSWORD=secret npm run e2e
```

The e2e smoke test needs Playwright (`npm i -g playwright && npx playwright install chromium`), seeded demo data and test payments turned on. It browses the public pages, then buys a service with a test payment and a product with cash on delivery, and opens the admin panel.

```bash
BASE_URL=http://localhost:5173 node e2e/collaboration.mjs
```

The collaboration test posts a team project with the AI helper, invites a recommended freelancer, applies from the freelancer's "Best matches" feed, hires within the budget and checks the team chat.

## Production deployment (one VPS with Docker)

1. Install Docker on the server, point your domain's DNS A record to it, and clone the repository.
2. Create the configuration:
   ```bash
   cp .env.example .env
   ```
   Fill in at least `DOMAIN`, `FRONTEND_URL`, `API_PUBLIC_URL`, `JWT_KEY` (`openssl rand -hex 48`), `ADMIN_EMAIL` and `ADMIN_PASSWORD`, plus the payment, SMTP and (optional) Cloudinary and Firebase keys.
3. Start with automatic HTTPS (Caddy + Let's Encrypt). In `.env` set `WEB_PORT=8080` and `TRUST_PROXY=2`, then:
   ```bash
   docker compose --profile tls up -d --build
   ```
   If TLS is terminated elsewhere (Cloudflare, an existing reverse proxy), keep `WEB_PORT=80` and `TRUST_PROXY=1` and run:
   ```bash
   docker compose up -d --build
   ```
4. Check it is up:
   ```bash
   curl https://your-domain/api/health
   ```

The stack runs `mongo` (data in the `mongo-data` volume), `api` (uploads in the `uploads` volume when Cloudinary is not configured), `web` (nginx serving the React build and proxying the API and websockets), and, with the `tls` profile, `caddy`.

Update the deployment:

```bash
git pull && docker compose --profile tls up -d --build
```

Back up (and restore) the database, and check wallets against the ledger. See [docs/OPERATIONS.md](docs/OPERATIONS.md):

```bash
deploy/backup.sh backup
```

```bash
docker compose exec api node scripts/reconcile.js
```

### Payment webhooks

Payments are confirmed by webhook, so register these URLs with each provider:

| Provider | Webhook URL | Events |
| --- | --- | --- |
| Chargily Pay | `https://your-domain/api/payments/webhook/chargily` | `checkout.paid`, `checkout.failed` (signed with your secret key) |
| Stripe | `https://your-domain/api/payments/webhook/stripe` | `checkout.session.completed`, `checkout.session.async_payment_succeeded`, `checkout.session.async_payment_failed`, `checkout.session.expired` (put the signing secret in `STRIPE_WEBHOOK_SECRET`) |

Keep `ENABLE_MOCK_PAYMENTS=false` in production.

### Configuration reference

All API settings, with comments, are in [`api/.env.example`](api/.env.example), and frontend build settings are in [`frontend/.env.example`](frontend/.env.example). In Docker, both come from the root [`.env.example`](.env.example).

| Setting | Required | Purpose |
| --- | --- | --- |
| `JWT_KEY` | yes | Signs session tokens (32+ characters) |
| `MONGO_ROOT_USER`, `MONGO_ROOT_PASSWORD` | yes (bundled DB) | Login for the bundled MongoDB, which runs as a replica set with authentication |
| `MONGO` | optional | Use another MongoDB instead (e.g. Atlas). It must support transactions (replica set) |
| `ENABLE_MOCK_PAYMENTS` | dev only | Test-payment button. Production refuses to start when it's on |
| `RESERVATION_MINUTES` | optional | How long an unpaid order holds its budget or stock (default 60) |
| `FRONTEND_URL`, `API_PUBLIC_URL` | yes | Public URLs used in emails, payment redirects and CORS |
| `CHARGILY_SECRET_KEY` | for CIB/EDAHABIA | Chargily Pay V2 secret key; `CHARGILY_MODE=test` or `live` |
| `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET` | for cards | Stripe; amounts are converted with `STRIPE_DZD_RATE` |
| `SMTP_*`, `MAIL_FROM`, `CONTACT_INBOX` | recommended | Password reset and contact form emails |
| `CLOUDINARY_*` | optional | Image and file hosting; without it files are stored on disk |
| `MALWARE_SCAN`, `CLAMAV_HOST`, `CLAMAV_PORT` | yes in production | Scan every upload with ClamAV (`docker compose --profile scan`). Production refuses to start without it, except the local demo; uploads are refused while the scanner is down |
| `BACKUP_GPG_RECIPIENT` | yes in production | Key backups are encrypted to; `deploy/backup.sh` refuses to back up in clear outside the local demo |
| `FIREBASE_PROJECT_ID`, `VITE_FIREBASE_*` | optional | "Continue with Google" |
| `ANTHROPIC_API_KEY`, `ANTHROPIC_MODEL` | optional | AI project recommendations; without a key a keyword planner is used |
| `PLATFORM_FEE_PERCENT`, `MIN_WITHDRAWAL` | optional | Business rules (defaults: 10 %, 1000 DZD) |

## API overview

All endpoints are under `/api`. List endpoints accept `page` and `limit` and return the total in the `X-Total-Count` header.

`auth` · `users` · `gigs` · `products` · `projects` · `proposals` · `orders` · `payments` · `wallet` · `reviews` · `conversations` · `messages` · `notifications` · `news` · `contact` · `uploads` · `meta` · `admin` · `health`

## License

ISC
