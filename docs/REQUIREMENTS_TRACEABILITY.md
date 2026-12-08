# Requirements traceability

Sources:
- The thesis abstract.
- The startup deck `FreelySlah-2.pptx`, especially slide 5's three innovations.
- The original goals given at the start of development.

`Rapport_PFE_Mémoire.pdf` was read at the start of the project, but it isn't in the repository.

Status: ✅ done and tested · 🟡 partial · ❌ missing.

| # | Requirement (source) | Status | Backend (models / endpoints) | Frontend | Tests | Known gaps |
|---|---|---|---|---|---|---|
| R1 | Marketplace of **services** (gigs) from freelancers (abstract) | ✅ | `gig.model`, `/api/gigs`, `/api/orders/checkout` (type gig) | FindService, Service, Create, ManageServices | `marketplace.test.js`, `e2e/smoke.mjs` | no service availability calendar |
| R2 | Marketplace of **products** from stores and craftspeople (abstract) | ✅ | `product.model`, `/api/products`, checkout (type product), atomic stock reservation | FindProduct, Product, Shop, Store, ManageProducts, cart | `marketplace.test.js`, `financial.test.js` (inventory), smoke (COD) | no variants, no returns flow, shipping fee = highest item fee |
| R3 | Clients post **projects**; freelancers send proposals; the client hires (abstract) | ✅ | `project.model`, `proposal.model`, `/api/projects`, `/api/proposals/:id/accept` | ProjectForm, FindJob, Project, ManageProjects, Proposals | `marketplace.test.js`, `collaboration.test.js` | no negotiation thread on a proposal. Milestone contracts: see R3b |
| R3b | **Milestone contracts**: fund, submit, request changes, accept and release per milestone; amendments; cancellation with refund; ending and replacing a freelancer; never above the budget | ✅ | `contract.model`, `services/contracts.js`, `contractHooks.js`, `/api/contracts`, reconciliation checks | hire dialog (pay in full or milestones), `Contracts.jsx` on the project and Manage project pages | `milestones.test.js` (7), `e2e/milestones.mjs` | no partial release within one milestone; supervisor seats paid in one go; see [MILESTONES.md](MILESTONES.md) |
| R4 | **Match skilled freelancers to the project** and show them its requirements (abstract) | 🟡 | `services/ranking.js` hybrid (concept-expanded BM25, cross-lingual EN/FR/AR/Darija, plus category, rating, wilaya) used by `services/matching.js` in both directions; `/api/projects/:id/matches`, `/projects/recommended`, notifications; evaluation harness `api/eval/` (baseline vs BM25 vs BM25+concepts vs hybrid; P@5, R@10, nDCG@10, MRR; dev/test) | "Recommended freelancers", "Best matches for you" | `ranking.test.js` (4), `collaboration.test.js`, `node eval/run-matching.js` in CI | evaluated only on an author-labelled seed set (biased, 12 test queries); embeddings not run (model host blocked here); see [AI_EVALUATION.md](AI_EVALUATION.md) |
| R5 | Find services and products **closest to the client** (abstract) | 🟡 | `location` on gigs (copied from the seller's wilaya), `location` filter | "📍 Near me" plus wilaya select on FindService, FindProduct and FindTalent | `collaboration.test.js` (location filter) | same-wilaya only, no distance between wilayas |
| R6 | **Collaboration among freelancers** under the client's control and **budget** (slide 5, innovation 1) | 🟡 | Project `isTeam`, `roles[]` (budget per role), team chat (`teamChat.js`), budget reservation in a transaction, role caps | ProjectForm (roles editor, allocation bar), ProjectProposals (BudgetBar, seats), team chat | `collaboration.test.js`, `financial.test.js` | Workspace (tasks with dependencies, reviews, versioned documents, scope changes, risks, activity, acceptance): see R6b. Milestones and member replacement: see R3b |
| R6b | **Collaborative workspace**: tasks, dependencies, deliverables, documents, activity, revisions, approvals, scope changes, replacement, risks, acceptance | ✅ | `workspace.model`, `services/workspace.js`, `/api/workspace/:projectId` | `pages/Workspace/Workspace.jsx` (board, documents, scope, risks, activity) | `workspace.test.js` (7), `e2e/workspace.mjs` | no drag-and-drop, no Gantt view, no time tracking; see [WORKSPACE.md](WORKSPACE.md) |
| R7 | **Intermediary**: an optional, independent, experienced supervisor *hired by the client*, paid a % of the project budget (abstract "intermediary … in exchange for a percentage"; slide 5, innovation 2). The intermediary is **not** FreelySlah. | ✅ | `user.supervisorProfile`, `/api/supervisors` (directory, profile, invite), `services/supervision.js` (relationships, seat conflicts, track record), declarations on proposals and recommendations, `POST /orders/:id/advice`, `SupervisorReport`, hire reviews | Settings → Supervisor profile, `/supervisors` directory and page with invite, declaration field, relationship warnings, advice card on orders, Supervisor reports tab | `supervision.test.js` (4), `collaboration.test.js`, `workspace.test.js`, `e2e/supervision.mjs` | experience self-declared; relationships only from on-platform activity; see [SUPERVISION.md](SUPERVISION.md) |
| R8 | **AI recommends the skills** (and team) a client needs (slide 5, innovation 3), extended into **requirements analysis**: clarification questions, constraints and risks, in English, French, Arabic and Darija | 🟡 | `services/ai/` (provider interface, Claude adapter, multilingual lexicon, rules analyzer, `finalize` guarantees), `POST /api/ai/analyze` (answers loop), `/api/ai/project-plan` kept | "✨ Analyse my project" panel in ProjectForm: questions with options, answers, checklist, risks, team | `ai.test.js` (7, incl. fake-provider validation and fallback), `collaboration.test.js`, `e2e/collaboration.mjs` | quality not measured yet ([AI_EVALUATION.md](AI_EVALUATION.md)); Darija wording needs native review; Claude path not run without a key; see [AI_REQUIREMENTS.md](AI_REQUIREMENTS.md) |
| R9 | FreelySlah platform commission. **Not from the abstract**: the abstract's percentage is the intermediary's fee (R7). This is a separate business-model decision, kept configurable | ✅ | `PLATFORM_FEE_PERCENT`, `calcFees`, ledger | Wallet page | `marketplace.test.js`, `financial.test.js` | no commission or VAT reports |
| R10 | Algerian payments in **DZD** (agreed: Chargily + Stripe + COD) | 🟡 | `services/payments/*`, webhooks, refunds lifecycle | Checkout, payment result page, admin refunds | `financial.test.js` (signed webhook, refunds) | not run against the real Chargily test environment; legality of the "escrow" model unconfirmed ([PAYMENTS.md](PAYMENTS.md)) |
| R11 | Seller wallet and withdrawals | ✅ | ledger (`transaction.model` with `key`), `/api/wallet`, admin payouts | Wallet, Settings → get paid, Admin → withdrawals | `marketplace.test.js`, `financial.test.js` (concurrency, reconcile) | payouts are manual transfers |
| R12 | Messaging and notifications | ✅ | socket.io, conversations (private and group), notifications | Message, Notifications | `marketplace.test.js`, e2e collaboration | no moderation tools for messages |
| R13 | Reviews and ratings after purchase | ✅ | `review.model`, `REVIEWS_REQUIRE_PURCHASE` | order page, gig and product pages | `marketplace.test.js` | no fake-review detection |
| R14 | Administration and moderation | ✅ | `/api/admin/*` (users, orders, disputes, refunds, withdrawals, content, news, contact, reconciliation, **reports**, **audit log**), 2FA required in production | Admin panel (Reconciliation, Reports, Audit log tabs), Report buttons | `financial.test.js`, `recovery.test.js`, `privacy.test.js`, `security.test.js`, `e2e/account.mjs` | no bulk tools; no automated spam detection |
| R15 | Accounts: signup, login, Google, password reset, buyer/seller modes, **email verification**, security | ✅ | `/api/auth/*` (verify-email, resend, change-email, mfa/*, logout-all), password policy, lockout, token versions | Login (2FA step), Signup, VerifyEmail, Settings → Password & security, verify banner | `auth.test.js`, `security.test.js`, `e2e/account.mjs` | account deletion (anonymisation) and data export done; no SMS verification |
| R16 | Traditional professionals (tailors, craftsmen, builders…) as well as digital freelancers (thesis) | 🟡 | categories, `freelancerType` service or product | onboarding wizard | — | no categories for on-site work with a visit, no checks for regulated professions |
| R17 | Arabic, French and English | ❌ | — | English only | — | backlog P2 |

## Who gets paid what

Three distinct participants:

| Participant | Role | Paid |
|---|---|---|
| Freelancer | Does the work for a role | The agreed contract amount for that seat |
| Intermediary / supervisor (optional, hired by the client) | Organises, coordinates and supervises the project within the permissions the client grants | The agreed supervision fee (`project.supervisor.feePercent` of the budget, 1–30 %), paid as its own order |
| FreelySlah | Marketplace infrastructure, matching, payments and records | A separate platform commission (`PLATFORM_FEE_PERCENT`), if the business adopts one; `0` turns it off |

The client stays in control of the budget, contracts, payments and final acceptance. The supervisor can never spend or release money.

Example for a 100,000 DZD budget: developer 50,000, designer 20,000, marketing 15,000, supervisor 10,000 (10 %), contingency 5,000. The roles plus the supervisor fee can never exceed the budget; the budget check enforces this.

**Current commission choice** (configurable, not a thesis requirement): the platform fee is deducted from each payee's earnings, the supervisor's included. The client pays exactly the agreed amounts, so the client's budget never has to absorb the commission. Adding it to the client's total instead is a business decision; the code keeps the two fees in separate fields (`order.platformFee` and the supervisor's own order) either way.

## Requirements I may have misread

- **"Intermediary takes a percentage"** (resolved): the intermediary is an optional, independent, experienced supervisor whom the client hires. It is not FreelySlah. Earlier versions of this document attributed the platform commission to the abstract, which was wrong: the abstract describes the intermediary's percentage.
- **"Closest to the client"**: implemented as the same wilaya. Distance-based ranking is on the backlog.
