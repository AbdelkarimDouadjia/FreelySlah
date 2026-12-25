# AI evaluation

**Status: a first matching evaluation has been run on a small, author-labelled seed set.** Its numbers show which direction is better and catch regressions. They are **not** evidence of real-world quality; the reasons are under "How far to trust this". Team formation's optimisation is checked against OR-Tools CP-SAT on 300 synthetic instances (below). Requirements analysis has no measured quality yet, and neither does the team quality score.

## What exists

| Component | Implementation | Tested |
|---|---|---|
| Requirements analysis and planner | `services/ai/` ([AI_REQUIREMENTS.md](AI_REQUIREMENTS.md)). Provider interface; Claude adapter with zod-validated structured output; deterministic multilingual rules (EN/FR/AR/Darija) as fallback; `finalize` enforces the catalog, budget and question guarantees. `source: "ai"` or `"rules"`. | Rules path and the guarantees: `ai.test.js` (7), `collaboration.test.js`, `e2e/collaboration.mjs`. Claude path: only through a fake provider (no key here). Quality: **not measured**. |
| Freelancer matching (production) | `services/ranking.js` **hybrid**, used by `services/matching.js` since the evaluation below. It combines concept-expanded BM25 over the profile text (title, bio, skills, gig titles and tags) with the project's category and subcategory, rating, verification, and the same wilaya (weighted more for on-site work). Candidates are all active sellers (up to 3,000, index cached 60 s). A match must share a skill, a need found by the lexicon, or the category. | `ranking.test.js` (cross-lingual both ways, the unrelated freelancer not notified), `collaboration.test.js`, evaluation below. |
| Recommended projects for a freelancer | The same components in the other direction (BM25 with shared needs over open projects, plus category and invitations). | `ranking.test.js`, `collaboration.test.js`. Ranking quality: **not evaluated** in this direction. |
| Original matching score | `scoreProfile` in `services/matching.js` (skill overlap, category +4, subcategory +2, rating, same wilaya, verification). Kept as the **baseline**. | evaluation below |

## Matching evaluation (dataset `matching.v1-seed`)

**Reproduce** (no database, no network, about 1 s):

```bash
cd api
node eval/run-matching.js                 # briefs as labelled
node eval/run-matching.js --no-category   # category removed (robustness)
node eval/run-matching.js --verbose       # per-query nDCG and top 3
node eval/run-matching.js --tune          # weight search on the dev split only
```

CI runs the first two on every push (job "API tests").

**Data** (`api/eval/matching.v1.js`):

- 61 fictional freelancers in 23 specialties, among them 15 local trades. Profiles are written in English, French, Arabic, and Darija in both scripts.
- 24 project briefs: 6 English, 7 French, 5 Arabic, 3 Darija in Arabic script and 3 in arabizi. They are split into **12 dev** and **12 test** briefs.
- Each profile has a hidden *specialty* and each brief has hidden *needs*. Graded relevance (0–3) follows from them by a written rule (`grade()`): the right specialty, a related one, and the wilaya for on-site work.
- Some briefs and profiles are deliberate traps, such as a translator who "translated e-commerce sites", product photos "for my online shop", and SEO for an "online store".

**Systems:**

