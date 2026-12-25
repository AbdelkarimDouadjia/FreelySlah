# FreelySlah: a technical case study

The [Phase 4 measurements](PHASE4.md) reproduce lexical retrieval on Windows and compare the interface across two scripts. Removing categories reduced test hybrid nDCG@10 from 0.961 to 0.887. The small synthetic language slices motivate the [independent review protocol](PHASE4_REVIEW.md). The machine available for the test could not establish Blackwell inference performance. Production ranking is unchanged.

FreelySlah is a marketplace for Algerian freelancers, local professionals and sellers. This case
study covers the four engineering problems in it that go beyond a standard web application:

1. ranking freelancers for briefs written in French, Arabic, Darija and English;
2. choosing and scheduling a team within a budget and a deadline;
3. making both work inside a live system with concurrent users;
4. keeping the money correct.

The four parts are kept apart on purpose: an experiment, an algorithm, its integration and its
accounting each need different evidence.

**What the evidence is, and isn't.**
- Every number below comes from a script in the repository and can be reproduced with the
  command given. Most run in CI on every push.
- The data is synthetic, or labelled by the developer. It shows that the algorithms do what they
  are designed to do.
- It does **not** show that clients find better freelancers, or that the product works
  commercially. No real users have used it yet.

---

## 1. Information retrieval: multilingual matching

### Problem

A client in Blida writes "نحتاج موقع للمحل ديالي" (Darija in Arabic script), "site web pour ma
boutique", or "nhab site l7anout" (arabizi). Freelancer profiles are written in any of the same
languages. The form's category is often wrong, because clients keep the default. The baseline
ranks by exact skill and category overlap, so it finds almost nothing across languages.

### Approach

- **BM25** over profile text, with platform-wide document frequencies.
- **Concept expansion.** A hand-built lexicon maps surface forms in five scripts and registers to
  shared concept tokens. For example, *site web*, *موقع ويب*, *سيت*, *website* and *sit* all map to the
  `web` concept, and BM25 runs over words plus concepts.
- **Hybrid score.** Text relevance is combined with category, subcategory, rating (a Bayesian
  average) and distance between wilaya capitals. The weights were chosen on a dev split.

### Evaluation

Run with `node api/eval/run-matching.js` (in CI). The data:
- 61 profiles;
- 24 briefs in 5 languages (English, French, Arabic, Darija in Arabic script and in arabizi), split into 12 dev and 12 test;
- graded relevance from a written rule.

| Test split, nDCG@10 | Baseline | BM25 | BM25 + concepts | Hybrid |
|---|---|---|---|---|
| Category as labelled | 0.943 | 0.660 | 0.866 | **0.961** |
| Category removed | 0.278 | 0.660 | 0.866 | **0.887** |

| nDCG@10 by language (dev + test) | en | fr | ar | Darija (Arabic script) | Darija (arabizi) |
|---|---|---|---|---|---|
| Baseline | 0.815 | 0.405 | 0.074 | 0.000 | 0.000 |
| Hybrid | 0.858 | 0.945 | 0.855 | 0.984 | 0.864 |

**What this does and doesn't show:**
- With the right category, the hybrid is **not distinguishable** from the baseline: it wins only
  72 % of 2,000 paired bootstrap resamples.
- The hybrid's value is robustness. Without the category, or across languages, the baseline
  collapses (to 0 for Darija) and the hybrid doesn't.
- The developer wrote the profiles, the briefs, the relevance rule and the lexicon. That favours
  the lexicon-based systems.
- There are 12 test queries.
- An independent annotation kit exists (blind pooled sheets, Cohen's κ, adjudication, and a
  runner that refuses to report with fewer than two annotators or κ < 0.4). No independent labels
  have been collected yet.
