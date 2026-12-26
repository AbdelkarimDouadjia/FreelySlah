<p align="center">
  <img src="docs/assets/banner.svg" alt="FreelySlah — Human–AI Marketplace for Freelancers, Local Trades, AI Agents &amp; Hybrid Teams" width="100%" />
</p>

<p align="center">
  <a href="https://github.com/AbdelkarimDouadjia/FreelySlah/actions/workflows/ci.yml">
    <img alt="CI" src="https://github.com/AbdelkarimDouadjia/FreelySlah/actions/workflows/ci.yml/badge.svg" />
  </a>
  <a href="https://freelyslah.onrender.com">
    <img alt="Live Demo" src="https://img.shields.io/badge/demo-freelyslah.onrender.com-022C22?logo=render&logoColor=BEF264" />
  </a>
  <img alt="Node 24" src="https://img.shields.io/badge/node-24%2B-339933?logo=nodedotjs&logoColor=white" />
  <img alt="React 19" src="https://img.shields.io/badge/react-19%20%2B%20vite%208-20232A?logo=react&logoColor=61DAFB" />
  <img alt="MongoDB 7 Replica Set" src="https://img.shields.io/badge/mongodb-7%20replica%20set-00684A?logo=mongodb&logoColor=white" />
  <img alt="i18n EN FR AR" src="https://img.shields.io/badge/i18n-EN%20%C2%B7%20FR%20%C2%B7%20AR%20(RTL)%20100%25-022C22" />
  <img alt="License ISC" src="https://img.shields.io/badge/license-ISC-555555" />
</p>

<p align="center">
  <a href="https://freelyslah.onrender.com"><b>Live Demo</b></a> &nbsp;·&nbsp;
  <a href="#ui-showcase"><b>UI Showcase</b></a> &nbsp;·&nbsp;
  <a href="#architecture"><b>Architecture</b></a> &nbsp;·&nbsp;
  <a href="#core-capabilities"><b>Capabilities</b></a> &nbsp;·&nbsp;
  <a href="#benchmarks--verification"><b>Benchmarks</b></a> &nbsp;·&nbsp;
  <a href="#quick-start"><b>Quick Start</b></a> &nbsp;·&nbsp;
  <a href="#documentation"><b>Docs</b></a>
</p>

---

**FreelySlah** is a full-stack marketplace connecting **human specialists**, **local on-site craftspeople**, **seller stores**, and **bounded, human-approved AI agents** in one collaborative workspace. Clients can hire a single professional, assemble a **hybrid human–AI team** optimized under budget and deadline constraints, book time-zone-aware appointments or paid on-site inspection visits, and settle every milestone through an **escrow ledger** with atomic MongoDB transactions.

The interface is localized end-to-end in **English**, **French**, and **Arabic (full right-to-left)**, with cross-lingual search and project-brief parsing covering French, Arabic, English, and Algerian Darija (Arabic script & Arabizi).

