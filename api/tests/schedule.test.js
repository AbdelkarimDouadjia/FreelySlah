// Scheduling-aware team formation: pure solver tests (no database).
import { test } from "node:test";
import assert from "node:assert/strict";
import { finishAt, topoOrder, scheduleTeam, solveSchedule, solveGreedySchedule, formScheduledTeams } from "../services/teamSchedule.js";
import { solveExact } from "../services/teamFormation.js";
import { makeInstances } from "../eval/team-instances.js";
import { makeScheduleInstances } from "../eval/schedule-instances.js";

const c = (id, roleId, price, quality, more = {}) => ({ id, roleId, freelancerId: more.f || id, price, quality, release: 0, duration: 10, risk: 0.1, ...more });

test("finishAt: absences pause the work; a start inside an absence moves to its end", () => {
  assert.deepEqual(finishAt({ duration: 10 }, 0), { start: 0, finish: 10 });
  assert.deepEqual(finishAt({ duration: 10, absences: [[5, 8]] }, 0), { start: 0, finish: 13 });
  assert.deepEqual(finishAt({ duration: 10, absences: [[0, 4]] }, 2), { start: 4, finish: 14 });
  assert.deepEqual(finishAt({ duration: 4, absences: [[10, 20]] }, 0), { start: 0, finish: 4 }); // before the absence
  assert.deepEqual(finishAt({ duration: 5, absences: [[3, 5], [6, 9]] }, 0), { start: 0, finish: 10 });
  assert.equal(finishAt({ schedulable: false, duration: 3 }, 0).finish, Infinity); // unknown is never "available now"
});

test("topoOrder: dependency order, and cycles are reported", () => {
  const { order } = topoOrder([{ id: "b", dependsOn: ["a"] }, { id: "a" }, { id: "c", dependsOn: ["b", "a"] }]);
  assert.deepEqual(order.map((r) => r.id), ["a", "b", "c"]);
  const bad = topoOrder([{ id: "a", dependsOn: ["b"] }, { id: "b", dependsOn: ["a"] }, { id: "c" }]);
  assert.equal(bad.order, null);
  assert.deepEqual(bad.cycle.sort(), ["a", "b"]);
  assert.throws(() => solveSchedule({ roles: [{ id: "a", dependsOn: ["b"] }, { id: "b", dependsOn: ["a"] }], candidates: [] }), { code: "DEPENDENCY_CYCLE" });
});

test("scheduleTeam: finish-to-start, release dates and the critical path", () => {
  const roles = [{ id: "design" }, { id: "dev", dependsOn: ["design"] }, { id: "copy" }];
  const s = scheduleTeam(roles, [c("d", "design", 1, 1, { duration: 5 }), c("v", "dev", 1, 1, { duration: 10, release: 2 }), c("w", "copy", 1, 1, { duration: 3, release: 7 })]);
  assert.deepEqual(s.byRole.design, { start: 0, finish: 5, waitedFor: null });
  assert.equal(s.byRole.dev.start, 5);
  assert.equal(s.byRole.dev.finish, 15);
  assert.equal(s.makespan, 15);
  assert.deepEqual(s.critical, ["design", "dev"]);
});

test("the deadline changes the best team; the dependency is what makes it late", () => {
  const roles = [{ id: "design" }, { id: "dev", dependsOn: ["design"] }];
  const cands = [
    c("slowStar", "design", 30, 90, { duration: 20 }),
    c("quick", "design", 30, 60, { duration: 5 }),
    c("dev1", "dev", 40, 80, { duration: 15 }),
  ];
  const free = solveSchedule({ roles, candidates: cands, budget: 100, objective: "quality" });
  assert.deepEqual(free.picks.map((p) => p.id).sort(), ["dev1", "slowStar"]);
  assert.equal(free.makespan, 35);
  const due = solveSchedule({ roles, candidates: cands, budget: 100, deadline: 25, objective: "quality" });
  assert.deepEqual(due.picks.map((p) => p.id).sort(), ["dev1", "quick"]);
  assert.equal(due.makespan, 20);
  // Without the dependency both fit by day 25
  const parallel = solveSchedule({ roles: [{ id: "design" }, { id: "dev" }], candidates: cands, budget: 100, deadline: 25, objective: "quality" });
  assert.deepEqual(parallel.picks.map((p) => p.id).sort(), ["dev1", "slowStar"]);
});

test("objectives: cheapest, earliest and balanced pick different teams", () => {
  const roles = [{ id: "a" }, { id: "b" }];
  const cands = [
    c("aTop", "a", 50, 95, { duration: 30 }),
    c("aCheap", "a", 10, 40, { duration: 25 }),
    c("aFast", "a", 35, 70, { duration: 5 }),
    c("b1", "b", 20, 70, { duration: 8 }),
  ];
  const by = (objective) => solveSchedule({ roles, candidates: cands, budget: 100, objective }).picks.find((p) => p.roleId === "a").id;
  assert.equal(by("quality"), "aTop");
  assert.equal(by("cost"), "aCheap");
  assert.equal(by("earliest"), "aFast");
  assert.equal(by("balanced"), "aFast"); // 0.5·quality + 0.25·money + 0.25·time favours the fast, decent bid here
});

