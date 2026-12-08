# Budget-constrained team formation

A team project has several roles, each with a planned share of the budget. Freelancers apply for one role each. The **Team builder** tab (on the project's proposals page, for the client and the hired supervisor) picks one pending proposal per open role so that the team fits the money left and has the highest quality. When no complete team fits, it explains why and what would fix it.

It **does not hire anyone and moves no money.** "Use this team" only re-splits the role budgets so the chosen proposals fit their roles. The client then hires each person through the normal paid flow, which re-checks every limit.

## The problem

- **Open roles:** roles with nobody hired and no hire waiting for payment.
- **Candidates:** the pending work proposals for those roles. Each has a price (its total) and a quality score.
- **Money:** `min(budget left, budget − supervisor fee − planned budgets of the other roles)`. This takes away what is already committed, waiting for payment, or reserved for the supervisor. It also keeps the existing rule that role budgets plus the supervisor fee never exceed the total.
- **Constraints:**
  - one proposal per role;
  - one role per freelancer;
  - total price ≤ money.
- **Objective:** maximise the sum of quality; ties go to the lower cost.

This is a multiple-choice knapsack with a conflict constraint (one role per freelancer). It is NP-hard in general. The sizes seen here (a few roles, tens of proposals each) are small.

## Quality score (0–100, parts shown to the client)

| Part | Weight | How |
|---|---|---|
| Fit to the role | 50 % | Concept-expanded BM25 relevance of the profile to the role's title and skills, scaled to the best profile on the platform, averaged with the share of the role's skills the freelancer lists. Sharing a trade the lexicon recognises counts as at least 0.5. The same ranking as matching ([AI_EVALUATION.md](AI_EVALUATION.md)). |
| Reputation | 30 % | Bayesian average rating: `(3.5 × 3 + sum of stars) / (3 + reviews) / 5`. A single 5★ review does not beat twenty 4.8★ reviews. |
| Experience | 10 % | Completed orders on the platform, `log(1+n) / log(21)`, capped at 20. |
| Supervisor recommendation | 10 % | 1 if the project's hired supervisor recommended the proposal. A recommendation with a prior relationship carries the supervisor's declaration ([SUPERVISION.md](SUPERVISION.md)). |

The weights are a design choice and have not been fitted to data. No real hiring outcomes exist yet to learn them from.

## Solvers (`api/services/teamFormation.js`, pure functions)

- **Exact: depth-first branch and bound.**
  - It searches the roles with the fewest candidates first.
  - It prunes with the cheapest possible completion (cost bound) and the best possible remaining quality (quality bound).
  - When no freelancer applied to two roles, dominated proposals are removed first: those that cost more and are no better than another in the same role.
  - A node limit (2 million) guards the worst case. If the limit is hit, the option is flagged "search stopped early" (`proven: false`). This has not happened in any test.
- **Greedy (baseline):** take the best proposal per role, then, while over budget, make the swap that loses the least quality per dinar saved.
- **Reference: OR-Tools CP-SAT** (`api/eval/cpsat_teams.py`). This is the same model as an integer program, used only in the evaluation. It is not used in production: that would add a Python dependency to the API for instances it solves in under a millisecond anyway.

## Options shown

| Option | Meaning |
|---|---|
| Best team | Maximum quality within the money |
| Lowest cost | Every role covered for the least money (ties: higher quality) |
| Best with a 10 % reserve | Maximum quality within 90 % of the money |
| Start with part of the team | Only when no complete team fits: as many roles as possible first, then the best quality |

Identical teams are shown once. Each option lists:
- per person: role, price, quality and its parts, matched skills, and jobs done;
- the total and the money left;
- which role budgets must move ("rebalance").

## When no complete team fits

The client sees:
- the roles with no proposal;
- the cost of the cheapest complete team and the shortfall;
- remedies, each computed rather than guessed:
  - raise the budget by exactly the shortfall;
  - drop a role, for each role whose removal leaves a team that fits, with that team's cost;
  - find a cheaper proposal for the role whose lowest offer is furthest above its plan;
  - invite freelancers for any role with no proposal.

No team is ever invented. A role without a proposal stays uncovered.

## Applying an option (`POST /api/projects/:id/team-options/apply`, client only)

This runs under the same per-project lock as hiring and editing (`hireSeq` in a transaction):
1. It re-checks each chosen proposal: pending, a work proposal on this project, for an open role, one per role, one role per freelancer.
2. It re-checks that the total fits the money.
3. Each chosen role's budget becomes the chosen price. The other open roles keep their plan if it still fits; otherwise they share what is left in proportion to their plans.
4. Filled roles never change.
5. Finally it re-checks that role budgets plus the supervisor fee fit within the total, and that the total still covers what is committed.

## Evaluation (`api/eval/run-teams.js`, run in CI)

The evaluation uses 300 seeded random instances:
- 2–6 roles, 0–15 proposals each (about 5 % of roles get none);
- about 10 % of bids come from someone who also bid on another role;
- the budget ranges from 60 % to 140 % of the planned total.

The exact solver is cross-checked against CP-SAT on the same instances.

| Measure | Result |
|---|---|
| Instances with a complete team within budget | 219 / 300 |
| Exact solver agrees with CP-SAT (optimal quality, and minimal cost of a complete team) | **300 / 300** |
| Exact solver proved optimal (no node-limit stop) | 300 / 300 |
| Greedy found a team when one exists | 216 / 219 (misses 3) |
| Greedy optimal when it found a team | 137 / 216 (63.4 %) |
| Greedy quality gap when it found a team | mean 2.0 %, worst 34.1 % |
| Time per instance (exact, two solves) | mean 0.06 ms, max about 1 ms |

A separate stress run used 8–12 roles × 40–60 proposals each, 20 instances per size. The exact solver finished in at most 11 ms on all of them, and every result was proven optimal.

**Conclusion:** on these sizes the exact solver costs nothing noticeable, never misses a feasible team, and avoids greedy's occasional large losses. It is the one used in production. Greedy is kept only as the comparison baseline.

**Limits of this evaluation:**
- The instances are synthetic. Prices and qualities are random around each role's plan, not real bids.
- It measures the optimisation only. Whether the quality score predicts good teams is untested, and needs hiring outcomes from real use.

## Tests

- `api/tests/teams.test.js` (6) covers:
  - exact beats greedy on a known case;
  - one role per freelancer;
  - the three options and the dedup;
  - infeasibility (shortfall, drop a role, more proposals, a partial team, a role with no proposal);
  - the Bayesian rating;
  - the endpoints on a real project: options, permissions, apply, a hire that only fits after applying, the pending seat excluded, and a pick over the free money refused.
- `e2e/collaboration.mjs` drives the Team builder in a browser: the "no complete team" explanation, then "Use this team" on a partial team.

## Not done

- Weights are not learned from outcomes.
- There is no availability or schedule overlap between members.
- There is no "team chemistry" term, for example past collaborations.
- Hourly projects use the proposal's estimated total.