> [!NOTE]
> **Status — Public Demo, Not a Commercial Launch:** A live preview runs at **[freelyslah.onrender.com](https://freelyslah.onrender.com)** (cold starts on the free host take ~50 s). Demo accounts and listings are synthetic, payments run in simulated test mode only, and live payment providers stay locked behind an explicit approval gate until legal review is complete. Evaluation numbers come from synthetic or self-labelled datasets. See [docs/RELEASE_READINESS.md](docs/RELEASE_READINESS.md) and [docs/REMAINING_BLOCKERS.md](docs/REMAINING_BLOCKERS.md).

---

## Table of Contents

1. [UI Showcase](#ui-showcase)
2. [Architecture](#architecture)
3. [Core Capabilities](#core-capabilities)
4. [Benchmarks & Verification](#benchmarks--verification)
5. [Quick Start](#quick-start)
6. [Production Deployment](#production-deployment)
7. [Repository Layout & API Overview](#repository-layout--api-overview)
8. [Documentation](#documentation)

---

## UI Showcase

All screenshots below are captured directly from the live application running on seeded demo data (`1440×900`).

### Landing Page & Discovery

<p align="center">
  <img src="docs/screenshots/01-landing.png" alt="FreelySlah Landing Page" width="100%" />
</p>

<table>
  <tr>
    <td width="50%" valign="top">
      <img src="docs/screenshots/02-marketplace.png" alt="Service Marketplace and Filters" width="100%" />
      <p align="center"><b>Service &amp; Local Trade Discovery</b><br/><sub>132 trades across 15 categories, ISO country filter, travel radius, verified credentials, and instant search.</sub></p>
    </td>
    <td width="50%" valign="top">
      <img src="docs/screenshots/03-agents.png" alt="AI Agents Marketplace" width="100%" />
      <p align="center"><b>Bounded AI Agents Marketplace</b><br/><sub>Four platform agents with explicit inputs, outputs, permissions, spending caps, and owner approval before execution.</sub></p>
    </td>
  </tr>
  <tr>
    <td width="50%" valign="top">
      <img src="docs/screenshots/05-project-studio.png" alt="Project Studio Brief Analysis" width="100%" />
      <p align="center"><b>Intelligent Project Studio</b><br/><sub>Multilingual brief parsing detects roles, budget, deadline, and generates tailored clarification questions.</sub></p>
    </td>
    <td width="50%" valign="top">
      <img src="docs/screenshots/06-hybrid-team.png" alt="Hybrid Team Builder and Recommendations" width="100%" />
      <p align="center"><b>Team Roles, Budget Guard &amp; Ranked Talent</b><br/><sub>Budget-protected seats for humans, supervisors, and AI agents with ranked matching per role.</sub></p>
    </td>
  </tr>
  <tr>
    <td width="50%" valign="top">
      <img src="docs/screenshots/04-assistant.png" alt="Site Assistant with Live Listing Cards" width="100%" />
      <p align="center"><b>Action-Safe Site Assistant</b><br/><sub>Server-computed listing cards, project drafts, agent links, and live waiting lists — nothing is ordered or invented by the model.</sub></p>
    </td>
    <td width="50%" valign="top">
      <img src="docs/screenshots/07-arabic-rtl.png" alt="Full Arabic Right-to-Left Interface" width="100%" />
      <p align="center"><b>Native Arabic Right-to-Left (RTL)</b><br/><sub>Logical CSS layout, Arabic typography, and 100% CI-enforced translations across every screen and API error.</sub></p>
    </td>
  </tr>
</table>

---

## Architecture

FreelySlah is structured as a **modular monolith** backed by a MongoDB replica set for ACID multi-document financial and scheduling transactions, served behind Nginx and optional Caddy automatic TLS.

```mermaid
flowchart LR
  subgraph Client["Web App (React 19 · Vite 8 · Tailwind · TanStack Query)"]
    UI["Marketplace · Studio · Workspace · Agents · Assistant"]
    I18N["EN / FR / AR (RTL) · Time-Zone & Country Adapters"]
  end

  subgraph Edge["Edge & Proxy"]
    PROXY["Caddy (HTTPS) + Nginx (/api, /uploads, /socket.io)"]
  end

  subgraph API["API Server (Node 24 · Express 5 · Zod 4 · Socket.IO)"]
    CTRL["Controllers & Auth (JWT · TOTP 2FA · RBAC · Rate Limits)"]
    AI["Multilingual Matching · Brief Analyzer · CP-SAT-Verified Team Optimizer"]
    AGENTS["Bounded Agent Runner (Leases · Cancellation · Recovery · Excel/Word)"]
    MONEY["Escrow Orders · Append-Only Ledger · Reconciliation · Reservations"]
    BOOK["DST-Aware IANA Appointments · Paid Visits · Versioned Quotes"]
    VAULT["Private File Vault · Signed Links · ClamAV Scan"]
  end

  subgraph Data["Persistence & External Adapters"]
    MONGO[("MongoDB 7 Replica Set\nACID Transactions & Indexes")]
    PAY["Payment Adapters\nChargily · Stripe · COD · Mock"]
    MAIL["Email & Optional LLM\nBrevo / SMTP · Anthropic / OpenAI-compat"]
  end

  Client <-->|"HTTPS + WebSocket"| PROXY
  PROXY <--> CTRL
  CTRL --> AI
  CTRL --> AGENTS
  CTRL --> MONEY
  CTRL --> BOOK
  CTRL --> VAULT
  AI & AGENTS & MONEY & BOOK & VAULT <--> MONGO
  MONEY <-->|"Signed Webhooks"| PAY
  CTRL & AI -.->|"Optional Keys"| MAIL
```

Key architectural choices (full rationale in [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md)):

- **ACID multi-document transactions:** Hires, milestone funding, seat reservations, stock decrements, and appointment bookings run inside MongoDB replica-set transactions with optimistic lock counters (`hireSeq`, `capacitySeq`, `quoteSeq`) to prevent overspending and double-booking under concurrency.
- **Append-only financial ledger:** Every earning, withdrawal, refund, and COD fee is written as an immutable transaction entry, verifiable end-to-end with `npm --prefix api run reconcile`.
- **Rule-first AI with transparent fallbacks:** Matching, requirements analysis, bounded agents, and the site assistant work out of the box without external LLM keys, and explicitly label their execution engine whenever rules vs. a configured model ran.

---

## Core Capabilities

### Matching, AI Agents & Assistant

| Capability | Highlights | Reference |
| --- | --- | --- |
| **Multilingual Retrieval** | Hybrid BM25 + cross-lingual concept lexicon (French, Arabic, Darija in Arabic script & Arabizi, English) combined with category, reputation, and geographic proximity. Stored inverted index with exact vs. approximate top-*k* certification tested up to 50,000 synthetic sellers. | [AI_EVALUATION.md](docs/AI_EVALUATION.md), [EMBEDDINGS.md](docs/EMBEDDINGS.md) |
| **Bounded AI Agents** | Four platform agents (*Brief analyst*, *Document reader*, *Data analyst*, *Delivery checker*) with real cancellation, worker leases, crash recovery, spending caps, contact-detail redaction, and Excel/CSV/Word deliverables. Nothing runs before owner approval or applies without review. | [AGENTS.md](docs/AGENTS.md) |
| **Site Assistant** | Streaming help chat on every page with server-computed cards (real service listings, project draft that survives sign-in, matching AI agent, and live "waiting on you" list read straight from the active session — never stored in browser chat storage). | [ASSISTANT.md](docs/ASSISTANT.md) |
| **Requirements Studio** | Turns a brief in English, French, Arabic, or Darija into structured deliverables, roles with budget splits, and tailored clarification questions (built-in rules by default; optional Claude API). | [AI_REQUIREMENTS.md](docs/AI_REQUIREMENTS.md) |

### Hybrid Human–AI Teams, Scheduling & Collaboration

| Capability | Highlights | Reference |
| --- | --- | --- |
| **Exact Team Optimization** | Branch-and-bound optimizer selects one proposal per role within remaining budget across five strategies (*best*, *cheapest*, *earliest*, *balanced*, *safest*), with automatic infeasibility remedies. | [TEAM_FORMATION.md](docs/TEAM_FORMATION.md) |
| **Human + AI Agent Teams** | Qualified AI agents can hold project roles whose skills they fully cover alongside human specialists, with accepted agent deliverables flowing directly into the shared team workspace. | [TEAM_FORMATION.md](docs/TEAM_FORMATION.md) |
| **Collaborative Workspace** | Task dependency graph, deliverable submissions and reviews, shared documents, scope-change approvals, risk tracking, optional independent project supervisor, and final acceptance gated on all milestones and disputes. | [WORKSPACE.md](docs/WORKSPACE.md), [SUPERVISION.md](docs/SUPERVISION.md), [PROJECT_LIFECYCLE.md](docs/PROJECT_LIFECYCLE.md) |
| **Capacity & Availability** | Freelancers declare weekly hours, earliest start, concurrency limits, and absences; hires atomically reserve agreed schedules inside transactions. | [TEAM_FORMATION.md](docs/TEAM_FORMATION.md#capacity-reservations-during-hiring-and-payment) |

### Marketplace, Payments & Local Trades

| Capability | Highlights | Reference |
| --- | --- | --- |
| **Escrow & Financial Engine** | Per-order escrow holds, append-only ledger, idempotent webhooks, time-limited budget/stock reservations with crash-recovery sweeps, CCP/BaridiMob/bank withdrawal flow, and full ledger reconciliation. | [PAYMENTS.md](docs/PAYMENTS.md) |
| **Payment Adapters** | Chargily Pay V2 (CIB / EDAHABIA) and Stripe adapters with signature-verified webhooks, Cash on Delivery (COD), and a dev/demo mock checkout. Live payments are strictly disabled until `LIVE_PAYMENTS_APPROVED=true`. | [PAYMENTS.md](docs/PAYMENTS.md) |
| **Local Trades & Visits** | 132 trades across 15 categories, 69 Algerian wilayas with great-circle distance & travel-radius filtering, admin-verified professional credentials, paid inspection visits, versioned quotes, and counter-offers. | [LOCAL_PROFESSIONS.md](docs/LOCAL_PROFESSIONS.md), [GEO_SEARCH.md](docs/GEO_SEARCH.md) |
| **Product Storefront** | Multi-variant products with independent price & stock, shopping cart, COD support, parcel tracking, and returns with partial refunds. | [SHOP.md](docs/SHOP.md) |

### Global Architecture, Security & Operations

| Capability | Highlights | Reference |
| --- | --- | --- |
| **Countries & Time Zones** | Validated ISO-3166-1 alpha-2 `countryCode` + canonical country names, localized country rendering across every card/page (`Intl.DisplayNames`), ISO-aware country discovery filters, international phone validation, and DST-accurate IANA time-zone appointments (remote slots follow the seller's zone and display in the visitor's own clock with a one-click toggle; `.ics` calendar export with alarms). | [APPOINTMENTS.md](docs/APPOINTMENTS.md) |
| **Localization (i18n)** | Complete English, French, and Arabic (RTL) coverage enforced in CI (`3,417` UI strings + `845` API messages at 100%). | [I18N.md](docs/I18N.md) |
| **Security & Privacy** | Email verification, password policy + lockout, TOTP 2FA for admins, append-only admin audit log, GDPR-style data export & anonymizing account deletion, private file vault with signed download links and ClamAV malware scanning. | [SECURITY.md](docs/SECURITY.md), [FILE_STORAGE.md](docs/FILE_STORAGE.md) |
| **DevOps & Monitoring** | Docker Compose stack, Caddy automatic HTTPS, GPG-encrypted backups verified by a full restore job in CI, Prometheus metrics & validated alert rules, hourly external uptime check, and load tests. | [DEPLOYMENT.md](docs/DEPLOYMENT.md), [OPERATIONS.md](docs/OPERATIONS.md) |

---

## Benchmarks & Verification

Every push and pull request runs four CI jobs: **API tests + evaluations**, **Frontend lint/build/i18n**, **Docker backup & full restore**, and **21 end-to-end Playwright browser suites**.

| Suite / Benchmark | Verified Result | Notes |
| --- | --- | --- |
| **API Integration & Unit Tests** | **395 tests** across 52 files | Runs against a real MongoDB 7 replica set (`node:test` + `supertest`) |
| **Browser E2E Suites (Playwright)** | **21 suites** in CI | Covers smoke, discovery, onboarding, drafts, agents, hybrid teams, assistant, mobile layout (`360px`), collaboration, 2FA, milestones, workspace, supervision, i18n/RTL, geo, local trades, bookings/quotes, shop, and flagship acceptance flows |
| **Budget Team Optimization** | **300 / 300** exact match | Cross-checked in CI against Google OR-Tools CP-SAT (`9.15`); greedy baseline is optimal on 63% |
| **Deadline-Aware Scheduling** | **100 / 100** exact match | Cross-checked in CI against OR-Tools CP-SAT on reference scheduling instances |
| **Multilingual Retrieval (Seed)** | **0.961** nDCG@10 (labelled) · **0.887** (no category) | Hybrid BM25 + lexicon vs. keyword baseline (`0.943` / `0.278`); CPU embedding runs with BGE-M3, Multilingual E5 Large, and LaBSE recorded in [AI_EVALUATION.md](docs/AI_EVALUATION.md) |
| **Translations (Strict CI Gate)** | **100%** (`3,417` UI + `845` API) | Zero missing French or Arabic keys; zero untranslated JSX text outside `t()` |
| **Dependency Security Audits** | **0 high / critical** | Checked on every push for both `api/` and `frontend/` (`npm audit --omit=dev`) |

> **Methodology caveat:** All retrieval, agent, and optimization benchmarks use synthetic or self-labelled datasets. They verify algorithmic correctness and prevent regressions, but independent human annotation ([INDEPENDENT_EVALUATION.md](docs/INDEPENDENT_EVALUATION.md)) and real user pilots are still required before commercial claims.

---

## Quick Start

### Option 1 — One-Command Local Demo (Docker only)

Starts MongoDB (replica set), the API, and the built web app with seeded demo data and simulated payments:

```powershell
# Windows (PowerShell)
powershell -ExecutionPolicy Bypass -File deploy\local\start.ps1
```

```bash
# Linux / macOS
bash deploy/local/start.sh
```

See [docs/RUN_LOCALLY.md](docs/RUN_LOCALLY.md) for troubleshooting and reset options.

### Option 2 — Local Development (Node 22+ & MongoDB Replica Set)

Money operations require MongoDB running as a **replica set** (a single node is enough):

```bash
docker run -d -p 27017:27017 --name mongo mongo:7 --replSet rs0 --bind_ip_all
docker exec mongo mongosh --quiet --eval 'rs.initiate({_id:"rs0",members:[{_id:0,host:"127.0.0.1:27017"}]})'
```

Install dependencies, configure environment variables, seed demo data, and launch both servers:

```bash
npm run install:all
cp api/.env.example api/.env
npm run seed
```

Start the API (`:8800`) and Vite dev server (`:5173`, proxying `/api`, `/uploads`, and `/socket.io`):

```bash
# Terminal 1
npm run dev:api

# Terminal 2
npm run dev:web
```

Open **[http://localhost:5173](http://localhost:5173)**. To refresh an existing demo database without erasing visitor accounts, run `npm --prefix api run demo:update`.

### Demo Accounts

All seeded demo accounts use password **`password123`**:

| Role | Email | Notes |
| --- | --- | --- |
| **Client** | `client@demo.freelyslah.com` | Owns seeded team projects and test wallet flow |
| **Freelancer** | `amina@demo.freelyslah.com` | Full-stack web developer with skills & services |
| **On-Site Tradesperson** | `karim@demo.freelyslah.com` | Plumber in Algiers with paid visits & quotes enabled |
| **Store Owner** | `ahmed@demo.freelyslah.com` | Product storefront with multi-variant items & COD |

An admin account is bootstrapped on start from `ADMIN_EMAIL` / `ADMIN_PASSWORD`, or created later via `npm --prefix api run create-admin`.

### Running Tests & Checks

```bash
npm test                                               # 395 API tests (MongoDB replica set)
npm run lint                                           # ESLint (--max-warnings 0)
npm run build                                          # Production Vite build
node frontend/scripts/i18n-check.mjs --strict          # Verify 100% EN / FR / AR coverage
```

Browser end-to-end suites require Playwright and Chromium (not bundled in `api/` or `frontend/`), seeded demo data, running API + web servers, and `ENABLE_MOCK_PAYMENTS=true`:

```bash
npm install --no-save --no-package-lock playwright@1 && npx playwright install chromium
BASE_URL=http://localhost:5173 ADMIN_EMAIL=you@example.com ADMIN_PASSWORD=secret npm run e2e
BASE_URL=http://localhost:5173 node e2e/assistant.mjs  # Run any individual e2e/*.mjs suite
```

---

## Production Deployment

FreelySlah deploys cleanly to a single VPS with Docker Compose:

```bash
cp .env.example .env
# Set DOMAIN, FRONTEND_URL, API_PUBLIC_URL, JWT_KEY (openssl rand -hex 48),
# MONGO_ROOT_USER, MONGO_ROOT_PASSWORD, ADMIN_EMAIL, ADMIN_PASSWORD, and mail/payment keys.

# With automatic Let's Encrypt HTTPS via Caddy (set WEB_PORT=8080 and TRUST_PROXY=2 in .env):
docker compose --profile tls up -d --build

# Or behind an external TLS proxy / Cloudflare (keep WEB_PORT=80 and TRUST_PROXY=1):
docker compose up -d --build

# Verify health, run encrypted backup, and reconcile ledger:
curl https://your-domain/api/health
deploy/backup.sh backup
docker compose exec api node scripts/reconcile.js
```

### Payment Webhooks

| Provider | Webhook Endpoint | Events |
| --- | --- | --- |
| **Chargily Pay V2** | `https://your-domain/api/payments/webhook/chargily` | `checkout.paid`, `checkout.failed` (HMAC signature verified) |
| **Stripe** | `https://your-domain/api/payments/webhook/stripe` | `checkout.session.completed`, `checkout.session.async_payment_succeeded`, `checkout.session.async_payment_failed`, `checkout.session.expired` |

Keep `ENABLE_MOCK_PAYMENTS=false` in production.

<details>
<summary><b>Configuration Reference (Environment Variables)</b></summary>

Full annotated templates live in [`.env.example`](.env.example), [`api/.env.example`](api/.env.example), and [`frontend/.env.example`](frontend/.env.example).

| Setting | Required | Purpose |
| --- | --- | --- |
| `JWT_KEY` | Yes | Signs session tokens (32+ characters) |
| `MONGO_ROOT_USER`, `MONGO_ROOT_PASSWORD` | Yes (Docker DB) | Credentials for bundled MongoDB replica set |
| `MONGO` | Optional | External MongoDB URI (e.g. Atlas; must support transactions) |
| `FRONTEND_URL`, `API_PUBLIC_URL` | Yes | Public origins for CORS, emails, and payment redirects |
| `ENABLE_MOCK_PAYMENTS` | Dev only | Simulated test checkout; production refuses to boot if `true` |
| `LIVE_PAYMENTS_APPROVED`, `LIVE_PAYMENT_PROVIDERS` | Locked | Explicit commercial release gate for real payment providers |
| `CHARGILY_SECRET_KEY`, `CHARGILY_MODE` | For CIB/EDAHABIA | Chargily Pay V2 credentials (`test` or `live`) |
| `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET`, `STRIPE_DZD_RATE` | For cards | Stripe adapter & DZD conversion rate |
| `BREVO_API_KEY` or `SMTP_*`, `MAIL_FROM`, `CONTACT_INBOX` | Recommended | Account verification, password resets, and notifications |
| `CLOUDINARY_*` / `FILES_IN_DB` | Optional | External media hosting or MongoDB-backed uploads on ephemeral hosts |
| `MALWARE_SCAN`, `CLAMAV_HOST`, `CLAMAV_PORT` | Yes (prod) | ClamAV upload scanning (`docker compose --profile scan`) |
| `BACKUP_GPG_RECIPIENT` | Yes (prod) | GPG key for encrypted database backups (`deploy/backup.sh`) |
| `AI_PROVIDER`, `ANTHROPIC_API_KEY`, `ASSISTANT_PROVIDERS` | Optional | Optional LLM providers for brief analysis and assistant |
| `FIREBASE_PROJECT_ID`, `VITE_FIREBASE_*` | Optional | Google Sign-In |
| `METRICS_TOKEN` | Recommended | Bearer token protecting `/api/metrics` (Prometheus) |
| `PLATFORM_FEE_PERCENT`, `MIN_WITHDRAWAL`, `RESERVATION_MINUTES` | Optional | Business rule tuning (defaults: `10%`, `1000 DZD`, `60 min`) |

</details>

---

## Repository Layout & API Overview

```text
FreelySlah/
├── api/                    # Express 5 REST API + Socket.IO (Node 24, ESM)
│   ├── config/             # Catalog (132 trades, 69 wilayas), ISO countries, IANA time zones, env
│   ├── controllers/        # Zod-validated HTTP handlers and authorization
│   ├── models/             # Mongoose 9 schemas (users, gigs, projects, orders, bookings, ledger, agentRuns…)
│   ├── services/           # Matching, CP-SAT-verified team optimizer, agents, assistant, escrow, file vault
│   ├── eval/               # Matching, scale, embeddings, agent, and CP-SAT optimization benchmarks
│   ├── load/               # Load testing scripts
│   └── tests/              # 52 integration/unit test suites (395 tests)
├── frontend/               # React 19 + Vite 8 + Tailwind + React Query SPA
│   ├── public/             # Brand icons (favicon.svg, favicon.ico, PWA icons), fonts, media
│   └── src/                # Pages, components, i18n (EN/FR/AR), preferences, time-zone helpers
├── e2e/                    # 21 Playwright browser end-to-end suites
├── deploy/                 # Caddy, encrypted backup/restore, Prometheus alert rules, local demo scripts
├── docs/                   # Architecture, security, AI evaluation, release readiness, screenshots
└── docker-compose.yml      # Full production stack (MongoDB rs0, API, Nginx, optional Caddy & ClamAV)
```

All API endpoints live under `/api` (paginated list routes accept `page` & `limit` and return total counts in `X-Total-Count`):

`auth` · `users` · `gigs` · `products` · `projects` · `proposals` · `contracts` · `workspace` · `supervisors` · `bookings` · `quotes` · `agents` · `assistant` · `ai` · `orders` · `payments` · `wallet` · `reviews` · `conversations` · `messages` · `notifications` · `reports` · `news` · `contact` · `uploads` · `meta` · `admin` · `health` · `metrics`

---

## Documentation

| Document | Topic |
| --- | --- |
| [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) | System structure, collections, and architectural trade-offs |
| [docs/RELEASE_READINESS.md](docs/RELEASE_READINESS.md) & [docs/REMAINING_BLOCKERS.md](docs/REMAINING_BLOCKERS.md) | Verified readiness status, external blockers, and credential setup |
| [docs/AGENTS.md](docs/AGENTS.md) & [docs/ASSISTANT.md](docs/ASSISTANT.md) | Bounded AI agent lifecycle, evaluation, and action-safe site assistant |
| [docs/AI_EVALUATION.md](docs/AI_EVALUATION.md) & [docs/EMBEDDINGS.md](docs/EMBEDDINGS.md) | Multilingual retrieval, scale benchmarks, and CPU embedding experiments |
| [docs/TEAM_FORMATION.md](docs/TEAM_FORMATION.md) | Exact branch-and-bound optimization, scheduling, CP-SAT checks, and hybrid teams |
| [docs/PAYMENTS.md](docs/PAYMENTS.md) & [docs/SECURITY.md](docs/SECURITY.md) | Escrow engine, ledger reconciliation, auth, 2FA, and file security |
| [docs/APPOINTMENTS.md](docs/APPOINTMENTS.md) & [docs/LOCAL_PROFESSIONS.md](docs/LOCAL_PROFESSIONS.md) | Time-zone-aware bookings, paid inspection visits, quotes, and verified credentials |
| [docs/WORKSPACE.md](docs/WORKSPACE.md), [docs/MILESTONES.md](docs/MILESTONES.md), [docs/SUPERVISION.md](docs/SUPERVISION.md) | Collaborative project execution, milestone contracts, and supervision |
| [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md) & [docs/OPERATIONS.md](docs/OPERATIONS.md) | VPS setup, encrypted backups, Prometheus monitoring, and admin operations |
| [docs/CASE_STUDY.md](docs/CASE_STUDY.md) & [docs/REQUIREMENTS_TRACEABILITY.md](docs/REQUIREMENTS_TRACEABILITY.md) | Technical case study and full requirement-to-test traceability |

---

## License

ISC
