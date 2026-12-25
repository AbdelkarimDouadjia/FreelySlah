# FreelySlah

A marketplace for Algerian freelancers, local professionals and sellers. Clients buy **services**,
post **projects** that a single freelancer or a **team** takes on, book **appointments** with
on-site professionals, and buy **products** from seller stores. Money is held by the platform
until the buyer accepts the work, and prices are in **DZD**. The interface is in French, Arabic
(right-to-left) and English.

Stack: MongoDB (replica set, transactions) · Express · React (Vite, Tailwind, React Query) ·
Node.js · Socket.IO · Docker · Python/OR-Tools (evaluation only).

> **Status: public demo at [freelyslah.onrender.com](https://freelyslah.onrender.com), not a
> commercial launch.** The people and listings there are made up and payments are simulated. Live
> payments wait for legal approval of the payment model. Nothing has been tested with real
> users yet, and all evaluation data is synthetic or self-labelled. The first page can take
> about 50 seconds when the free host was asleep. See
> [docs/RELEASE_READINESS.md](docs/RELEASE_READINESS.md) and
> [docs/REMAINING_BLOCKERS.md](docs/REMAINING_BLOCKERS.md).

**Try it on your computer:** run
`powershell -ExecutionPolicy Bypass -File deploy\local\start.ps1` on Windows, or
`bash deploy/local/start.sh`. It needs only Docker and gives you demo data and test payments
([docs/RUN_LOCALLY.md](docs/RUN_LOCALLY.md)).

## What it does

### Matching and AI

| Area | What works | Details |
|---|---|---|
| Multilingual retrieval | Freelancers are ranked for a project with a hybrid of BM25 and a hand-built concept lexicon (French, Arabic, Darija in Arabic script and arabizi, English), plus category, rating and distance. On the synthetic seed set, nDCG@10 is 0.96 with the right category and 0.89 without one, where the keyword baseline collapses. | [AI_EVALUATION.md](docs/AI_EVALUATION.md) |
| Matching at scale | A stored index with exact platform-wide document frequencies. When too many sellers share the query's terms, the best are selected by score in MongoDB, and each result says whether its top k is certified exact or approximate. Tested on synthetic populations of up to 50,000 sellers. | [AI_EVALUATION.md](docs/AI_EVALUATION.md#matching-at-scale-apiservicessellerindexjs) |
| AI agents | Four agents for bounded tasks: plan a brief, read a specification, check and add up a table, compare a delivery with the requirements. Each run needs the owner's approval and review, and can really be stopped. The data and document agents have a published evaluation on cases we wrote ourselves, and can hold a team role they fully cover, next to people. | [AGENTS.md](docs/AGENTS.md) |
| Assistant | A help chat that also shows real listings for a trade, prepares a project draft, points to the AI agent for a task and lists what waits on the person. The site works these out, not the model, and nothing is ordered or published from the chat. | [ASSISTANT.md](docs/ASSISTANT.md) |
| Requirements analysis | Turns a brief in French, Arabic or Darija into needs, roles with a budget split, and clarification questions. Built-in rules by default; Claude optional with an API key. It only suggests: it can't post, hire or pay. | [AI_REQUIREMENTS.md](docs/AI_REQUIREMENTS.md) |
| Newcomers | A configurable ranking policy so new freelancers without reviews aren't buried, and an optional "Emerging talent" slot | [AI_EVALUATION.md](docs/AI_EVALUATION.md) |

### Teams, scheduling and optimisation

| Area | What works | Details |
|---|---|---|
| Team formation | Picks one proposal per role to maximise quality within the money left. It uses an exact branch and bound, cross-checked against OR-Tools CP-SAT on 300 generated instances (300/300 agree). The greedy baseline is optimal on only 63 % of instances. | [TEAM_FORMATION.md](docs/TEAM_FORMATION.md) |
| Scheduling | Role dependencies, freelancers' availability and capacity, and the project deadline. Options: best, cheapest, earliest, balanced, and a safest plan robust to slippage. Infeasible projects get computed remedies. Again 300/300 agreement with CP-SAT. | [TEAM_FORMATION.md](docs/TEAM_FORMATION.md#time-availability-schedules-and-dependencies) |
| Team discovery | Before anyone bids: suggested freelancers per role, "interested" with a price and dates, a proposed team that every member confirms. Changed terms create a new version that everyone confirms again. | [TEAM_FORMATION.md](docs/TEAM_FORMATION.md#team-discovery-before-proposals-apiservicesteamdiscoveryjs) |
| Agreed schedule and capacity | A hire reserves the schedule the freelancer agreed to. Concurrent incompatible bookings are refused in a transaction. | [TEAM_FORMATION.md](docs/TEAM_FORMATION.md#capacity-reservations-during-hiring-and-payment) |

### Work and money

| Area | What works | Details |
|---|---|---|
| Projects, milestones, contracts | Single or team projects, an optional independent supervisor (paid a share of the budget, no power over money), contracts split into funded milestones, amendments | [MILESTONES.md](docs/MILESTONES.md), [SUPERVISION.md](docs/SUPERVISION.md) |
| Collaborative workspace | Tasks with dependencies, deliverables and reviews, documents, scope changes, risks, status reports, activity. Final acceptance is gated on every contract, milestone, dispute and payment. | [WORKSPACE.md](docs/WORKSPACE.md), [PROJECT_LIFECYCLE.md](docs/PROJECT_LIFECYCLE.md) |
| Local professions | On-site trades with a travel radius, credentials verified by an admin, appointments in Algerian time, paid inspection visits, quotes and counter-offers | [LOCAL_PROFESSIONS.md](docs/LOCAL_PROFESSIONS.md), [APPOINTMENTS.md](docs/APPOINTMENTS.md) |
| Shop | Products with variants (own stock and price), cart, cash on delivery, parcel tracking, returns with partial refunds | [SHOP.md](docs/SHOP.md) |
| Financial correctness | Money held per order, an append-only ledger, idempotent completion and webhooks, crash recovery, stock and budget reservations, atomic seat and capacity checks, and a reconciliation that checks every wallet against the ledger | [PAYMENTS.md](docs/PAYMENTS.md) |
| Payments | Chargily Pay (CIB/EDAHABIA) and Stripe adapters with signed webhooks, cash on delivery, and a test-payment mode. Live payments are behind an explicit approval gate and are off. | [PAYMENTS.md](docs/PAYMENTS.md) |
| Wallet | Earnings after the platform fee, payout methods (CCP, BaridiMob, bank), withdrawal requests handled by an admin | [OPERATIONS.md](docs/OPERATIONS.md) |

### Platform

| Area | What works | Details |
|---|---|---|
| Accounts and security | Email verification, password policy, admin two-factor and audit log, account export and deletion, rate limits, validation, sanitising | [SECURITY.md](docs/SECURITY.md) |
| Private files | Deliverables, messages and credentials outside the public folder, authorised at download, signed links, content checks, ClamAV scanning with quarantine | [FILE_STORAGE.md](docs/FILE_STORAGE.md) |
| Languages | French, Arabic (RTL) and English on every screen; CI fails on a missing string. Translations are not yet reviewed by native speakers. | [I18N.md](docs/I18N.md) |
| Search and categories | 132 trades in 15 categories, found in French, Arabic, Darija or English, with typing mistakes and a wilaya in the same search; live suggestions, category pages with a price guide, saved items | [DISCOVERY.md](docs/DISCOVERY.md) |
| Geography | 69 wilayas, distances between wilaya capitals, "near me", radius filters | [GEO_SEARCH.md](docs/GEO_SEARCH.md) |
| Messaging and admin | Real-time chat and notifications; admin moderation, disputes, withdrawals, reconciliation | |
| Operations | Docker Compose, Caddy HTTPS, encrypted backups with a full-restore test in CI, readiness and Prometheus metrics with alert rules, load tests | [DEPLOYMENT.md](docs/DEPLOYMENT.md), [OPERATIONS.md](docs/OPERATIONS.md) |

## Evidence

- **API:** 249 tests on a MongoDB replica set.
- **Browser:** 14 Playwright suites in CI. Among them are three acceptance scenarios:
  - a French single-freelancer hire;
  - a team with a supervisor, milestones and the workspace;
  - team discovery with versioned terms, a deadline-aware team, an agreed schedule and a booking race.

  The suites check both successful and refused actions ([ACCEPTANCE.md](docs/ACCEPTANCE.md)).
- **Evaluations run in CI:** matching, the scale and truncation benchmarks, team formation and scheduling against CP-SAT, and a load test.
- **Data:** every evaluation uses synthetic or self-labelled data. The results show the algorithms behave as designed. They don't show that the product works commercially.

## Documentation

| Document | What's in it |
| --- | --- |
| [docs/RELEASE_READINESS.md](docs/RELEASE_READINESS.md) | What is verified, and the gaps before a beta or live payments |
| [docs/REMAINING_BLOCKERS.md](docs/REMAINING_BLOCKERS.md) | What needs an outside account, a person or a lawyer, and how to configure credentials safely |
| [docs/RUN_LOCALLY.md](docs/RUN_LOCALLY.md) | Run it on your own computer |
| [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) | Structure and design decisions |
| [docs/AI_EVALUATION.md](docs/AI_EVALUATION.md), [docs/TEAM_FORMATION.md](docs/TEAM_FORMATION.md) | Retrieval and optimisation experiments, results and limits |
| [docs/ACCEPTANCE.md](docs/ACCEPTANCE.md) | The end-to-end acceptance scenarios |
| [docs/PAYMENTS.md](docs/PAYMENTS.md), [docs/SECURITY.md](docs/SECURITY.md) | Money flows and security controls |
| [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md), [docs/OPERATIONS.md](docs/OPERATIONS.md) | Server setup, backups, monitoring, daily admin work |
| [docs/REQUIREMENTS_TRACEABILITY.md](docs/REQUIREMENTS_TRACEABILITY.md) | Original requirements mapped to code and tests |
| [docs/CASE_STUDY.md](docs/CASE_STUDY.md) | Technical case study: retrieval, optimisation, integration, financial engineering |

## Project layout

```
api/            Express REST API + Socket.IO (Node, ESM)
  services/     Matching, team formation and scheduling, payments, ledger, storage...
  eval/         Matching, scale, team and scheduling evaluations (+ CP-SAT references)
  load/         Load test
  tests/        API tests (node:test, MongoDB replica set)
frontend/       React app (Vite), served by nginx in production
e2e/            Playwright browser suites, including the acceptance scenarios
deploy/         Caddy, backups, monitoring (Prometheus rules), local demo scripts
docker-compose.yml
```

## Local development

Requirements: Node 22+ and MongoDB running as a **replica set**, because money operations use transactions. A single node is enough:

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

`npm run demo:update` (in `api`) brings an existing demo database up to date: it corrects the demo texts and adds the newer demo people, services and products. It deletes nothing and never touches visitors' accounts.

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
| `BREVO_API_KEY` or `SMTP_*`, `MAIL_FROM`, `CONTACT_INBOX` | recommended | Password reset and contact form emails |
| `CLOUDINARY_*` | optional | Image and file hosting; without it files are stored on disk |
| `FILES_IN_DB` | optional | `true` also keeps uploads in MongoDB, for hosts that wipe their disk (set in `Dockerfile.render`) |
| `MALWARE_SCAN`, `CLAMAV_HOST`, `CLAMAV_PORT` | yes in production | Scan every upload with ClamAV (`docker compose --profile scan`). Production refuses to start without it, except the local demo; uploads are refused while the scanner is down |
| `BACKUP_GPG_RECIPIENT` | yes in production | Key backups are encrypted to; `deploy/backup.sh` refuses to back up in clear outside the local demo |
| `FIREBASE_PROJECT_ID`, `VITE_FIREBASE_*` | optional | "Continue with Google" |
| `AI_PROVIDER`, `ANTHROPIC_API_KEY`, `ANTHROPIC_MODEL` | optional | Requirements analysis with Claude; the built-in rules are used otherwise |
| `METRICS_TOKEN` | recommended | Bearer token for `/api/metrics` (Prometheus) |
| `LIVE_PAYMENTS_APPROVED`, `LIVE_PAYMENT_PROVIDERS` | not yet | Release gate for real payments; keep off |
| `PLATFORM_FEE_PERCENT`, `MIN_WITHDRAWAL` | optional | Business rules (defaults: 10 %, 1000 DZD) |

## API overview

All endpoints are under `/api`. List endpoints accept `page` and `limit` and return the total in the `X-Total-Count` header.

`auth` · `users` · `gigs` · `products` · `projects` · `proposals` · `orders` · `payments` · `wallet` · `reviews` · `conversations` · `messages` · `notifications` · `news` · `contact` · `uploads` · `meta` · `admin` · `health`

## License

ISC
