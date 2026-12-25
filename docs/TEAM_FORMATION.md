# Team formation: budget, schedule and availability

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

## Time: availability, schedules and dependencies

The Team builder plans in time as well as money (`api/services/teamSchedule.js`, `api/services/availability.js`).

**On the project (client):**
- an optional start date and deadline (the deadline is the last day work may happen);
- per role, `dependsOn`: roles that must finish before it starts (finish-to-start). Cycles are refused (`DEPENDENCY_CYCLE`). A prerequisite already held by a hired freelancer is no longer a choice, but it still constrains the roles that wait for it (see "Hired prerequisites" below).

**From the freelancer, three sources kept apart:**

| Source | Where | Meaning |
|---|---|---|
| Declared | Profile (Settings → Availability): hours a week, available from, most jobs at once, time off. Proposal: start date, days needed, hours a week. | What they say. Every field may stay empty. |
| Confirmed | Hires on the platform carry a plan (start, end, hours a week). | **Tentative** while the payment is pending and its reservation (`reservedUntil`) has not ended; **confirmed** once paid; released when the work ends. |
| Estimated | Running jobs without a plan (gig orders, older hires). | Counted at 10 h a week each, and always reported as an estimate. |

**Missing is unknown, never unlimited:**
- free capacity = declared hours − confirmed − tentative − estimated, or *unknown* when no hours are declared;
- a proposal with no duration (and no hours to derive one from) has no schedule;
- such a candidate never gets a promised date. With a deadline it is left out of every team and listed under "Not placed in any team". Without a deadline it may appear in the quality and cost options, with "finish date unknown", and never in the earliest, balanced or safest options;
- a candidate who is fully booked or at their job limit is never placed in a team;
- a candidate whose free hours are below what they offered is placed with a stretched duration (`stretched`).

**Timing per candidate:**
- start = the latest of day 0, their declared start and their proposal's start;
- duration = the proposal's days, or hours ÷ weekly hours for hourly projects;
- time off pauses the work;
- risk (used only by the safest option) = 0.1 when it rests on declared capacity, 0.25 with estimated jobs, 0.35 when only the proposal says how much time they have.

## Solvers with a schedule (`teamSchedule.js`, pure functions)

- **Exact scheduling branch and bound.**
  - It assigns roles in dependency order, computing each finish exactly (time off included).
  - It prunes with cost, quality and finish bounds recomputed at every node from the candidates still possible: free, affordable, and on time from the earliest their prerequisites can finish.
  - It removes dominated candidates. For roles without prerequisites the finish is one number. Otherwise d is never later than c for any ready day exactly when d's duration ≤ c's and d's release + duration ≤ c's. This is only applied when the better freelancer bid on no other role.
  - Limits: 2 million nodes and **1 s per solve**. Past either, the best team found comes back flagged "search stopped early" (`proven: false`). A search stopped without a team says "search stopped" instead of claiming none exists.
  - With no deadline and no dependencies it gives the same optimum as the budget-only solver on all 300 benchmark instances (a test).
- **Greedy scheduling baseline (list scheduling):** roles in dependency order; for each, the best-quality candidate who is free, leaves money for the cheapest choice of every later role, and finishes in time. No backtracking.
- **Reference: OR-Tools CP-SAT** (`api/eval/cpsat_schedule.py`). This is an independent model:
  - one start variable per role;
  - each candidate's finish read from a table indexed by the start day (an element constraint), which handles time off;
  - finish-to-start precedence, one role per freelancer.

  It is used for evaluation only.

The budget-only solver (`teamFormation.js`) is unchanged. It is kept as the baseline and for its own CP-SAT check.

## Options shown

| Option | Meaning |
|---|---|
| Best team | Maximum quality within the money, finishing by the deadline |
| Lowest cost | Every role covered for the least money (ties: higher quality) |
| Earliest finish | The earliest possible end, within the money (ties: higher quality) |
| Balanced | ½ quality + ¼ money + ¼ time, each scaled to 0–1 (against the best possible quality, the budget, and the deadline or a slow reference schedule) |
| Safest plan | Maximum quality within 90 % of the money that still meets the deadline when every duration slips by its risk. It replaces the earlier "10 % reserve" option. |
| People and agents | Only when an agent covers an open role in full: that agent takes the role, and the best people take the others. See "People and AI agents in one team" |
| Start with part of the team | Only when no complete team fits: as many roles as possible first, then the best quality |