| System | What it is |
|---|---|
| baseline | the production score before this work |
| bm25 | BM25 over the profile text |
| bm25c | BM25 plus shared "need" tokens from the multilingual lexicon (cross-lingual) |
| hybrid | bm25c plus category, subcategory, reputation and proximity; weights chosen on **dev only** (text 6, category 4, subcategory 3, same wilaya on site 4) |
| embedding, hybrid+emb | a multilingual model alone, then added to the hybrid with a weight chosen on dev. Run on a CPU with three real models: [results below](#embeddings-three-real-models-on-a-cpu) |

### Results: test split, briefs as labelled (correct category)

| System | P@5 | R@10 | nDCG@10 | MRR |
|---|---|---|---|---|
| baseline | 0.500 | 0.967 | 0.943 | 1.000 |
| bm25 | 0.317 | 0.682 | 0.660 | 0.806 |
| bm25c | 0.383 | 0.900 | 0.866 | 0.917 |
| **hybrid** | 0.500 | 0.992 | **0.961** | 0.958 |

The hybrid beats the baseline on test nDCG@10 in only **72 %** of 2,000 paired bootstrap resamples, so the two are **not distinguishable** here. The hybrid loses MRR on one brief (T6): it ranks an English tutor above the maths tutor for "دروس خصوصية في الرياضيات", while the baseline gets this right through the Mathematics subcategory.

On dev, the hybrid scores nDCG@10 0.994 against the baseline's 0.954. Dev was used to choose the weights, so that figure is optimistic.

### Results: test split, category removed

This is what happens when a client leaves the form's default category ("Programming & Tech") or picks the wrong one.

| System | P@5 | R@10 | nDCG@10 | MRR |
|---|---|---|---|---|
| baseline | 0.150 | 0.292 | 0.278 | 0.333 |
| bm25 | 0.317 | 0.682 | 0.660 | 0.806 |
| bm25c | 0.383 | 0.900 | 0.866 | 0.917 |
| **hybrid** | 0.400 | 0.900 | **0.887** | 0.958 |

nDCG@10 by brief language, dev and test together:

| System | en | fr | ar | darija (Arabic script) | darija (arabizi) |
|---|---|---|---|---|---|
| baseline | 0.815 | 0.405 | 0.074 | 0.000 | 0.000 |
| hybrid | 0.858 | 0.945 | 0.855 | 0.984 | 0.864 |

P@5 is low for every system because most briefs have only two to four relevant freelancers in a pool of 61. For example, P@5 can't exceed 0.4 when only two people are relevant.

### Decision

**Production now uses the hybrid** (commit after `7bc270b`).

- When the category is right, it matches the baseline within noise.
- When the category is missing or wrong, the baseline collapses, to zero for Darija briefs, while the hybrid keeps nDCG@10 near 0.89.
- Candidate retrieval was widened at the same time. The old database query needed an exact skill or category match, so an Arabic profile could never be found for a French brief.

### How far to trust this

- **Author bias.** The same author (the developer of this repository) wrote the profiles, the briefs, the relevance rule and the lexicon that bm25c and the hybrid use. That favours exactly the systems that won. Independent annotators and real briefs are needed before any claim.
- **Small.** There are 12 test queries, and the dev score is near its ceiling, so the weights may be overfitted.
- **Synthetic.** The profiles are short and clean; real profiles are noisier, often empty, and mix languages.

### Embeddings: three real models, on a CPU

Run on 13 December 2026 with real weights (FP32, no GPU) on the same seed set, split and metrics. Test split, 12 briefs. Per-brief scores: `api/eval/results/embeddings-<model>-<condition>.json`. Timings and how to reproduce: [PHASE4.md](PHASE4.md#three-model-comparison-cpu-13-december-2026) and [EMBEDDINGS.md](EMBEDDINGS.md).

| Model | Category | Model alone, nDCG@10 | Hybrid | Hybrid + model | Weight chosen on dev |
|---|---|---|---|---|---|
| BGE-M3 | as labelled | 0.867 | 0.961 | 0.986 | 1 |
| BGE-M3 | removed | 0.867 | 0.887 | 0.898 | 2 |
| Multilingual E5 Large | as labelled | 0.756 | 0.961 | 0.960 | 1 |
| Multilingual E5 Large | removed | 0.756 | 0.887 | 0.897 | 3 |
| LaBSE | as labelled | 0.923 | 0.961 | 0.961 | 0 |
| LaBSE | removed | **0.923** | 0.887 | 0.899 | 3 |

- With the right category, only BGE-M3 adds something, and nearly all of it comes from **one brief** (T6, the maths tutor the hybrid ranks second). That is not evidence of a general gain.
- Without the category, each model adds about 0.01.
- Without the category, LaBSE alone scores above the hybrid (0.923 against 0.887) with no hand-written lexicon. It is the result most worth checking on independent data, because the lexicon was written by the author of the briefs.
- **Production is unchanged.** A 0.5 to 2 GB model in the request path is not justified by 12 self-written briefs.

## Matching at scale (`api/services/sellerIndex.js`)

**Before:** matching loaded the 3000 most recently updated sellers into memory (refreshed every minute) and ranked only those. A seller past that cap could never be suggested or notified, however good the fit. A suspended or deleted seller could stay in the cached list for up to a minute.

**Now:** each eligible seller has a stored ranking document (`SellerIndex`). It holds:
- the profile as matching sees it;
- its BM25 terms, including the multilingual concept tokens;
- its term frequencies and length;
- its gig categories.

A query works like this:
1. Count, per query term, the sellers who have it (an indexed count). These counts are the exact document frequencies over every seller.
2. Retrieve every seller who shares a term or the category with the query.
   - Everyone else would score zero, so the ranking equals a ranking over all sellers.
   - The score scale is unchanged too: the best score in the pool is the best on the platform.
3. Score the pool with the same `hybridDetails` used in the evaluation.

When the pool would exceed `MATCH_POOL_LIMIT` (5000), the selection is deterministic and scored. Section "Matching under a truncated pool" below has the measurements:
- Every seller who shares a term or the category is scored inside MongoDB with the ranking's own formula (`scoreExpression`): BM25 with the platform-wide document frequencies, category, subcategory, rating and proximity.
- Sellers who could not be shown as a match anyway (`matchable`: no category, no shared concept and no skill term) don't take places.
- The best `MATCH_POOL_LIMIT` are kept, ordered by score rounded to a tenth and then by id, the same order as the final ranking. The seller with the highest text score is always kept, so scores stay on the same scale as a ranking over everyone.
- Two parts of the database score are upper bounds, never underestimates: subcategories in a non-Latin script, and proximity when there are more than 500 distinct wilayas. An upper bound can only let in an extra candidate. It can't hide one.
- `coverage.boundary` is the first seller left out. When the k-th result comes before it, the top k is exactly the top k of a ranking over every seller. `findMatches` reports this as `coverage.exactTopK`, and `GET /projects/:id/matches` sends `X-Match-Coverage: exact` or `approximate`.
- When the top k is not certified, the result is approximate and labelled so. The platform does not claim exhaustive correctness for it.
- The truncation is logged and reported in `coverage`.

Before this change (v1), the most common query terms were dropped from retrieval and the first `MATCH_POOL_LIMIT` documents MongoDB returned were kept, in no defined order. A middle version kept the rarest clauses in full first. It was measured and rejected: cheap clauses filled the pool with weak sellers, and 9 better sellers were missed in the rare-specialist family.

**Eligibility** means a seller, not suspended, not deleted. It is enforced three ways:

| Layer | When | Catches |
|---|---|---|
| Write-through | Profile edit, mode switch, gig create/edit/delete, admin gig toggle, suspension (admin or report), account deletion | The usual paths, at once |
| Incremental sync | Before matching, at most every 10 s. Sellers and gigs updated since the last sync (with a 60 s overlap) are refreshed; a new `INDEX_VERSION` rebuilds everything. | Writes made by scripts or other instances that still stamp `updatedAt` (ratings, for example) |
| Read time | `findMatches` loads the sellers it returns with the eligibility filter. A stale entry is skipped and refreshed, never shown or notified. An hourly prune removes the rest. | Writes that skip everything |

Tests (`api/tests/sellerIndex.test.js`):
- 3201 sellers, the right one the least recently updated (outside the old cap): found first.
- Same order and scores as an in-memory ranking over all sellers, on three queries.
- The pool is only the sellers who share a term.
- Truncation keeps the rare term, and the result says so.
- A truncated pool (400 sellers with the common terms, pool 50) keeps the best sellers. The top 10 equal the exhaustive top 10 and are certified, and two runs give the same order. v1 misses the best seller. A top 80 past the boundary is not certified, while its prefix before the boundary is exact. A category-only query is certified too.
- `GET /projects/:id/matches` sends `X-Match-Coverage`.
- Eligibility through the API: profile, gig on and off, suspension and reinstatement, account deletion.
- A raw write with an old `updatedAt` that the sync can't see is caught at read time. A mutation check confirms this: removing the read-time filter makes the test fail.
- `roleFit` and the prune.

Benchmark (`node api/eval/matching-scale.js --sizes 3000,10000,50000`, local MongoDB 7, results in `api/eval/results/matching-scale-v1.json`). Sellers are copies of the 61 evaluation profiles with varied skills, wilayas and ratings. The 24 queries are the evaluation briefs.

| Sellers | Index build | `findMatches` p50 / p95 | Old way without the cap: load / rank p50 | Pool median (% of sellers) | Truncated pools | Same top-20 scores as ranking every seller |
|---|---|---|---|---|---|---|
| 3,000 | 2.9 s | 29 / 47 ms | 1.0 s / 6 ms | 738 (24.6 %) | 0/24 | 24/24 |
| 10,000 | 8.2 s | 57 / 85 ms | 3.5 s / 26 ms | 1,804 (18 %) | 6/24 | 24/24 |
| 50,000 | 38 s | 97 / 135 ms | 18.6 s / 174 ms | 2,460 (4.9 %) | 24/24 | 24/24 |

How to read it:
- For one query on a small platform, the old in-memory way is faster: 6 ms against 29 ms. But it held every seller in memory, reloaded them every minute (18.6 s at 50k), and was capped at 3000.
- The index answers in about 0.1 s at 50,000 sellers without holding them in memory.
- The index build is a one-off at deploy or after an `INDEX_VERSION` bump; it runs in the background at start.
- "Same top-20 scores" compares scores, not ids. Copies of 61 profiles create many exact ties, and the order among them can differ.
- At 50k every pool was truncated: copies make every word common. The top 20 were still the same, because the sellers dropped by the truncation share only common words.
- **Not measured:** real profile distributions, concurrent load, or MongoDB on separate hardware.
- This table was measured with the v1 selection. With the scored selection, a truncated query costs more; see the next section.

## Matching under a truncated pool (`api/eval/matching-truncation.js`)

The benchmark above used copies of the 61 evaluation profiles and the 24 evaluation briefs. Those are easy cases for truncation. This evaluation builds harder ones and compares each truncated result with an exhaustive ranking of the same sellers (`poolLimit` = ∞).

**Population** (synthetic, seeded random):
- Bulk sellers, weighted three to one towards "Programming & Tech". 40 % of them carry the common skills (React, Node.js, WordPress, Logo Design…).
- Long multilingual profiles (5 %): French, Arabic and English text with many skills.
- Rare specialists: 10 rare skills, a few sellers each.
- Newly registered sellers (3 %), inserted last, with no ratings.

**Query families:**
- The 24 evaluation briefs.
- Broad category, with no text.
- Common skill terms.
- A competitive category with a location.
- A generic brief.
- A rare specialist.
- A long multilingual brief.

**Profile updates:** after the first pass, 5 % of the sellers change rating and skills. The incremental sync picks them up, and every other query is evaluated again.

**Checks:** the run fails if a result certified exact differs from the exhaustive one, or if two runs of the scored selection give different orders.

**Measures** at k = 20:
- identical top 20 (ids and order);
- recall;
- tie-aware recall (a seller tied on score with the k-th counts);
- better sellers missed (exhaustive top 20 sellers absent from the result whose score beats the result's k-th);
- share certified exact;
- latency;
- recall by kind of seller.

**20,000 sellers** (local MongoDB 7, 4 vCPU container; `node eval/matching-truncation.js --sellers 20000 --pools 1000,5000 --per 30`; results in `api/eval/results/matching-truncation-v1.json`). There are 306 query runs: 204 before the updates and 102 after 1,111 profiles changed. The incremental sync took 1.3 s. The exhaustive pool has a median of 9,621 sellers.

| Pool limit | Selection | Truncated | Identical top 20 | Recall@20 | Better sellers missed | Certified exact | p50 / p95 |
|---|---|---|---|---|---|---|---|
| 1,000 | v1 (drop common terms, unordered) | 97.1 % | 47.1 % | 0.627 | 1,713 | 2.9 % | 35 / 64 ms |
| 1,000 | scored | 77.8 % | 100 % | 1 | 0 | 100 % | 338 / 561 ms |
| 5,000 | v1 | 84 % | 94.4 % | 0.969 | 156 | 16 % | 105 / 168 ms |
| 5,000 | scored | 62.7 % | 100 % | 1 | 0 | 100 % | 440 / 754 ms |

At pool 1,000, by family (tie-aware recall@20, v1 → scored):

| Family | v1 | Scored |
|---|---|---|
| Evaluation briefs | 0.836 | 1 |
| Broad category | 0.707 | 1 |
| Common terms | 0.554 | 1 |
| Competitive category + location | 0.849 | 1 |
| Generic brief | 1 | 1 |
| Rare specialist | 0.49 | 1 |
| Long multilingual brief | 0.612 | 1 |

v1 found these shares of the exhaustive top 20 at pool 1,000, by kind of seller: bulk 54 %, new 50 %, long multilingual 66 %, rare specialists 94 %. The scored selection found 100 % of each.

**50,000 sellers** (`--sellers 50000 --pools 5000 --per 15`; results in `api/eval/results/matching-truncation-50k-v1.json`). The index build took 54 s. After the first pass, 2,768 profiles changed and the incremental sync took 2.6 s. The exhaustive pool has a median of 22,994 sellers.

| Pool limit | Selection | Truncated | Identical top 20 | Recall@20 | Better sellers missed | Certified exact | p50 / p95 |
|---|---|---|---|---|---|---|---|
| 5,000 | v1 | 97.7 % | 69 % | 0.82 | 395 | 2.3 % | 113 / 243 ms |
| 5,000 | scored | 75.4 % | 100 % | 1 | 0 | 100 % | 833 / 1,383 ms |

At 50,000 sellers, v1 found 78 % of the exhaustive top 20 among bulk sellers and 85 % among long multilingual profiles. The scored selection found all of them, at a p95 of 1.4 s.

How to read it:
- v1 dropped good sellers, and it did so most for common terms and rare specialists, the cases where a client needs matching most. The new and long-profile sellers it dropped were dropped by chance (unordered `$limit`), not by merit.
- The scored selection costs time. It scores every candidate in the database instead of stopping at the first few thousand, and p95 went from 64 ms to 561 ms at pool 1,000. At 50,000 sellers p95 reaches 1.4 s. That is acceptable for listing matches on a project page and for the notification job, but beyond that size the latency work under "Still to do" is needed. It is not fast enough for search-as-you-type, which doesn't use this path.
- 100 % certified means each result says, without comparing to anything, that its top 20 is exact. The comparison with the exhaustive ranking confirms it on every query here. A query whose 20th result ties the boundary would be labelled approximate.
- **What this does not show:** relevance. It measures agreement with the exhaustive ranking of the same formula. The population and queries are synthetic and built to stress truncation, not drawn from real users. Latency was measured on one container with nothing else running.

Alternatives considered:
- A MongoDB text index (`$text`) or Atlas Search would rank by their own scores, not the ranking's. Atlas Search is a paid managed service.
- Keeping the rarest clauses in full first is cheaper, but it missed rare specialists (above).
- Raising `MATCH_POOL_LIMIT` delays the problem without removing it.
- The current architecture (stored index documents, exact document frequencies) is kept. Only the selection inside it changed.

CI runs a smaller version on every push (4,000 sellers, pool 300, 6 queries per family) and fails on any certified-but-wrong or non-deterministic result.

## Team formation evaluation

Details are in [TEAM_FORMATION.md](TEAM_FORMATION.md). To reproduce:

```bash
cd api
node eval/run-teams.js --export /tmp/teams.json
python3 eval/cpsat_teams.py /tmp/teams.json /tmp/cpsat.json
node eval/run-teams.js --check /tmp/cpsat.json
```

The second command needs `pip install ortools`.

Results on 300 seeded instances:
- The exact branch and bound agrees with CP-SAT on all 300: both the optimal quality and the minimal cost of a complete team.
- Greedy misses 3 of the 219 feasible instances. It is optimal on 63.4 % of the instances where it finds a team, and loses on average 2.0 % of quality, at worst 34.1 %.
- The exact solver takes about 0.06 ms per instance on average.

This checks the optimisation only, not whether the quality score picks good teams.

## Still to do

1. **Real data:** the procedure and tooling are ready ([INDEPENDENT_EVALUATION.md](INDEPENDENT_EVALUATION.md)): format, consent and personal-data checks, blind pooled sheets, Cohen's κ, adjudication, and a runner that refuses to report without two annotators and κ ≥ 0.4. Still needed:
   - consented, anonymised briefs (Darija in both scripts included) and profiles;
   - two or more annotators who know the Algerian market and did not build the system.
2. **Embeddings:** three models were run on a CPU ([results](#embeddings-three-real-models-on-a-cpu)). Left: run them on the independent set, LaBSE first, and measure latency on the hardware that would serve them.
3. **Requirements analysis:**
   - a labelled set of briefs, with expected needs, missing information and language;
   - precision and recall of the needs found and of the questions asked, for the rules and for Claude;
   - cost and latency per call.
4. **The other direction** (projects for a freelancer): labels and the same metrics. It still ranks the 300 newest open projects; an index like the sellers' is needed when there are more.
5. **Team formation:**
   - done: greedy vs exact vs CP-SAT, infeasibility reports;
   - left: validate the quality weights against real hiring outcomes.
6. **Matching latency under truncation:** the scored selection takes about 0.3–0.75 s at 20,000 sellers and up to 1.4 s (p95) at 50,000. Options, to be measured first: cache `scoreExpression` results per project, or keep a per-term top list in the index.

## Safety rules (in place)

- AI output only fills in the form. The client edits it and decides; nothing is hired or paid automatically.
- Analysis output is validated with zod and passed through `finalize`: budget shares add up to 100 % and amounts never exceed the budget; categories, skills, the wilaya and the questions are checked.
- The endpoint is login-only and rate-limited to 20 calls per user per hour. The project text is sent to an AI provider only when one is configured (`AI_PROVIDER`).
- Matching never notifies a freelancer on text similarity alone. A shared skill, need or category is required.
