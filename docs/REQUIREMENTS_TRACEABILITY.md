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
| R3 | Clients post **projects**; freelancers send proposals; the client hires (abstract) | ✅ | `project.model`, `proposal.model`, `/api/projects`, `/api/proposals/:id/accept` | ProjectForm, FindJob, Project, ManageProjects, Proposals | `marketplace.test.js`, `collaboration.test.js` | no negotiation thread on a proposal; no milestones |
| R4 | **Match skilled freelancers to the project** and show them its requirements (abstract) | 🟡 | `services/matching.js` (weighted skill, category, rating and wilaya score), `/api/projects/:id/matches`, `/projects/recommended`, notifications on new projects | "Recommended freelancers", "Best matches for you" | `collaboration.test.js` | hand-tuned score, no evaluation set, exact skill strings (no synonyms or multilingual) |
| R5 | Find services and products **closest to the client** (abstract) | 🟡 | `location` on gigs (copied from the seller's wilaya), `location` filter | "📍 Near me" plus wilaya select on FindService, FindProduct and FindTalent | `collaboration.test.js` (location filter) | same-wilaya only, no distance between wilayas |
| R6 | **Collaboration among freelancers** under the client's control and **budget** (slide 5, innovation 1) | 🟡 | Project `isTeam`, `roles[]` (budget per role), team chat (`teamChat.js`), budget reservation in a transaction, role caps | ProjectForm (roles editor, allocation bar), ProjectProposals (BudgetBar, seats), team chat | `collaboration.test.js`, `financial.test.js` | no tasks or milestones per role, no shared files area apart from chat attachments, no member replacement flow |
| R7 | **Third party / experienced supervisor** taking a % of the budget (slide 5, innovation 2; abstract "intermediary") | 🟡 | `project.supervisor {enabled, feePercent, userId}`, supervisor proposals, `/proposals/:id/recommend`, the supervisor sees all proposals, joins the team chat, completion waits for the seat | Supervisor toggle and fee, "Recommend" button, badges | `collaboration.test.js`, `financial.test.js` | supervisor can't review deliverables or write progress reports; no supervisor reputation |
| R8 | **AI recommends the skills** (and team) a client needs (slide 5, innovation 3) | 🟡 | `services/ai.js` `planProject` (Claude structured output, or keyword planner; `source` says which), `/api/ai/project-plan` | "✨ Recommend skills and team" in ProjectForm | `collaboration.test.js` (keyword path) | not evaluated ([AI_EVALUATION.md](AI_EVALUATION.md)); Claude path not tested without a key |
| R9 | Platform takes a **percentage** of each deal (abstract) | ✅ | `PLATFORM_FEE_PERCENT`, `calcFees`, ledger | Wallet page | `marketplace.test.js`, `financial.test.js` | no commission or VAT reports |
| R10 | Algerian payments in **DZD** (agreed: Chargily + Stripe + COD) | 🟡 | `services/payments/*`, webhooks, refunds lifecycle | Checkout, payment result page, admin refunds | `financial.test.js` (signed webhook, refunds) | not run against the real Chargily test environment; legality of the "escrow" model unconfirmed ([PAYMENTS.md](PAYMENTS.md)) |
| R11 | Seller wallet and withdrawals | ✅ | ledger (`transaction.model` with `key`), `/api/wallet`, admin payouts | Wallet, Settings → get paid, Admin → withdrawals | `marketplace.test.js`, `financial.test.js` (concurrency, reconcile) | payouts are manual transfers |
| R12 | Messaging and notifications | ✅ | socket.io, conversations (private and group), notifications | Message, Notifications | `marketplace.test.js`, e2e collaboration | no moderation tools for messages |
| R13 | Reviews and ratings after purchase | ✅ | `review.model`, `REVIEWS_REQUIRE_PURCHASE` | order page, gig and product pages | `marketplace.test.js` | no fake-review detection |
| R14 | Administration | 🟡 | `/api/admin/*` (users, orders, disputes, refunds, withdrawals, content, news, contact) | Admin panel | smoke (admin login), `financial.test.js` (manual refund) | no payments review screen, no reconciliation view, no audit log screen |
| R15 | Accounts: signup, login, Google, password reset, buyer/seller modes | 🟡 | `/api/auth/*` | Login, Signup, BecomeSeller | `auth.test.js` | **no email verification** |
| R16 | Traditional professionals (tailors, craftsmen, builders…) as well as digital freelancers (thesis) | 🟡 | categories, `freelancerType` service or product | onboarding wizard | — | no categories for on-site work with a visit, no checks for regulated professions |
| R17 | Arabic, French and English | ❌ | — | English only | — | backlog P2 |

## Requirements I may have misread

- **"Intermediary takes a percentage"**: I implemented this as an optional *supervisor seat* paid from the client's budget, alongside the platform's own commission. If the thesis means the platform itself acts as the intermediary, then the platform fee already covers it. Please confirm which is meant.
- **"Closest to the client"**: implemented as the same wilaya. Distance-based ranking is on the backlog.
