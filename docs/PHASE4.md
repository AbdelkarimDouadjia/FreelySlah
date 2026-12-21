# Phase 4 review • 13 December 2026

**Local review only. Private beta remains on hold.** The branch started from local develop at 71a0c87, including three local commits beyond the observed remote 67264cc. The Docker executable was unavailable. The local alternative used a loopback MongoDB 7 replica set, Node 23.10, Vite, isolated environment variables, mock checkout and separate seeded databases. Keep real credentials out of the local launcher. Avoid loading the legacy API environment. Use the physical checkout path on Windows when running Vite through a directory junction.

## What changed and why

The handover UI overflowed horizontally on both phones tested in emulation, by 65 px on home and up to 138 px on the client dashboard. Some icon links, selects and inputs had no accessible name. The footer offered nonfunctional actions. The project form buried the publishing decision in a long form. Team dates were hard to compare in prose. The new shell keeps the logo, artwork and green identity. Search and local work are visible on home. Role shortcuts use existing routes. Review links, a budget summary and an explicit suggestion notice keep publication separate from analysis. The schedule uses inclusive days and existing prerequisite IDs. A missing date never generates a fabricated bar. Workspace counters use task data. Booking fees, product choices and cart controls use the existing server data.

- [WAI disclosure navigation](https://www.w3.org/WAI/ARIA/apg/patterns/disclosure/examples/disclosure-navigation/) informed button state, ordinary links, Escape and focus return.
- [GOV.UK check answers](https://design-system.service.gov.uk/patterns/check-answers/) informed the review step and direct return to editable sections.
- [Linear timeline](https://linear.app/docs/timeline) informed visual comparison along a common time axis. Dates remain readable without color.
- [Shared styles](../frontend/src/market.css) define ink, forest green actions, light mint selection, semantic feedback, 8 px spacing, panel and control radii, focus, elevation, DM Sans and Noto Sans Arabic, reduced motion and responsive rules at 768 and 1024 px. Prefer logical inline spacing, native controls and bounded horizontal scrolling for long lists.

## Browser evidence

Chromium at 390 and 1440 CSS pixels by 900, French and Arabic, eight routes, one pass per combination. Local captures under %LOCALAPPDATA%/FreelyPhase4 use before, after and mobile directories. Each PNG has a matching JSON observation. Keep authenticated captures private. The second half of after used a separate seeded API when demo login throttling kicked in. Counts and timings can vary with activity.

Axe WCAG A/AA tags flagged 31 of 32 original pages. Node occurrences included 85 contrast, 22 select names, 20 labels, 16 target sizes and 16 link names. Six pages overflowed. After the redesign there was zero document overflow. Three pages exposed a name mismatch when unread counts appeared. After including the count, the 16 mobile checks were clean. Keyboard checks on French desktop and Arabic mobile verified Tab to skip, Enter to main, opening the disclosure or dialog, Escape and focus return. Actual screen-reader review, zoom, forced colors and complete WCAG 2.2 AA verification remain open.

**Open investigation (shop suite).** In one run, `e2e/shop.mjs` read an order as `completed` while its payment was still `held`. The database later showed `released` and reconciliation balanced. `completeOrder` changes the status and releases the payment in one transaction on one document, so a committed read should not be able to see that combination. The cause is not established. The suite now also asserts the confirmation response, keeps the original assertions, and passed all 14 steps on the next run. Repeat it several times on a quiet machine before beta.

The final production-build repeat in the final directory found zero of these axe violations and no document overflow on all 32 screens. [Public homepage captures](audit/phase4/) cover both sizes and languages. The scripted role suites cover admin and supervisor actions, but the screenshot matrix does not cover every role or state. Mixed-direction project titles are isolated. Count grammar, long translations and mobile usability still need human review.

### Performance

Median across the four viewport and locale combinations, before → after. API column pools observed browser resource durations. Vite development server, warm navigation within each locale and concurrent builds and suites. These observations cannot isolate a design effect or certify production performance.

| Route | LCP ms | CLS | API ms |
|---|---:|---:|---:|
| Home | 3412 → 1864 | .226 → .184 | 174 → 163 |
| Services | 1854 → 1224 | .229 → .205 | 23 → 87 |
| Talent | 1136 → 572 | .179 → .190 | 41 → 24 |
| Products | 1314 → 682 | .174 → .181 | 29 → 22 |
| Create project | 1494 → 1632 | .211 → .233 | 186 → 250 |
| Client | 1462 → 1496 | .265 → .166 | 203 → 330 |
| Freelancer | 2270 → 884 | .195 → .148 | 134 → 173 |
| Manage products | 972 → 964 | .001 → .010 | 128 → 167 |

Production comparison in uncompressed bytes, excluding shared imports. Home 6842 → 4944, ProjectForm 22415 → 23836, ProjectProposals 26133 → 26333, Workspace 34534 → 34853, CSS 100793 → 107852. A subsequent onboarding split reduced the first step from about 8.09 MB to 60,611 bytes. The location step still downloads 8,071,080 bytes. Reserve loading space, rerun with fixed data and throttling and measure interactions and large lists before beta.

### Integration regression at `fcb81b9` (13 December 2026)

Run after the last frontend and backend commits, on the production build, with a separately seeded database (`phase4_rcd`), never the demo database.

| Check | Result |
|---|---|
| Frontend lint | Pass |
| Strict translation check | fr 2253/2253, ar 2253/2253 |
| Production build | Pass. Entry chunk 587,231 bytes (547 KB on `develop` at handover, about +7 %). The onboarding location step still loads 8,071,080 bytes |
| Backend tests | 252/252 |
| Browser suites | 14/14 suites, 179 steps, 0 failures: smoke, collaboration, account, milestones, workspace, supervision, i18n, geo, local, booking, shop, acceptance, flagship, teamflow |
| Financial reconciliation after the suites | Everything reconciles |

## Retrieval evidence

Run node eval/run-matching.js --json from api, then repeat with --no-category. Local raw reports are labelled.json and missing.json in the capture directory. The CLI entry check now resolves Windows paths. The author-generated seed contains 61 profiles and 24 briefs, evenly divided between development and test. No production ranking change.

| Test split | P@5 | R@10 | nDCG@10 | MRR |
|---|---:|---:|---:|---:|
| BM25, either condition | .317 | .682 | .660 | .806 |
| Hybrid, labelled | .500 | .992 | .961 | .958 |
| Hybrid, category omitted | .400 | .900 | .887 | .958 |
| BGE-M3 only, either condition | .417 | .881 | .867 | .944 |
| Hybrid + BGE-M3, labelled | .500 | .992 | .986 | 1.000 |
| Hybrid + BGE-M3, category omitted | .417 | .908 | .898 | .958 |

Real BGE-M3 ran on CPU in an isolated Python 3.12.1 environment with torch 2.15.0+cpu and sentence-transformers 5.7.0. The cache main reference was 5617a9f61b028005a4858fdac845db406aefb181. The runner fetched by model name without a revision pin. FP32, batch 32, 1024 dimensions, 32.1 s load, 76.45 s encoding 85 texts, 899.38 ms/text amortized and 1.1 texts/s under concurrent load. Peak GPU memory is inapplicable. These are batch measurements. No online latency claim. Weights selected on development were 1 [with categories](../api/eval/results/embeddings-baai-bge-m3-as-labelled.json) and 2 [without categories](../api/eval/results/embeddings-baai-bge-m3-no-category.json). The reports include language breakdowns and per-query results. Reproduce with the Windows runner using -Models BAAI/bge-m3 -Cpu -Python 3.12.

Hybrid nDCG@10 on **both splits combined**, labelled → omitted, was .975 → .858 for English (6), .993 → .930 for French (7), .931 → .855 for Arabic (5), 1.000 → .984 for Arabic-script Darija (3) and .998 → .864 for Latin-script Darija (3). These small slices do not establish effectiveness. Use the [human collection kit](PHASE4_REVIEW.md) before drawing product conclusions.

### Three-model comparison (CPU, 13 December 2026)

All three models ran with real weights, on the CPU, through `run-windows.ps1 -Cpu -Python 3.12` (torch 2.15.0+cpu, sentence-transformers 5.7.0, FP32, batch 32). The runner chose the hybrid weight on the development split; the table reports the 12 test briefs. Raw reports: `api/eval/results/embeddings-<model>-<condition>.json`.

| Model | Condition | Embedding only nDCG@10 / MRR | Hybrid nDCG@10 | Hybrid + embedding P@5 / R@10 / nDCG@10 / MRR | Weight |
|---|---|---:|---:|---:|---:|
| BGE-M3 | labelled | .867 / .944 | .961 | .500 / .992 / .986 / 1.000 | 1 |
| BGE-M3 | category omitted | .867 / .944 | .887 | .417 / .908 / .898 / .958 | 2 |
| Multilingual E5 Large | labelled | .756 / .819 | .961 | .500 / .992 / .960 / .958 | 1 |
| Multilingual E5 Large | category omitted | .756 / .819 | .887 | .417 / .908 / .897 / .958 | 3 |
| LaBSE | labelled | .923 / 1.000 | .961 | .500 / .992 / .961 / .958 | 0 |
| LaBSE | category omitted | .923 / 1.000 | .887 | .433 / .908 / .899 / .958 | 3 |

| Model | Load s | Encode s (85 texts) | ms/text | texts/s |
|---|---:|---:|---:|---:|
| BGE-M3 | 32.1 (cached) | 76.45 | 899 | 1.1 |
| Multilingual E5 Large | 642.3 (includes finishing the download) | 38.6 | 454 | 2.2 |
| LaBSE | 713.3 (includes finishing the download) | 7.35 | 86 | 11.6 |

Reading it:
- LaBSE was the strongest embedding-only retriever here, but development selected weight 0 when categories were labelled, so it added nothing to the hybrid in that condition.
- With categories omitted, each model raised hybrid nDCG@10 from .887 to about .90. That is roughly one rank position on 12 briefs, not a demonstrated improvement.
- Latin-script Darija lost the most when categories were omitted (hybrid + embedding about .86 to .87 for every model, on 3 briefs).
- Load times are not comparable between models (download versus cache). The BGE-M3 encode ran alongside browser suites; E5 and LaBSE ran on a quieter machine. Batch figures only: no online latency claim. Peak GPU memory does not apply.
- Model revisions were not pinned by the runner; the Hugging Face cache records what was fetched.

**Decision: production ranking unchanged.** Nothing here justifies adding a 0.5 to 2 GB model to the request path. Revisit with the independent held-out set ([PHASE4_REVIEW.md](PHASE4_REVIEW.md)) and on a GPU.

The machine exposed an MX130, compute 5.0, driver 561.09 and about 2002 MiB free. Python 3.12.1 with system torch 2.3.0+cpu reported no CUDA architectures and rejected a CUDA tensor computation. No RTX 5060 was visible. See [embedding procedure](EMBEDDINGS.md) for a compatible host. Preserve the environment report and model revision with every real run.

## Private beta gate

Keep the demo local. Require evidence for each item before inviting anyone.

1. Owner and operations approve a separate domain and HTTPS staging, restricted access, isolated secrets, no public demo accounts and no live payments. Record the deployed SHA. Rotate any credentials embedded in local Git configuration or legacy environment files before reuse.
2. Run real ClamAV clean and EICAR quarantine checks in isolation. Review npm advisories. The API audit counted two moderate findings in minimatch and nodemon. Frontend counted two low, nine moderate and one high in Vite. Verify compatible patches and retest the editor and build. Never expose the development server.
3. Prove SMTP verification, recovery and address changes in all supported languages. Validate redacted error tracking, external uptime and an alert reaching an assigned operator. Record the incident owner and escalation route.
4. Restore an encrypted off-site backup in isolation and reconcile. Rehearse rollback to the previous image with a compatible database and record recovery times. Abort rollout for readiness failure, authorization regression or any unbalanced reconciliation.
5. Obtain approval for Chargily sandbox keys and verify signed callbacks, replays and refunds. Keep the optional LLM off pending consent and review. Require independent legal and provider confirmation before any custody or payout.
6. Have counsel review the draft below. Assign contacts, retention periods, processors, permitted regions and deletion procedures. Test invitation revocation and support handling. Get explicit release approval.

### Draft participant notice for review

This invitation is for testing. Use fictional project details and test files. Do not upload identity documents, private addresses or payment information. The service processes account details, listings, projects, messages, uploads and technical logs to operate the test and investigate problems. Project participants may see shared work. Authorized staff may review reports. Research participation requires separate consent. Before enrollment we will provide the responsible organization, a contact for access and deletion, retention periods and a list of service providers.

### Draft participation terms for review

Use only your assigned account and content you have permission to share. Do not place real orders, arrange paid work, transfer funds or rely on test balances. Recommendations and schedules require your review. Report unexpected access immediately and stop using the affected feature. The operator may suspend access to protect participants. Test data may be removed under the announced retention policy.
