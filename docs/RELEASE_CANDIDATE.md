# Functional release candidate (Phase 3C)

For the separate design branch, see [Phase 4 evidence and beta gates](PHASE4.md). The following is the historical functional baseline of December 2026, before the public demo. For the state today, see [Release readiness](RELEASE_READINESS.md).

**Status at the time:** functional release candidate on `develop`. It is not merged to `main` and not
deployed publicly. Payments run in test mode only.

**Verified commit:** see [CI evidence](#ci-evidence). From here on, `develop` takes fixes only;
the [feature freeze](#feature-freeze) below says what that means.

## Feature matrix

| Area | State | Verified by |
|---|---|---|
| Accounts: email verification, password policy, admin 2FA and audit log, export and deletion | Done | API tests; `e2e/account.mjs` |
| Services, cart, checkout, orders held until acceptance, revisions, disputes, reviews | Done | API tests; `e2e/smoke.mjs`, `e2e/acceptance.mjs` |
| Projects, proposals, team projects with role budgets, independent supervisor | Done | API tests; `e2e/collaboration.mjs`, `e2e/supervision.mjs`, `e2e/flagship.mjs` |
| Milestone contracts, amendments | Done | API tests; `e2e/milestones.mjs`, `e2e/flagship.mjs` |
| Collaborative workspace, acceptance gated on contracts, milestones, disputes and payments | Done | API tests; `e2e/workspace.mjs`, `e2e/flagship.mjs` |
| Multilingual matching (hybrid BM25 + concepts) | Done; quality measured on self-labelled synthetic data only | `api/eval/run-matching.js` (CI) |
| Matching at scale, with a certified or labelled truncated pool | Done; p95 1.4 s at 50,000 synthetic sellers | `api/tests/sellerIndex.test.js`; `api/eval/matching-truncation.js` (CI, small) |
| Requirements analysis (rules; Claude optional) | Done; quality not measured | API tests; `e2e/flagship.mjs` |
| Team formation (exact branch and bound) | Done; 300/300 agreement with CP-SAT | `api/eval/run-teams.js` (CI) |
| Scheduling with dependencies, availability, deadline, risk | Done; 300/300 agreement with CP-SAT | `api/eval/run-schedule.js` (CI) |
| Team discovery with versioned terms; agreed schedule; capacity reservations | Done | API tests; `e2e/teamflow.mjs` |
| Newcomer policy and "Emerging talent" option | Done; default unchanged pending real data | API tests; `api/eval/team-sensitivity.js` |
| Local professions, appointments, paid visits, quotes, counter-offers | Done | API tests; `e2e/local.mjs`, `e2e/booking.mjs` |
| Shop: variants, cash on delivery, tracking, returns and partial refunds | Done | API tests; `e2e/shop.mjs` |
| Ledger, idempotent webhooks, crash recovery, reservations, reconciliation | Done | API tests; reconciliation after the browser suites; load test race |
| Chargily and Stripe adapters | Code done; real sandbox not run | Signed test events in API tests |
| Private files, signed links, malware scanning and quarantine | Done | API tests (with a fake ClamAV) |
| French, Arabic (RTL), English | Every screen; not native-reviewed | `--strict` coverage check (CI); `e2e/i18n.mjs` |
| Geo search between wilayas | Done (capital-to-capital distances) | API tests; `e2e/geo.mjs` |
| Docker deployment, encrypted backups, full restore | Done | CI "Docker stack" job |
| Readiness, Prometheus metrics, alert rules, load test | Done; no alert receiver | API tests; promtool tests; CI load test |
| Local demo on Windows, macOS, Linux | Done | CI runs `deploy/local/start.sh` ([RUN_LOCALLY.md](RUN_LOCALLY.md)) |

## CI evidence

GitHub Actions run four jobs on every push to `develop`:
- frontend lint and build;
- API tests and evaluations;
- browser suites;
- Docker stack, backup and full restore.

| Commit | What it added | Run | Result |
|---|---|---|---|
| `70ae1b2` | Readiness, metrics, alert rules, load test | 48543965522 | 4/4 green |
| `96716d8` | Scored truncated matching pool, exactness certificate, truncation evaluation | 48548584489 | 4/4 green |
| `4974622` | Team discovery and scheduling acceptance scenario; negative checks in booking and shop | 48586326784 | 4 of 4 jobs green |
| `09c5872` | Release candidate documents; local start script step added to CI | 48589316102 | 3 of 4: the backup test failed. The new start-script step left a test account signed in; the API marks signed-in users online and clears that when it restarts during the restore, so the byte-for-byte comparison saw a difference in `users`. The backup and restore were correct |
| `471d187` | The CI step signs the test account out again; the backup test itself is unchanged | 48591647553 | 4 of 4 jobs green |

Results for later commits are in the repository's Actions tab.

## Functional acceptance

Three end-to-end scenarios run through the real frontend, with the fixtures made through the API
listed in [ACCEPTANCE.md](ACCEPTANCE.md):

1. **French single hire:** search, hire, payment held, delivery, review, payout, reconciliation.
2. **Flagship:** 28 steps. AI brief, team with a supervisor, milestones, workspace, acceptance,
   wallets, reconciliation, with negative checks.
3. **Team discovery and scheduling:** 23 steps. Availability, discovery, versioned terms,
   formal proposals, a cheaper team refused for missing the deadline, the agreed schedule, a
   simultaneous booking race, milestones, workspace dependencies, payouts, reconciliation.

The booking and shop suites cover traditional professionals and product sales, with negative
checks. There are 14 browser suites in all.

## Performance

None of these are production figures. The data is synthetic or demo.

| Measure | Result | Where |
|---|---|---|
| Browse / matching throughput (CI runner, 4 vCPU, demo data) | 499 req/s, p95 49 ms / 145 req/s, p95 76 ms | [OPERATIONS.md](OPERATIONS.md#load-tests) |
| Checkout race, 40 buyers for 7 units | Exactly 7 sold, no negative stock | Same |
| Matching, truncated pool, 20,000 / 50,000 synthetic sellers | p95 561 ms / 1,383 ms; top 20 exact and certified on every query | [AI_EVALUATION.md](AI_EVALUATION.md#matching-under-a-truncated-pool-apievalmatching-truncationjs) |
| Team solver / scheduler | mean 0.06 ms / 0.12 ms per solve, max about 9 ms | [TEAM_FORMATION.md](TEAM_FORMATION.md) |

## Security limitations

- **Controls in place:** see [SECURITY.md](SECURITY.md). No penetration test has been done.
- **Dependencies, production runtime:**
  - API: no known advisories.
  - Frontend: 2 low, in Quill's HTML export (XSS). The editor's HTML is sanitised on the server
    and again with DOMPurify when displayed. The fix needs a major version of `react-quill-new`,
    which is not taken yet.
- **Dependencies, development only** (not shipped):
  - frontend: 1 high in the Vite dev server (path traversal) and 9 moderate in the ESLint and
    esbuild chain;
  - API: 2 moderate in nodemon.

  The fixes need major upgrades (Vite 8, ESLint 10), not forced, to avoid breaking the build. The
  dev server is bound to localhost and never used in production.
- **Dependabot:** the repository's Dependabot page reports the default branch `main`, which is
  far behind `develop`. Most of its alerts concern code no longer on `develop`.
- **Not checked:** malware scanning against a real ClamAV in staging, and real SMTP and Chargily.

## Scientific limitations

- Matching quality is measured on 24 briefs written and labelled by the developer. The hybrid
  isn't distinguishable from the baseline when the category is right.
- No independent annotations yet; the kit is ready.
- No embedding experiments had been run at the time. Three have since ([AI_EVALUATION.md](AI_EVALUATION.md#embeddings-three-real-models-on-a-cpu)).
- Team quality weights are set by hand. The default score disadvantages newcomers; this is
  measured and mitigated, not solved.
- Scale and truncation results measure agreement with an exhaustive ranking, not relevance.

## Operations and deployment

- **Server:** [DEPLOYMENT.md](DEPLOYMENT.md). Docker Compose with Caddy for HTTPS, ClamAV
  (`--profile scan`) and Prometheus (`--profile monitoring`).
- **Running it:** [OPERATIONS.md](OPERATIONS.md) covers backups (encrypted, fail closed), restore,
  reconciliation, background jobs, alert runbooks and load tests.
- **On your own computer:** [RUN_LOCALLY.md](RUN_LOCALLY.md).
- **Architecture:** [ARCHITECTURE.md](ARCHITECTURE.md).
- **Technical case study:** [CASE_STUDY.md](CASE_STUDY.md).

## External blockers

Listed with secure configuration steps in [REMAINING_BLOCKERS.md](REMAINING_BLOCKERS.md):
- legal approval of the payment model;
- Chargily sandbox keys;
- an HTTPS staging server;
- SMTP;
- optional LLM testing;
- independent annotators;
- embedding runs;
- native review;
- real users.

## Feature freeze

From this release candidate on:
- **Allowed on `develop`:** bug fixes, security fixes, test and documentation fixes, work on the
  external blockers above, and usability fixes needed by the existing workflows.
- **Not allowed:** new features or new workflows, until the redesign and a closed beta have given
  feedback.
- **Next phase:** professional product design. Its scope is in [REDESIGN_BRIEF.md](REDESIGN_BRIEF.md).
- **Branches:** merging to `main` and any public deployment wait for release approval.
