// Ranking policies and the "emerging talent" option: the standard ranking is unchanged; the client can
// rank without the experience term, and is offered the best team that gives a newcomer a place.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { setupDb, teardownDb, newUser } from "./helpers.js";
import User from "../models/user.model.js";
import Order from "../models/order.model.js";
import { formScheduledTeams } from "../services/teamSchedule.js";
import { QUALITY_POLICIES, QUALITY_WEIGHTS, isNewcomer } from "../services/teamOptions.js";
import { VARIANTS } from "../eval/team-sensitivity.js";

before(setupDb);
after(teardownDb);

const cand = (id, roleId, price, quality, extra = {}) => ({ id, roleId, freelancerId: `f-${id}`, price, quality, release: 0, duration: 5, absences: [], risk: 0.1, schedulable: true, ...extra });
const roles = [{ id: "design", title: "Design" }, { id: "dev", title: "Dev", dependsOn: ["design"] }];

test("policies: standard is the production weights; no_experience is exactly the variant the study measured", () => {
  assert.deepEqual(QUALITY_POLICIES.standard, QUALITY_WEIGHTS);
  const studied = VARIANTS.find((v) => v.name === "no experience").weights;
  for (const k of Object.keys(studied)) assert.ok(Math.abs(QUALITY_POLICIES.no_experience[k] - studied[k]) < 1e-12, k);
  assert.equal(QUALITY_POLICIES.no_experience.experience, 0);
  assert.equal(isNewcomer({ completed: 0, ratingCount: 0 }), true);
  assert.equal(isNewcomer({ completed: 1, ratingCount: 0 }), false);
  assert.equal(isNewcomer({ completed: 0, ratingCount: 2 }), false);
});

test("emerging talent: the best team with a newcomer, within budget, deadline and dependencies", () => {
  const candidates = [
    cand("d1", "design", 20000, 90),
    cand("d2", "design", 18000, 70, { newcomer: true }),
    cand("v1", "dev", 50000, 92),
    cand("v2", "dev", 45000, 75, { newcomer: true, duration: 30 }), // too slow for the deadline
    cand("v3", "dev", 60000, 80, { newcomer: true }), // too expensive with anyone
  ];
  const r = formScheduledTeams({ roles, candidates, budget: 75000, deadline: 20 });
  const best = r.options.find((o) => o.kind === "best");
  assert.deepEqual(best.picks.map((p) => p.candidateId).sort(), ["d1", "v1"]);
  const emerging = r.options.find((o) => o.kind === "emerging" || o.also.includes("emerging"));
  assert.ok(emerging, "an emerging-talent option is offered");
  assert.deepEqual(emerging.picks.map((p) => p.candidateId).sort(), ["d2", "v1"]);
  assert.ok(emerging.total <= 75000 && emerging.finish <= 20);
  assert.ok(emerging.quality < best.quality); // its cost in quality is visible, not hidden

  // When no newcomer fits every constraint, no such option is invented
  const none = formScheduledTeams({ roles, candidates: candidates.filter((c) => c.id !== "d2"), budget: 75000, deadline: 20 });
  assert.ok(!none.options.some((o) => o.kind === "emerging" || o.also.includes("emerging")));
  // When the best team already has a newcomer, it is the emerging option too
  const already = formScheduledTeams({ roles, candidates: [cand("d2", "design", 18000, 95, { newcomer: true }), cand("v1", "dev", 50000, 92)], budget: 75000, deadline: 20 });
  assert.ok(already.options.find((o) => o.kind === "best").also.includes("emerging"));
});

test("team options on a project: choose the ranking policy; the standard one is unchanged", async () => {
  const client = await newUser();
  const [veteran, fresh, tester] = await Promise.all([newUser({ seller: true }), newUser({ seller: true }), newUser({ seller: true })]);
  await User.updateOne({ _id: veteran.user._id }, { userProfile: [{ userSkills: [{ skill: "React" }] }] });
  await User.updateOne({ _id: fresh.user._id }, { userProfile: [{ userSkills: [{ skill: "React" }] }] });
  for (let i = 0; i < 5; i += 1) {
    for (const who of [veteran, tester]) await Order.create({ type: "gig", buyerId: String(client.user._id), sellerId: String(who.user._id), title: `Job ${i}`, price: 1000, status: "completed", paymentMethod: "mock" });
  }
  const created = await client.agent.post("/api/projects").send({
    title: "Dashboard for a delivery company",
    description: "A React dashboard showing deliveries on a map.",
    category: "Programming & Tech",
    budgetType: "fixed",
    fixedPrice: 60000,
    isTeam: true,
    roles: [{ title: "React developer", skills: ["React"], budget: 50000 }, { title: "Tester", budget: 10000 }],
  });
  assert.equal(created.status, 201, JSON.stringify(created.body));
  const project = created.body;
  const roleId = project.roles[0]._id;
  for (const who of [veteran, fresh]) {
    const r = await who.agent.post("/api/proposals").send({ projectId: project._id, roleId, coverLetter: "I build React dashboards with maps.", hourlyPrice: 40000 });
    assert.equal(r.status, 201, JSON.stringify(r.body));
  }
  const t = await tester.agent.post("/api/proposals").send({ projectId: project._id, roleId: project.roles[1]._id, coverLetter: "I test web dashboards on every browser.", hourlyPrice: 8000 });
  assert.equal(t.status, 201, JSON.stringify(t.body));
  const get = (q = "") => client.agent.get(`/api/projects/${project._id}/team-options${q}`);
  const std = (await get()).body;
  assert.equal(std.policy, "standard");
  assert.deepEqual(std.policies, ["standard", "no_experience"]);
  const of = (body, who) => body.candidates.find((c) => c.freelancerId === String(who.user._id));
  assert.equal(of(std, fresh).newcomer, true);
  assert.equal(of(std, veteran).newcomer, false);
  assert.ok(of(std, veteran).quality > of(std, fresh).quality); // experience counts in the standard ranking
  const ne = (await get("?policy=no_experience")).body;
  assert.equal(ne.policy, "no_experience");
  assert.equal(of(ne, veteran).quality, of(ne, fresh).quality); // same fit, no reviews: equal without it
  assert.equal((await get("?policy=whatever")).status, 400);
  // The standard option still picks the veteran; the emerging option the newcomer
  const opt = (body, kind) => body.options.find((o) => o.kind === kind || o.also.includes(kind));
  const dev = (o) => o.picks.find((p) => p.roleId === roleId).freelancerId;
  assert.equal(dev(opt(std, "best")), String(veteran.user._id));
  assert.equal(dev(opt(std, "emerging")), String(fresh.user._id));
});
