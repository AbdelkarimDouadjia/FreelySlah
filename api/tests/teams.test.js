// Budget-constrained team formation: the solver and the project endpoints.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { setupDb, teardownDb, newUser } from "./helpers.js";
import { formTeams, solveExact, solveGreedy } from "../services/teamFormation.js";
import { qualityParts } from "../services/teamOptions.js";
import User from "../models/user.model.js";

before(setupDb);
after(teardownDb);

const roles = [
  { id: "dev", title: "Developer", plannedBudget: 50000 },
  { id: "design", title: "Designer", plannedBudget: 20000 },
];
const c = (id, roleId, freelancerId, price, quality) => ({ id, roleId, freelancerId, price, quality });

test("exact solver beats greedy where greedy's swap is short-sighted", () => {
  // Greedy takes the best of each role (90 + 80, 95k), then swaps by the smallest loss per dinar;
  // the optimum within 70k is dev2 + design1 (70 + 80 = 150).
  const candidates = [
    c("dev1", "dev", "a", 60000, 90),
    c("dev2", "dev", "b", 40000, 70),
    c("dev3", "dev", "e", 30000, 20),
    c("design1", "design", "c", 30000, 80),
    c("design2", "design", "d", 10000, 30),
  ];
  const exact = solveExact({ roles, candidates, budget: 70000 });
  assert.equal(exact.quality, 150);
  assert.deepEqual(exact.picks.map((p) => p.id).sort(), ["design1", "dev2"]);
  assert.ok(exact.proven);
  const greedy = solveGreedy({ roles, candidates, budget: 70000 });
  assert.ok(greedy.cost <= 70000);
  assert.ok(greedy.quality <= exact.quality);
});

test("one freelancer can't hold two roles", () => {
  const candidates = [c("x1", "dev", "same", 10000, 90), c("x2", "design", "same", 10000, 90), c("y", "design", "other", 15000, 10)];
  const exact = solveExact({ roles, candidates, budget: 100000 });
  assert.deepEqual(exact.picks.map((p) => p.id).sort(), ["x1", "y"]);
});

test("options: best, cheapest and with a reserve", () => {
  const candidates = [
    c("dev1", "dev", "a", 60000, 90),
    c("dev2", "dev", "b", 40000, 70),
    c("design1", "design", "c", 30000, 80),
    c("design2", "design", "d", 10000, 30),
  ];
  const out = formTeams({ roles, candidates, budget: 95000 });
  assert.equal(out.infeasible, null);
  const kinds = Object.fromEntries(out.options.map((o) => [o.kind, o]));
  assert.equal(kinds.best.quality, 170);
  assert.equal(kinds.best.total, 90000);
  assert.equal(kinds.best.leftover, 5000);
  // Both picks cost more than their role's plan: the option says which budgets move
  assert.deepEqual(kinds.best.rebalance, [
    { roleId: "dev", title: "Developer", from: 50000, to: 60000 },
    { roleId: "design", title: "Designer", from: 20000, to: 30000 },
  ]);
  assert.equal(kinds.cheapest.total, 50000);
  // Keeping 10 % aside (85 500 DZD) leads to a different team; identical options are not repeated
  assert.deepEqual(kinds.reserve.picks.map((p) => p.candidateId).sort(), ["design1", "dev2"]);
  assert.equal(out.options.length, 3);
});

test("infeasible: shortfall, which role to drop, and a partial team", () => {
  const candidates = [c("dev1", "dev", "a", 60000, 90), c("design1", "design", "c", 30000, 80)];
  const out = formTeams({ roles, candidates, budget: 70000 });
  assert.equal(out.options.filter((o) => o.kind !== "partial").length, 0);
  assert.equal(out.infeasible.cheapestComplete, 90000);
  assert.equal(out.infeasible.shortfall, 20000);
  const kinds = out.infeasible.remedies.map((r) => r.kind);
  assert.ok(kinds.includes("raise_budget"));
  assert.ok(out.infeasible.remedies.some((r) => r.kind === "drop_role" && r.roleId === "design"));
  assert.ok(out.infeasible.remedies.some((r) => r.kind === "more_proposals" && r.roleId === "dev"));
  const partial = out.options.find((o) => o.kind === "partial");
  assert.equal(partial.picks.length, 1);
  assert.equal(partial.picks[0].candidateId, "dev1");

  const none = formTeams({ roles, candidates: [candidates[0]], budget: 200000 });
  assert.deepEqual(none.infeasible.missing, [{ roleId: "design", title: "Designer" }]);
  assert.deepEqual(none.infeasible.remedies, [{ kind: "more_proposals", roleId: "design", title: "Designer" }]);
});

