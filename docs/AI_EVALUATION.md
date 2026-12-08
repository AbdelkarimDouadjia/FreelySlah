# AI evaluation

**Status: no evaluation has been run yet.** This file says what exists, what is claimed (nothing beyond "it works end to end"), and the plan. No benchmark numbers appear here, because none have been measured.

## What exists

| Component | Implementation | Tested |
|---|---|---|
| Project planner | `services/ai.js` `planProject({title, description, budget})`. With `ANTHROPIC_API_KEY` set, it calls Claude with a zod-validated structured output and returns: category, skills, team or not, roles with a budget split, supervisor advice and tips. Without a key, or on error or refusal, a **keyword planner** produces the same shape. The response carries `source: "ai"` or `"keywords"`, so the UI never presents keyword output as AI. | Keyword path: `collaboration.test.js` and `e2e/collaboration.mjs`. Claude path: **not tested in this environment** (no key). |
| Freelancer matching | `services/matching.js`. Hand-weighted score: skill overlap ×3 plus a coverage bonus; gig category +4; subcategory +2; rating; same wilaya +2; ID verified +0.5. Reasons are returned with each match. | Ranking sanity check in `collaboration.test.js` (the right freelancer comes first; an unrelated one isn't notified). |
| Recommended projects for a freelancer | Same score, reversed; invited projects +10. | `collaboration.test.js` |

Known limits:
- Skills are matched as exact lower-case strings: "React.js" ≠ "React", and Arabic or French terms don't match English ones.
- The weights are guesses.
- Budget, availability and deadlines aren't considered when matching.

## Evaluation plan (next phase)

1. **Dataset** (`api/eval/projects.v1.jsonl`, versioned):
   - 60–100 realistic Algerian project briefs in Arabic, French, English and Darija.
   - Each brief is labelled with the expected skills, whether a team is needed, and plausible roles.
   - A synthetic pool of about 200 freelancer profiles, with **graded relevance labels** for 20 projects.
   - The labels are written by hand. The plan doesn't generate labels with the same model being evaluated.
2. **Metrics:**
   - Skill extraction: precision, recall and F1 against the labels.
   - Ranking: Precision@5, Recall@10 and NDCG@10.
   - Team plans: share of plans within budget (must be 100 %), skill coverage, and how often a plan is infeasible but not flagged.
   - Cost and latency per call.
3. **Systems to compare:**
   - (a) the keyword planner and the current weighted score;
   - (b) BM25 over profile text;
   - (c) multilingual embeddings (for example BGE-M3) with hybrid BM25;
   - (d) Claude structured extraction combined with (c).

   Adopt a more complex system only if it beats the simpler one on the held-out split.
4. **Team formation:** compare greedy selection with a CP-SAT formulation (maximise coverage and suitability, subject to the budget, availability and one person per role). Report cases where no feasible team exists, and never invent one.
5. **Reporting:** this file, with the dataset version, the commit, the exact command, and negative results included.

## Safety rules (already in place)

- AI output only fills in the form. The client edits it and decides; nothing is hired or paid automatically.
- Planner output is validated with zod and clamped: budget shares must add up to at most the budget, and roles are capped.
- The endpoint is login-only and rate-limited (20 per hour per user). The project text is sent to Anthropic only when a key is configured.