Identical teams are shown once, with the other objectives they also win listed ("Also the: …"). Each option lists:
- per person: role, price, quality and its parts, matched skills, and jobs done;
- per person: start and finish dates, what the timing rests on (declared, estimated or proposal only), and whether they are on the critical path;
- the finish date and the days to spare before the deadline;
- the total and the money left;
- which role budgets must move ("rebalance").

## When no complete team fits

The client sees the reasons, each found by relaxing one constraint at a time:
- `no_proposals`: a role has no proposal;
- `availability_unknown`: all of a role's applicants left their timing unknown (with a deadline);
- `budget`: the cheapest complete team that is on time, and the shortfall;
- `deadline`: the earliest complete team within the money, and how many days late it is;
- `too_late`: a role nobody can finish by the deadline even when started as early as possible, and the roles it waits for;
- `search_stopped`: the search hit its limit before proving anything;
- `combination`: none of the above alone; for example one freelancer is the only bidder on two roles.

Remedies are computed rather than guessed:
- raise the budget by exactly the shortfall;
- move the deadline to the earliest possible finish;
- do both, when neither alone is enough;
- drop a role, for each role whose removal leaves a team that fits (its dependants then stop waiting for it), with that team's cost and finish;
- find a cheaper proposal for the role whose lowest offer is furthest above its plan;
- ask a role's applicants for their availability;
- give a role with no proposal to the agent that covers it, when there is one (`use_agent`);
- invite freelancers for any role with no proposal.

No team is ever invented. A role without a proposal stays uncovered.

## Applying an option (`POST /api/projects/:id/team-options/apply`, client only)

This runs under the same per-project lock as hiring and editing (`hireSeq` in a transaction):
1. It re-checks each chosen proposal: pending, a work proposal on this project, for an open role, one per role, one role per freelancer.
2. It re-checks that the total fits the money.
3. Each chosen role's budget becomes the chosen price. The other open roles keep their plan if it still fits; otherwise they share what is left in proportion to their plans.
4. Filled roles never change.
5. Finally it re-checks that role budgets plus the supervisor fee fit within the total, and that the total still covers what is committed.
6. It schedules the chosen proposals together, on the server, with the same timing as the options, and stores each one's slot on the proposal (`schedule`: start, end, hours a week, days, `rev`). See "From the chosen schedule to the hire".

## From the chosen schedule to the hire

The dates the Team builder shows are the dates the hire reserves. Nothing is re-derived at hiring time.

**Slots and agreement:**
- A slot equal to what the freelancer offered is `agreed` at once. "Equal" means the same first day, the same number of days and the same hours a week.
- Any other slot is `proposed`, and the freelancer is notified. Its `changes` say how it differs: `later_start`, `earlier_start`, `longer`, `shorter`, `fewer_hours`, `other_hours`, or `dates_set` (they gave no duration). Typical cases:
  - a developer who offered to start today but waits for the designer;
  - a freelancer with fewer free hours than offered, whose job is stretched over more days.
- The freelancer answers with `POST /api/proposals/:id/schedule { rev, accept }`. They see it on the project page under "Schedule chosen by the client".
  - The answer applies only to the revision they were shown. Choosing again creates a new revision, and an older answer is refused (409 `SCHEDULE_CHANGED`).
  - Only that freelancer can answer.
- A slot that can't be dated is stored as `none`. This happens when capacity or duration is unknown, when a prerequisite has no reliable end, or when a prerequisite role was not chosen. The hire then falls back to the freelancer's own offer, as before.
- When the freelancer edits the proposal, any chosen slot is withdrawn (`none`): new terms need a new choice.

