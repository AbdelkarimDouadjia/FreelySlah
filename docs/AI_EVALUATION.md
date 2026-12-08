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
| embedding | **not run**: no embedding model is available here (huggingface.co is blocked by this environment's network proxy, and no paid embedding API is configured). The slot exists: `embeddingScores(embed, …)` in `services/ranking.js`. |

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

**Production now uses the hybrid** (commit after `ba75770`).

- When the category is right, it matches the baseline within noise.
- When the category is missing or wrong, the baseline collapses, to zero for Darija briefs, while the hybrid keeps nDCG@10 near 0.89.
- Candidate retrieval was widened at the same time. The old database query needed an exact skill or category match, so an Arabic profile could never be found for a French brief.

### How far to trust this

- **Author bias.** The same author (the AI assistant developing this repository) wrote the profiles, the briefs, the relevance rule and the lexicon that bm25c and the hybrid use. That favours exactly the systems that won. Independent annotators and real briefs are needed before any claim.
- **Small.** There are 12 test queries, and the dev score is near its ceiling, so the weights may be overfitted.
- **Synthetic.** The profiles are short and clean; real profiles are noisier, often empty, and mix languages.
- **No embeddings.** A multilingual embedding model (for example multilingual-e5 or BGE-M3) might close the gap without a hand-written lexicon. That remains untested.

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

1. **Real data:**
   - collect consented, anonymised briefs and profiles once the beta runs;
   - have two or more people who know the Algerian market label relevance, and report their agreement (Cohen's κ);
   - replace `matching.v1-seed` with that set.
2. **Embeddings:** allow huggingface.co (or a hosted embedding API) and run the `embedding` system and a hybrid with it on the same split.
3. **Requirements analysis:**
   - a labelled set of briefs, with expected needs, missing information and language;
   - precision and recall of the needs found and of the questions asked, for the rules and for Claude;
   - cost and latency per call.
4. **The other direction** (projects for a freelancer): labels and the same metrics.
5. **Team formation:**
   - done: greedy vs exact vs CP-SAT, infeasibility reports;
   - left: validate the quality weights against real hiring outcomes.

## Safety rules (in place)

- AI output only fills in the form. The client edits it and decides; nothing is hired or paid automatically.
- Analysis output is validated with zod and passed through `finalize`: budget shares add up to 100 % and amounts never exceed the budget; categories, skills, the wilaya and the questions are checked.
- The endpoint is login-only and rate-limited to 20 calls per user per hour. The project text is sent to an AI provider only when one is configured (`AI_PROVIDER`).
- Matching never notifies a freelancer on text similarity alone. A shared skill, need or category is required.