test("quality: Bayesian rating keeps one 5★ review below a long good record", () => {
  const one = qualityParts({ fit: 0.5, ratingSum: 5, ratingCount: 1 });
  const many = qualityParts({ fit: 0.5, ratingSum: 4.8 * 20, ratingCount: 20, completed: 20 });
  assert.ok(many.quality > one.quality);
  assert.equal(many.parts.experience, 1);
  assert.equal(qualityParts({ fit: 0.5, recommended: true }).quality - qualityParts({ fit: 0.5 }).quality, 10);
});

test("team options on a real project, then applying one and hiring within the new split", async () => {
  const client = await newUser();
  const [devA, devB, designer] = await Promise.all([newUser({ seller: true }), newUser({ seller: true }), newUser({ seller: true })]);
  await User.updateOne({ _id: devA.user._id }, { userProfile: [{ userSkills: [{ skill: "React" }, { skill: "Node.js" }] }], ratingSum: 48, ratingCount: 10 });
  await User.updateOne({ _id: devB.user._id }, { userProfile: [{ userSkills: [{ skill: "WordPress" }] }] });
  await User.updateOne({ _id: designer.user._id }, { userProfile: [{ userSkills: [{ skill: "Figma" }] }] });
  const created = await client.agent.post("/api/projects").send({
    title: "Online store for a bakery",
    description: "Build an online store with a catalogue and cash on delivery.",
    category: "Programming & Tech",
    budgetType: "fixed",
    fixedPrice: 80000,
    isTeam: true,
    roles: [
      { title: "React developer", skills: ["React", "Node.js"], budget: 50000 },
      { title: "Designer", skills: ["Figma"], budget: 30000 },
    ],
  });
  assert.equal(created.status, 201, JSON.stringify(created.body));
  const project = created.body;
  const [devRole, designRole] = project.roles;
  const propose = async (who, roleId, price) => {
    const r = await who.agent.post("/api/proposals").send({ projectId: project._id, roleId, coverLetter: "I can do this part of the work well.", hourlyPrice: price });
    assert.equal(r.status, 201, JSON.stringify(r.body));
    return r.body;
  };
  const pA = await propose(devA, devRole._id, 58000); // above the role's plan, strong fit
  await propose(devB, devRole._id, 40000);
  const pD = await propose(designer, designRole._id, 20000);

  assert.equal((await devA.agent.get(`/api/projects/${project._id}/team-options`)).status, 403);
  const res = await client.agent.get(`/api/projects/${project._id}/team-options`);
  assert.equal(res.status, 200, JSON.stringify(res.body));
  assert.equal(res.body.budget, 80000);
  const best = res.body.options.find((o) => o.kind === "best");
  assert.deepEqual(best.picks.map((p) => p.candidateId).sort(), [pA._id, pD._id].sort());
  assert.equal(best.total, 78000);
  assert.deepEqual(best.rebalance.map((r) => [r.roleId, r.to]), [[devRole._id, 58000]]);
  const candA = res.body.candidates.find((x) => x.id === pA._id);
  assert.ok(candA.parts.fit > 0.5 && candA.matchedSkills.length === 2);
  assert.ok(candA.freelancer.username !== undefined);

  // Hiring devA as planned fails (58k > 50k role budget); applying the option re-splits the budget
  const tooHigh = await client.agent.post(`/api/proposals/${pA._id}/accept`).send({ provider: "mock" });
  assert.equal(tooHigh.status, 400);
  assert.equal((await devA.agent.post(`/api/projects/${project._id}/team-options/apply`).send({ picks: [{ proposalId: pA._id }] })).status, 403);
  const applied = await client.agent.post(`/api/projects/${project._id}/team-options/apply`).send({ picks: best.picks.map((p) => ({ proposalId: p.candidateId })) });
  assert.equal(applied.status, 200, JSON.stringify(applied.body));
  const budgets = Object.fromEntries(applied.body.project.roles.map((r) => [r._id, r.budget]));
  assert.equal(budgets[devRole._id], 58000);
  assert.equal(budgets[designRole._id], 20000);
  const hired = await client.agent.post(`/api/proposals/${pA._id}/accept`).send({ provider: "mock" });
  assert.equal(hired.status, 201, JSON.stringify(hired.body));

  // The developer seat now waits for payment: only the designer role is open
  const after1 = (await client.agent.get(`/api/projects/${project._id}/team-options`)).body;
  assert.deepEqual(after1.roles.map((r) => r.id), [designRole._id]);
  assert.equal(after1.budget, 22000); // 80k − 58k pending for the developer

  // A pick that costs more than what is free is refused
  const devB2 = await newUser({ seller: true });
  const pricey = await propose(devB2, designRole._id, 25000);
  const refused = await client.agent.post(`/api/projects/${project._id}/team-options/apply`).send({ picks: [{ proposalId: pricey._id }] });
  assert.equal(refused.status, 400);
  assert.match(refused.body.message, /only 22000 DZD is free/);
});