**At hiring** (`POST /api/proposals/:id/accept`, in the hire's transaction):
- `SCHEDULE_NOT_AGREED` (409) while the slot waits for the freelancer, and `SCHEDULE_DECLINED` (409) once they refused it.
- With an agreed slot, the order or milestone contract reserves exactly its start, end and hours a week, after these re-checks:
  - `SCHEDULE_STALE` when it starts before today or before the project's start date;
  - `SCHEDULE_PAST_DEADLINE` when it ends after the deadline;
  - `SCHEDULE_CONFLICT` when a role it waits for is now planned to end after its start, or has no reliable end (unknown, overdue or disputed);
  - `SCHEDULE_CONFLICT` also when a hired role that waits for this one is planned to start before this one ends;
  - the capacity check (`CAPACITY_FULL`, `CAPACITY_MAX_JOBS`) on the agreed hours.
- Without a slot, the hire uses the freelancer's offer. The start is a whole day: the latest of today, the project start, the proposal start and the declared earliest start. It is still refused with `SCHEDULE_CONFLICT` when it would start before a hired prerequisite's planned end.
- The hire locks the proposal (`termsSeq`). An edit or a schedule answer racing with it is refused rather than interleaved.
- No money moves automatically. Every hire is still a separate, client-initiated, paid step.

## Hired prerequisites

When a role that open roles depend on is already held, the Team builder reads that hire:

| Prerequisite hire | Effect on the roles that wait for it |
|---|---|
| Delivered or completed (order), completed or ended (contract) | None |
| Running or awaiting payment, with a planned end | Candidates start no earlier than that end (`timing.waitsFor`) |
| No planned end | Not schedulable: `prerequisite_unknown` |
| Planned end passed, not delivered | Not schedulable: `prerequisite_overdue` |
| Disputed (the order or a milestone of the contract) | Not schedulable: `prerequisite_disputed` |

A non-schedulable candidate gets no promised date, exactly like one with unknown availability. The response also lists the prerequisites with their state (`prerequisites`).

## People and AI agents in one team (`api/services/agents/seats.js`, `teamWork.js`)

An agent can hold a role, next to people. It gets no new access: it still works only through a run that the client prepares, approves and reviews ([AGENTS.md](AGENTS.md)).

**Which roles an agent can take**
- It must cover **every** skill of the role. The skills it covers are a fixed list in the registry, compared exactly (case and accents aside), in English, French and Arabic. "Data analysis" and "React" in one role stays with people.
- Only agents with a published evaluation have such a list. Today: the data analyst and the document reader.
- A team keeps at least one person (`PEOPLE_NEEDED`). When agents could take every role, the one with the most applicants stays with people.
- The client can keep any role for a person ("Keep a person", `?people=roleId,…`).

**How the plan is made**
- It is one more objective of the same solver: the agent is the only candidate for its role, for one working day (the run takes seconds; preparing and checking it do not), at the agent's price (0 DZD during the preview).
- Dates run through it like through any role: it waits for its prerequisites, and the roles after it wait for it.
- An agent has **no quality score**. The plan is compared with the others on its people, its cost and its dates, and the page says so. It never replaces "Best team", which is made of people only.

**What happens when the client uses it**

| Step | Effect |
|---|---|
| "Use this team" with `{ roleId, agent }` | After a confirmation, the agent holds the role, and the role's budget goes back to the project. The people who applied keep their pending proposal. |
| The client runs the agent for the role (`forRole`) | The run is linked to the role. It is an ordinary run: approval first, then review. |
| The client accepts the result | In one transaction: the role is done, its pending applicants are told, and the team can read the result. The team never sees the input or the client's note. |
| The client rejects it | The role stays with the agent; the client can run it again. |
| "Give the role back to people" (`DELETE /api/projects/:id/roles/:roleId/agent`) | The role opens again with its earlier budget, or what is left of it. Refused when nothing is left (`NO_BUDGET_LEFT`). |

- A hire whose start depends on the agent's role is refused until the result is accepted or the start moves.
- The project cannot be accepted while an agent's role has no accepted result (`AGENT_WORK_OPEN`).

**What this does not claim:** the plan does not predict that an agent does the job as well as a person. The agent's page shows its evaluation, and the client reads the result before it counts.

Tests: `api/tests/hybridTeams.test.js` (6) and `e2e/hybrid.mjs` (8 steps, one in Arabic on a phone).

## Team discovery before proposals (`api/services/teamDiscovery.js`)

A team can be put together before anyone bids. There are three states, never mixed up:

| State | Who | Stored | Binding? |
|---|---|---|---|
| **Suggested** | The platform: the best matches per open role (same ranking as matching), with their timing and capacity | No, computed on each view | No; the freelancer is not told anything |
| **Interested** | The freelancer: "I'd take this role", with an indicative price, a schedule and a pitch (20+ characters) | `TeamInterest` | No; one role per freelancer per project, withdrawable |
| **Confirmed** | The client proposes a team made only of interested freelancers. It is confirmed when every member accepts. | `TeamDraft` | No money, no hire |

The client's view ("Find a team" tab, `GET /api/projects/:id/discovery`) shows:
- each open role's suggested and interested freelancers;
- the best team from the interested freelancers only (one that can be proposed now);
- a team from everyone. Where nobody quoted, the role's planned budget stands in, flagged `priceEstimated`;
- teams found with the same scheduling optimizer, so suggested freelancers who said nothing about their time get no date.

The rules for a proposed team:
- **Proposing** (`POST /api/projects/:id/teams`, client only) is refused unless:
  - every member is interested;
  - there is one member per open role and one role per freelancer;
  - the total fits the money free for the open roles.
- One team is active at a time. A new proposal replaces a team still waiting for answers, but not a confirmed one (`TEAM_CONFIRMED`).
  - Proposing runs in a transaction under the project's lock (the same `hireSeq` as hiring).
  - A partial unique index (`one_active_team`: one document per project with `active: true`) makes the database refuse a second active team even if the code were wrong. Three simultaneous proposals leave exactly one active team.
- **Terms are snapshotted.** Each member's place stores the terms it stands on: price, schedule, pitch, and the revision of their interest.
- **Material changes need reconfirmation.** A new price or schedule from a member of an active team is a material change. A new pitch alone only refreshes the snapshot. On a material change:
  - the team gets a new `version` and goes back to "proposed";
  - the previous version's terms and answers are kept in `history`;
  - the member who changed counts as agreeing;
  - the other members must answer again, and the client confirms the new version (`POST /api/projects/teams/:id/reconfirm { version }`);
  - the team is confirmed only when the client and every member agreed to the same version.
  Once a member has turned their place into a proposal, later interest changes no longer touch the team: the proposal carries its own terms.
- **Answers** (`POST /api/projects/teams/:id/respond { accept, version }`) name the version that was shown. An answer to an older version is refused (`TEAM_CHANGED`). Answers are conditional updates, so simultaneous answers can't both "win" and the team is confirmed exactly once. One "no" declines it.
- **Eligibility is checked again** when the team is proposed, when a member says yes, when the client reconfirms, and when a member turns their place into a proposal. The checks:
  - the account still sells, is not suspended and is not deleted (`MEMBER_INELIGIBLE`);
  - the member has no seat on the project (`MEMBER_SEATED`);
  - the role is still open, with no hire pending (`ROLE_NOT_OPEN`).
- A member withdrawing their interest, or switching role, cancels any team they are in, confirmed or not. The client can cancel too.
- Once the team is **confirmed**, each member turns their place into a normal proposal (`POST /api/projects/teams/:id/proposal`, idempotent):
  - it carries the agreed snapshot (price, schedule, pitch), not whatever the interest says now;
  - a revision mismatch is refused (`TERMS_CHANGED`);
  - it runs in one transaction under the project's lock: the checks, the proposal, the link on the team and the proposal count. Two simultaneous requests create one proposal. The client then hires through the usual paid flow, which re-checks the budget, the seat and the freelancer's capacity.

Teams saved before versions existed are migrated at start-up (`migrateTeamDrafts`): `active` from the status, version 1, and each earlier "yes" counted for version 1.

Tests: `api/tests/discovery.test.js` (7) covers:
- suggestions before any application, with estimated prices and no promised dates;
- validation of interest;
- one role per freelancer;
- teams from the interested;
- refusing non-interested members, over-budget teams and a second confirmed team;
- simultaneous acceptance;
- declining, withdrawing and cancelling;
- proposal from a confirmed team, then a paid hire;
- a pitch change kept silent vs a price change making version 2: old answers refused, the client reconfirms, and the proposal carries the agreed price;
- three simultaneous proposals leaving one active team, and the database refusing a second one;
- eligibility re-checked at answer, proposal and conversion time (left seller mode, suspended, role taken by a direct hire);
- a conversion sent twice at the same moment creating one proposal.

Mutation-checked: without re-terming, without the index, or without the check at answer time, the matching test fails.

## Capacity reservations during hiring and payment

Hiring (`POST /api/proposals/:id/accept`) works like this:
1. Inside its transaction, it increments the freelancer's `capacitySeq`. Two clients hiring the same person at the same moment therefore conflict, and the retried one sees the first one's reservation.
2. It then checks the limits the freelancer declared:
   - `CAPACITY_FULL` (409, with free and needed hours) when the job's hours a week exceed what is free. A hire without planned hours counts as 10 h a week, the same estimate the capacity summary uses for running jobs without a plan (`estimated: true` in the details). Before, it counted as 1 h and could pass a check that the summary would then report as overbooked;
   - `CAPACITY_MAX_JOBS` (409) at their limit of jobs at once.
3. The order (or milestone contract) stores the plan: the agreed slot when there is one, otherwise a slot from the freelancer's offer (see "From the chosen schedule to the hire").

The rest of the lifecycle:
- **Tentative:** a pending payment holds the time only until its reservation ends. An expired reservation stops counting even if the clean-up job never ran (a crash, say), because the check reads `reservedUntil` itself.
- **Confirmed:** once paid, the order (or the active contract) counts as confirmed. A milestone contract counts once, through the contract.
- **Late payment:** a payment that arrives after its reservation ended re-checks capacity. If someone else took the time meanwhile, the hire is refused and refunded, the same rule as the budget.
- **Nothing declared:** a freelancer who declared nothing can still be hired, because the client decides. The capacity is then recorded but reported as unverified.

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

## Scheduling evaluation (`api/eval/run-schedule.js`, run in CI)

There are 300 synthetic instances (`eval/schedule-instances.js`). They are built on the same 300 budget instances (seed 42) and add, with seed 7:
- random role dependencies (a DAG);
- per candidate a start day, a duration, sometimes time off, and a risk;
- unknown availability for about 8 % of candidates;
- deadlines from 0.8× to 1.8× a typical critical path.

The CP-SAT reference was run on all 300 locally. CI runs it on the first 100. Metrics are in `api/eval/results/schedule-v1.json`.

| Measure | Result |
|---|---|
| Instances with a complete team within budget **and** deadline | 181 / 300 |
| Scheduler agrees with CP-SAT (optimal quality with the deadline; earliest finish within the money) | **300 / 300** |
| Scheduler proved optimal | 300 / 300 |
| Budget-only B&B: its team (chosen blind to time) is late or has an unknown finish | **135 / 219 (61.6 %)**: 67 late (median 12 days), 68 unknown |
| Greedy scheduling found a team when one exists | 138 / 181 (76.2 %) |
| Greedy optimal when it found one | 88 / 138 (63.8 %); quality gap mean 4.5 %, worst 34.4 % |
| Safest plan exists | 113 / 181 (same team as Best on 9) |
| Quality given up by the safest plan | mean 10.3 % |
| Finishes on time when durations slip up to 2 × risk (200 draws per instance) | Best 62.5 % vs Safest **86.4 %** |
| Infeasible instances with at least one computed remedy | 119 / 119 |
| Time per solve (scheduler) | mean 0.12 ms, max about 9 ms |

**Stress** (`api/eval/stress-schedule.js`): 8–12 roles × 40–60 proposals each, 20 instances per size, 4 objectives each. Quality results were checked against CP-SAT (60 s limit, all proven); metrics are in `api/eval/results/schedule-stress-v1.json`.

| Roles | Solves stopped by the 1 s limit | Stopped quality results vs CP-SAT optimum | Feasible team missed |
|---|---|---|---|
| 8 | 39 / 80 | same on 16 / 20; otherwise mean 0.4 % below | 0 |
| 10 | 41 / 80 | same on 7 / 20; otherwise mean 3.7 % below | 0 |
| 12 | 57 / 80 | same on 2 / 20; otherwise mean 4.6 % below (worst 12.8 %) | 0 |

**Negative results, stated plainly:**
- At these large sizes the exact solver is not exact within its time limit. The balanced objective has the weakest bound and stops most often. The budget-only solver, by contrast, proved every stress instance. Here the deadline couples the roles, and the dominance pruning has more dimensions.
- The product caps a project at 12 roles. Real projects are expected to be far smaller (benchmark: 2–6 roles, ≤ 15 proposals, always proven). Big projects get a good team flagged "search stopped early", not a guaranteed best one.
- Greedy misses about one feasible team in four once deadlines and dependencies matter (it missed 3 in 219 without them).
- The safest plan does not exist on 38 % of the feasible instances: keeping 10 % aside and absorbing the slip is often impossible.
- The slip model (uniform up to 2 × risk), the risk levels and the balanced weights are assumptions, not measurements. **All of this is synthetic data: it describes the algorithms, not the marketplace.**

## Sensitivity of the quality weights, and newcomers (`api/eval/team-sensitivity.js`)

The weights (50 % fit, 30 % reputation, 10 % experience, 10 % recommendation) and the rating prior (3.5★ worth three reviews) are judgement calls, not fitted to hiring outcomes. The study measures two things:
- how much the chosen team depends on these choices;
- whether newcomers get a fair chance.

**Set-up:**
- the 400 seeded team-formation instances (roles, prices, budgets);
- each candidate gets a fit to the role, reviews, completed jobs and sometimes a recommendation;
- 39 % of candidates are newcomers, with no review and no job;
- for each variant, the exact solver picks the best team within budget, which is compared with the team the production weights pick.

**Newcomer ratio:** a newcomer's chance of being picked divided by an experienced freelancer's chance, among candidates with a similar fit to the role (three fit buckets).

**The control:** with quality = fit alone, the ratio must be near 1. It is (0.85–0.94 in the two upper buckets), and a test keeps it so. A biased random generator once made it 0.46, and the test catches that.

Results (`node api/eval/team-sensitivity.js --count 400`, `api/eval/results/team-sensitivity-v1.json`):

| Variant | Team changes | Members changed | Production's quality loss if this variant were right (mean / max) | Newcomers among picks | Newcomer ratio (fit low / mid / high) |
|---|---|---|---|---|---|
| **production** | — | — | — | 16.7 % | 0.70 / **0.37 / 0.26** |
| fit ×1.5 | 27.5 % | 9.2 % | 0.2 % / 4.5 % | 21.2 % | 0.92 / 0.50 / 0.36 |
| fit ×0.5 | 44.1 % | 17.8 % | 0.8 % / 7.0 % | 11.5 % | 0.37 / 0.20 / 0.17 |
| rating ×0.5 / ×1.5 | 15.9 % / 15.9 % | 5.2 % / 5.9 % | 0.1 % / 0.1 % | 18.4 % / 15.4 % | 0.43 / 0.33 (mid) |
| experience ×0.5 / ×1.5 | 21.7 % / 13.2 % | 6.9 % / 4.8 % | 0.2 % / 0.1 % | 21.9 % / 14.0 % | 0.48 / 0.28 (mid) |
| **no experience term** | 42.4 % | 16.7 % | 0.8 % / 7.2 % | 29.8 % | 1.01 / **0.66 / 0.61** |
| prior worth 1 / 10 reviews | 6.1 % / 9.8 % | 1.7 % / 3.0 % | 0.0 % / 0.0 % | 16.4 % / 17.4 % | 0.36 / 0.40 (mid) |
| prior mean 3.0 / 4.0 | 9.5 % / 11.9 % | 3.3 % / 3.7 % | 0.0 % / 0.0 % | 15.1 % / 18.9 % | 0.32 / 0.43 (mid) |
| fit only (control) | 69.8 % | 34.4 % | 4.0 % / 22.7 % | 38.6 % | 1.34 / 0.85 / 0.94 |
| reputation first | 49.8 % | 20.3 % | 0.8 % / 6.5 % | 10.8 % | 0.36 / 0.19 / 0.15 |
| equal weights | 63.4 % | 30.0 % | 4.4 % / 21.7 % | 11.0 % | 0.22 / 0.19 / 0.18 |

What this says, on synthetic data:
- **Robust in quality, not in membership.** Moving any single weight by ±50 % changes the team in 13–44 % of instances. But the production team then loses only 0.1–0.8 % of quality on average, measured with the other weights. Small changes swap near-equivalent people.
- **Newcomers are strongly disadvantaged.** At the same fit, a newcomer is picked about a third as often as an experienced freelancer in the middle and top buckets: 0.37 and 0.26, far below the usual four-fifths (0.8) guideline. Two causes:
  - the experience term gives newcomers 0 by construction;
  - the rating prior (3.5★) sits below the typical experienced average.
- **Experience is the main lever.** Without the experience term, the ratio rises to 0.61–0.66, newcomers' share of picks goes from 16.7 % to 29.8 %, and the production weights' mean quality loss is 0.8 %. The prior's settings barely matter.

**What shipped (the default ranking is unchanged):**
- **A ranking policy the client chooses** in the Team builder (`GET /api/projects/:id/team-options?policy=`):
  - `standard`, the default, is the production weights above;
  - `no_experience` drops the experience term and keeps the others' proportions (fit 0.56, reputation 0.33, recommendation 0.11). It is exactly the "no experience term" row of the table; a test checks the two are equal.
  The response names the policy used.
- **An "Emerging talent" option** in every set of options where a newcomer applied. A newcomer has no completed job and no review on the platform; candidates carry a `newcomer` flag.
  - The option is the best team, by the chosen policy's quality, that gives at least one newcomer a place.
  - It satisfies the same money, deadline, dependency and one-role-per-person constraints as every other option.
  - It is found by fixing each of the 12 strongest newcomers on their role in turn and solving again.
  - When the best team already includes a newcomer, that team is also labelled "emerging".
  - When no newcomer fits every constraint, no such option is invented.
  - Its quality is shown, so the cost of the choice is visible.

Still open: whether to make `no_experience` the default, or to require a selection ratio of 0.8. Both need evidence from real hires, not only the synthetic study.

**Limits:**
- Synthetic population; real fit, review and price distributions will differ.
- Fairness is measured only between newcomers and experienced freelancers. FreelySlah records no gender or other protected attribute, so nothing else can be measured. Wilaya is not part of the quality score.
- No hiring outcomes exist yet to say which weights predict a good result.

## Tests

- `api/tests/teams.test.js` (6) covers:
  - exact beats greedy on a known case;
  - one role per freelancer;
  - the three options and the dedup;
  - infeasibility (shortfall, drop a role, more proposals, a partial team, a role with no proposal);
  - the Bayesian rating;
  - the endpoints on a real project: options, permissions, apply, a hire that only fits after applying, the pending seat excluded, and a pick over the free money refused.
- `api/tests/schedule.test.js` (10) covers the pure scheduling solver:
  - time off, order and cycles;
  - the critical path;
  - the deadline changing the best team because of a dependency;
  - each objective;
  - unknown availability never treated as unlimited;
  - the safest and partial options;
  - every infeasibility reason and remedy;
  - equality with the budget-only solver on 300 instances;
  - exact vs greedy validity on 120 scheduling instances.
- `api/tests/availability.test.js` (7) works through the API:
  - declaring availability (empty = unknown, nonsense refused);
  - project dates and dependencies (positions → ids, cycle, past and reversed deadlines);
  - team options on a real project with a deadline, a dependency, time off, a fully booked and an unknown candidate, then an impossible deadline;
  - capacity: tentative, expired (crash), confirmed, a late payment refunded, two simultaneous hires (one yes, one no), the job limit, undeclared capacity, and milestone contracts.
- `api/tests/scheduleAgreement.test.js` (4) covers the chosen schedule end to end through the API:
  - a developer waiting on a designer gets a later slot that needs agreement, and both hires reserve exactly the chosen dates and hours;
  - a job stretched by low capacity;
  - a declined slot, a re-chosen slot with stale answers refused, a moved deadline, a start in the past, a prerequisite that now ends later, and an edited proposal falling back to the offer and clashing;
  - team options with a hired prerequisite that is planned, unknown, overdue, disputed and delivered.
  Mutation-checked: ignoring the agreed slot at hiring fails three tests; ignoring hired prerequisites fails the fourth.
- `api/tests/teamPolicy.test.js` (3) covers:
  - the policies against the studied weights;
  - the emerging option: chosen within budget, deadline and dependencies; not invented when none fits; merged with "best" when that already includes a newcomer;
  - the policy on a real project: standard unchanged, equal quality without experience, unknown policy refused, and the emerging option picking the newcomer.
- `e2e/collaboration.mjs` drives the Team builder in a browser: the "no complete team" explanation, then "Use this team" on a partial team.

## Not done

- Weights are not learned from outcomes. Neither are the risk levels and the balanced mix.
- Capacity is summed over the whole window, not day by day. This is conservative: two commitments that don't overlap each other both count.
- Only finish-to-start dependencies; no partial overlap or lag.
- Freelancers' timing is self-declared. Nothing yet measures whether they keep to it.
- There is no "team chemistry" term, for example past collaborations.
- Hourly projects use the proposal's estimated total.