- Three real embedding models (multilingual-e5, BGE-M3, LaBSE) were run on a CPU. None justified a
  change in production on 12 self-written briefs ([AI_EVALUATION.md](AI_EVALUATION.md#embeddings-three-real-models-on-a-cpu)).

### Retrieval at scale, and an experiment that failed

**v1: stored index.** Matching first loaded the 3,000 most recent sellers into memory. That was
replaced by a stored index with exact document frequencies. When too many sellers share the
query's terms, the pool is truncated. v1 dropped the most common terms and took whatever MongoDB
returned first.

**Harder evaluation.** `api/eval/matching-truncation.js` builds broad categories, common skills,
rare specialists, long multilingual profiles, newcomers and profile updates. It compares each
truncated result with an exhaustive ranking.

| 20,000 sellers, pool 1,000 | Identical top 20 | Better sellers missed | Certified exact | p95 |
|---|---|---|---|---|
| v1 | 47.1 % | 1,713 | 2.9 % | 64 ms |
| Scored selection | 100 % | 0 | 100 % | 561 ms |

- **Failed intermediate design.** Keeping the rarest terms' sellers in full first was cheaper,
  but it missed 9 better sellers in the rare-specialist family: cheap clauses filled the pool. It
  was measured and rejected.
- **Final design.** Every candidate is scored inside MongoDB with the ranking's own formula, and
  the pool is cut in the final order.
- **Exactness certificate.** The first seller left out bounds every seller that wasn't scored.
  When the k-th result beats that boundary, the top k is exact, and the API says so in
  `X-Match-Coverage`. Otherwise the result is labelled approximate.
- **Cost.** At 50,000 sellers p95 is 1.4 s, which is the current limit. It is stated as such,
  not hidden.
- **What these results measure:** agreement with an exhaustive ranking of the same formula. They
  say nothing about relevance.

---

## 2. Mathematical optimisation: teams within a budget and a deadline

### Model

A team project has roles, each with candidate proposals that have a price and a quality score.
The model:
- one proposal per role;
- one role per freelancer;
- total price within the money left;
- maximise total quality, with ties going to the lower cost.

This is a multiple-choice knapsack with conflicts, NP-hard in general. With time added:
- roles have finish-to-start dependencies;
- freelancers have declared availability, hours per week and existing commitments;
- the team must finish by the deadline.

### Algorithms

- **Exact depth-first branch and bound** (`api/services/teamFormation.js`, `teamSchedule.js`):
  - it branches on the most constrained role first;
  - it prunes with a cost bound and a quality bound, and removes dominated proposals;
  - a node limit marks a result as not proven optimal. This has never triggered.
- **Greedy baseline:** the best proposal per role, then the cheapest quality-per-dinar swaps.
- **Reference:** OR-Tools CP-SAT (`api/eval/cpsat_*.py`), same model as an integer program. It is
  used only for evaluation, not in production.

### Results

Run on 300 generated instances each, in CI: `node api/eval/run-teams.js`, `node api/eval/run-schedule.js`.

| Measure | Result |
|---|---|
| Exact solver agrees with CP-SAT (budget only) | 300 / 300 |
| Exact solver agrees with CP-SAT (budget and deadline) | 300 / 300 |
| Greedy optimal when it finds a team | 63.4 % (worst quality gap 34 %) |
| Team chosen blind to time is late or has an unknown finish | 61.6 % of feasible instances |
| On time when durations slip up to 2 × risk: best vs "safest" plan | 62.5 % vs 86.4 %, for 10.3 % less quality |
| Infeasible instances with a computed remedy | 119 / 119 |
| Time per solve | mean 0.06 ms (budget), 0.12 ms (schedule); max about 9 ms |

**Negative findings, kept in the docs:**
- The quality weights are set by hand. A sensitivity study shows they change the chosen teams,
  and nothing has been fitted to outcomes.
- The default score disadvantages newcomers. At equal fit, a newcomer is picked about a third as
  often as an experienced freelancer, far below the four-fifths guideline.
- The response is a configurable ranking policy and an "Emerging talent" option. The default was
  not changed, because there's no real hiring data to justify it.

---

## 3. Production integration

Each of these features is described in the docs and tested in CI:

- **Index consistency.** Eligibility (not suspended, not deleted, still a seller) is enforced at
  four points:
  - write-through on every path that changes it;
  - an incremental sync;
  - a filter at read time;
  - an hourly prune.

  A mutation check confirms the read-time layer catches writes the others miss.
- **From plan to contract.** The schedule chosen in the team builder becomes the hire's
  reservation, but only after the freelancer agrees to any change. A hire whose dates moved is
  refused (`SCHEDULE_NOT_AGREED`). Roles that wait for another start after it is planned to end.
- **Capacity under concurrency.** Hires reserve hours per week and concurrent jobs inside a
  MongoDB transaction. Two clients booking the same freelancer for the same weeks at the same
  moment: exactly one succeeds, the other gets `CAPACITY_FULL`. The browser acceptance test runs
  this race, and making the reservation a no-op makes it fail.
- **Team discovery with consent.** Suggested, then interested, then confirmed. Any change to a
  member's price or plan creates a new version, and answers to an old version are refused
  (`TEAM_CHANGED`). At most one active team proposal per project, and conversion to proposals is
  transactional.
- **Acceptance tests through the real UI** (Playwright). Three scenarios cover the single hire,
  the team with a supervisor, and the discovery-to-payout flow above, with disclosed API fixtures
  and negative checks. There are 14 browser suites in all.

---

## 4. Financial engineering

- **Ledger.** Every movement of money is an append-only transaction. Wallet balances are derived
  and reconciled against the ledger: in a job every hour, on an admin page, and as a CI step after
  the browser tests.
- **Idempotency.** Payment webhooks are signed, leased and idempotent. Completing an order twice
  credits once, and replaying a paid test payment creates no second order. Crash recovery resumes
  half-finished activations.
- **Reservations.** Unpaid orders hold stock, budget and capacity until they expire. Seats,
  budgets and stock are checked atomically.
- **Load test** (`api/load/run.mjs`, in CI). 40 buyers race for 7 units. Exactly 7 are sold, no
  stock goes negative, and the refusals are clean. A mutation of the stock guard is detected.
- **Throughput.** On the CI runner (4 vCPU): browse 499 requests/s with p95 49 ms, and matching
  145/s with p95 76 ms, on demo data. That is not a production figure.
- **Release gate.** Live payments need an explicit approval flag and are off. Holding client
  funds and paying out may need a licence; that is a legal question, not an engineering one.

---

## Limits and next steps

- Real briefs and independent labels, then embeddings on a GPU, before any claim about matching
  quality.
- Learning the quality weights from real hiring outcomes.
- Faster scored retrieval above about 50,000 sellers.
- Native review of the French and Arabic.
- A closed beta with real users, after the visual redesign.