test("unknown availability is never treated as unlimited", () => {
  const roles = [{ id: "a" }];
  const cands = [c("ghost", "a", 10, 99, { schedulable: false }), c("known", "a", 20, 50, { duration: 7 })];
  // With a deadline the unknown candidate can't be promised a date
  const r = formScheduledTeams({ roles, candidates: cands, budget: 100, deadline: 30 });
  assert.ok(r.options.every((o) => o.picks.every((p) => p.candidateId !== "ghost")));
  // Without a deadline it may appear in best/cheapest, with an unknown finish, never in earliest/robust
  const open = formScheduledTeams({ roles, candidates: cands, budget: 100 });
  const best = open.options.find((o) => o.kind === "best");
  assert.equal(best.picks[0].candidateId, "ghost");
  assert.equal(best.finish, null);
  const earliest = open.options.find((o) => o.kind === "earliest" || o.also.includes("earliest"));
  assert.equal(earliest.picks[0].candidateId, "known");
  const robust = open.options.find((o) => o.kind === "robust" || o.also.includes("robust"));
  assert.equal(robust.picks[0].candidateId, "known");
  // Only unknown candidates and a deadline: say so, and ask for their availability
  const none = formScheduledTeams({ roles, candidates: [cands[0]], budget: 100, deadline: 30 });
  assert.equal(none.options.length, 0);
  assert.equal(none.infeasible.reasons[0].kind, "availability_unknown");
  assert.equal(none.infeasible.remedies[0].kind, "confirm_availability");
});

test("robust keeps money aside and survives the slip; partial covers what it can", () => {
  const roles = [{ id: "a" }, { id: "b" }];
  const cands = [
    c("aEdge", "a", 50, 90, { duration: 19, risk: 0.35 }),
    c("aSafe", "a", 40, 70, { duration: 12, risk: 0.1 }),
    c("b1", "b", 45, 60, { duration: 10, risk: 0.1 }),
  ];
  const r = formScheduledTeams({ roles, candidates: cands, budget: 100, deadline: 20 });
  const robust = r.options.find((o) => o.kind === "robust" || o.also.includes("robust"));
  assert.ok(robust.stressedFinish === undefined || robust.stressedFinish <= 20);
  assert.deepEqual(robust.picks.map((p) => p.candidateId).sort(), ["aSafe", "b1"]);
  assert.ok(robust.total <= 90);
  assert.equal(r.options.find((o) => o.kind === "best").picks.find((p) => p.roleId === "a").candidateId, "aEdge");
});

test("infeasible: says which constraint binds and by how much", () => {
  const roles = [{ id: "a", title: "Design" }, { id: "b", title: "Dev", dependsOn: ["a"] }, { id: "c", title: "QA" }];
  const cands = [c("a1", "a", 40, 50, { duration: 10 }), c("b1", "b", 40, 50, { duration: 15 }), c("c1", "c", 10, 50, { duration: 3 })];
  // Too slow: design then dev takes 25 days
  const late = formScheduledTeams({ roles, candidates: cands, budget: 200, deadline: 20 });
  assert.equal(late.options.find((o) => o.kind !== "partial"), undefined);
  const ext = late.infeasible.remedies.find((x) => x.kind === "extend_deadline");
  assert.equal(ext.days, 5);
  assert.ok(late.infeasible.reasons.some((x) => x.kind === "too_late" && x.roleId === "b" && x.earliestFinish === 25));
  assert.ok(late.infeasible.remedies.some((x) => x.kind === "drop_role" && x.roleId === "a")); // dev no longer waits
  assert.ok(late.options.some((o) => o.kind === "partial"));
  // Too expensive
  const poor = formScheduledTeams({ roles, candidates: cands, budget: 80, deadline: 30 });
  assert.equal(poor.infeasible.remedies.find((x) => x.kind === "raise_budget").amount, 10);
  // Both at once: neither relaxation alone is enough
  const both = formScheduledTeams({ roles, candidates: cands, budget: 80, deadline: 20 });
  const combo = both.infeasible.remedies.find((x) => x.kind === "raise_budget_and_extend");
  assert.deepEqual([combo.amount, combo.days], [10, 5]);
  // A missing role
  const gap = formScheduledTeams({ roles, candidates: cands.filter((x) => x.roleId !== "c"), budget: 200, deadline: 40 });
  assert.equal(gap.infeasible.remedies[0].kind, "more_proposals");
});

test("no deadline, no dependencies: same optimum as the budget-only solver on all 300 benchmark instances", () => {
  for (const inst of makeInstances({ count: 300 })) {
    const a = solveExact({ ...inst, objective: "quality" });
    const b = solveSchedule({ ...inst, objective: "quality" });
    assert.equal(b ? b.quality : null, a ? a.quality : null, inst.id);
    if (a) assert.equal(b.cost, a.cost, inst.id);
    const ac = solveExact({ ...inst, objective: "cost" });
    const bc = solveSchedule({ ...inst, objective: "cost" });
    assert.equal(bc ? bc.cost : null, ac ? ac.cost : null, inst.id);
  }
});

test("scheduling instances: exact never worse than greedy, both respect every constraint", () => {
  for (const inst of makeScheduleInstances({ count: 120 })) {
    const e = solveSchedule({ ...inst, objective: "quality" });
    const g = solveGreedySchedule(inst);
    if (g) {
      assert.ok(e, `greedy found a team the exact solver missed on ${inst.id}`);
      assert.ok(g.quality <= e.quality, inst.id);
    }
    for (const s of [e, g].filter(Boolean)) {
      assert.ok(s.cost <= inst.budget && s.makespan <= inst.deadline, inst.id);
      assert.equal(new Set(s.picks.map((p) => p.freelancerId)).size, s.picks.length, inst.id);
      const again = scheduleTeam(inst.roles, s.picks);
      assert.equal(again.makespan, s.makespan, inst.id);
      for (const r of inst.roles) for (const d of r.dependsOn) assert.ok(again.byRole[r.id].start >= again.byRole[d].finish, inst.id);
    }
  }
});
