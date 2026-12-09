// Availability, schedules and capacity reservations, through the API.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { setupDb, teardownDb, newUser } from "./helpers.js";
import User from "../models/user.model.js";
import Order from "../models/order.model.js";
import Contract from "../models/contract.model.js";
import { capacityFor } from "../services/availability.js";

before(setupDb);
after(teardownDb);

const DAY = 86400000;
const iso = (days) => new Date(Date.now() + days * DAY).toISOString().slice(0, 10);
const pay = (agent, paymentId) => agent.post(`/api/payments/${paymentId}/mock`).send({ outcome: "success" });

const soloProject = async (client, extra = {}) => {
  const r = await client.agent.post("/api/projects").send({
    title: "Landing page for a pharmacy",
    description: "A one-page site with opening hours and a contact form.",
    category: "Programming & Tech",
    budgetType: "fixed",
    fixedPrice: 30000,
    ...extra,
  });
  assert.equal(r.status, 201, JSON.stringify(r.body));
  return r.body;
};
const propose = async (who, projectId, body = {}) => {
  const r = await who.agent.post("/api/proposals").send({ projectId, coverLetter: "I build sites like this every week.", hourlyPrice: 20000, ...body });
  assert.equal(r.status, 201, JSON.stringify(r.body));
  return r.body;
};
const declare = async (who, workPlan) => {
  const r = await who.agent.put(`/api/users/${who.user._id}`).send({ workPlan });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  return r.body;
};

test("a freelancer declares availability; empty means unknown, nonsense is refused", async () => {
  const f = await newUser({ seller: true });
  await declare(f, { weeklyHours: 25, earliestStart: iso(3), maxConcurrentJobs: 2, absences: [{ from: iso(10), to: iso(14) }] });
  const me = await User.findById(f.user._id).lean();
  assert.equal(me.workPlan.weeklyHours, 25);
  assert.equal(me.workPlan.maxConcurrentJobs, 2);
  assert.equal(me.workPlan.absences.length, 1);
  // Clearing a field makes it unknown again, not zero and not unlimited
  await declare(f, { weeklyHours: "", maxConcurrentJobs: null });
  const cap = (await capacityFor(f.user._id)).get(String(f.user._id));
  assert.equal(cap.declared.weeklyHours, null);
  assert.equal(cap.free, null);
  assert.equal(cap.status, "unknown");
  for (const bad of [{ weeklyHours: 200 }, { absences: [{ from: iso(5), to: iso(2) }] }, { maxConcurrentJobs: 0 }, { unlimited: true }]) {
    assert.equal((await f.agent.put(`/api/users/${f.user._id}`).send({ workPlan: bad })).status, 400, JSON.stringify(bad));
  }
  // Shown on the public profile so clients see it
  const pub = await f.agent.get(`/api/users/${f.user._id}`);
  assert.ok("workPlan" in pub.body);
});

test("projects: dates and role dependencies are checked; positions become role ids", async () => {
  const client = await newUser();
  const base = {
    title: "Mobile app for a delivery service",
    description: "Design the screens, then build the app and its API.",
    category: "Programming & Tech",
    budgetType: "fixed",
    fixedPrice: 150000,
    isTeam: true,
  };
  const ok = await client.agent.post("/api/projects").send({
    ...base,
    startDate: iso(1),
    deadline: iso(60),
    roles: [
      { title: "Designer", budget: 40000 },
      { title: "Developer", budget: 80000, dependsOn: ["0"] },
      { title: "Tester", budget: 20000, dependsOn: ["1", "0", "9", "2"] }, // unknown and self dropped
    ],
  });
  assert.equal(ok.status, 201, JSON.stringify(ok.body));
  const [design, dev, qa] = ok.body.roles;
  assert.deepEqual(dev.dependsOn, [design._id]);
  assert.deepEqual(qa.dependsOn.sort(), [design._id, dev._id].sort());

  const cycle = await client.agent.put(`/api/projects/${ok.body._id}`).send({
    roles: [{ ...design, dependsOn: [qa._id] }, dev, qa],
  });
  assert.equal(cycle.status, 400);
  assert.equal(cycle.body.details.code, "DEPENDENCY_CYCLE");

  const past = await client.agent.post("/api/projects").send({ ...base, deadline: iso(-2), roles: [{ title: "A", budget: 1000 }, { title: "B", budget: 1000 }] });
  assert.equal(past.body.details.code, "DEADLINE_PAST");
  const backwards = await client.agent.post("/api/projects").send({ ...base, startDate: iso(20), deadline: iso(10), roles: [{ title: "A", budget: 1000 }, { title: "B", budget: 1000 }] });
  assert.equal(backwards.body.details.code, "DEADLINE_BEFORE_START");
  const garbage = await client.agent.post("/api/projects").send({ ...base, deadline: "soon", roles: [{ title: "A", budget: 1000 }, { title: "B", budget: 1000 }] });
  assert.equal(garbage.status, 400);
});

test("team options respect the deadline, dependencies and declared capacity", async () => {
  const client = await newUser();
  const created = await client.agent.post("/api/projects").send({
    title: "Shop website with product photos",
    description: "Photograph the products, then build the shop with them.",
    category: "Programming & Tech",
    budgetType: "fixed",
    fixedPrice: 100000,
    isTeam: true,
    deadline: iso(29),
    roles: [
      { title: "Photographer", budget: 30000 },
      { title: "Developer", budget: 60000, dependsOn: ["0"] },
    ],
  });
  assert.equal(created.status, 201, JSON.stringify(created.body));
  const project = created.body;
  const [photo, dev] = project.roles;
  const [slowStar, quickPhoto, devA, busy, ghost] = await Promise.all([1, 2, 3, 4, 5].map(() => newUser({ seller: true })));
  await User.updateOne({ _id: slowStar.user._id }, { ratingSum: 50, ratingCount: 10 });
  await declare(slowStar, { weeklyHours: 30 });
  await declare(quickPhoto, { weeklyHours: 30 });
  await declare(devA, { weeklyHours: 40, absences: [{ from: iso(12), to: iso(13) }] });
  await declare(busy, { weeklyHours: 10, maxConcurrentJobs: 1 });
  // `busy` already has a paid job: at their limit, so they can't be put in a team
  await Order.create({ type: "gig", buyerId: String(client.user._id), sellerId: String(busy.user._id), title: "Other job", price: 1000, status: "active", paymentMethod: "mock" });

  const pSlow = await propose(slowStar, project._id, { roleId: photo._id, hourlyPrice: 28000, plan: { durationDays: 20, weeklyHours: 20 } });
  const pQuick = await propose(quickPhoto, project._id, { roleId: photo._id, hourlyPrice: 25000, plan: { durationDays: 6, weeklyHours: 20 } });
  const pDev = await propose(devA, project._id, { roleId: dev._id, hourlyPrice: 55000, plan: { durationDays: 15, weeklyHours: 30 } });
  const pBusy = await propose(busy, project._id, { roleId: dev._id, hourlyPrice: 30000, plan: { durationDays: 5, weeklyHours: 10 } });
  const pGhost = await propose(ghost, project._id, { roleId: dev._id, hourlyPrice: 20000 }); // no schedule at all

  const res = await client.agent.get(`/api/projects/${project._id}/team-options`);
  assert.equal(res.status, 200, JSON.stringify(res.body));
  const body = res.body;
  // The star photographer (20 days) + developer (15 days + 2 days off) can't finish by day 29
  const best = body.options.find((o) => o.kind === "best");
  assert.deepEqual(best.picks.map((p) => p.candidateId).sort(), [pDev._id, pQuick._id].sort());
  const devPick = best.picks.find((p) => p.roleId === dev._id);
  assert.equal(devPick.start, 6); // waits for the photos
  assert.equal(devPick.finish, 23); // 15 working days + 2 days away
  assert.deepEqual(best.critical, [photo._id, dev._id]);
  assert.equal(best.slack, 7); // last day of work is day 22, the deadline is day 29 (inclusive)
  assert.equal(best.finishDate, iso(22));
  // Nobody with unknown or full availability is ever placed in a team
  const placed = new Set(body.options.flatMap((o) => o.picks.map((p) => p.candidateId)));
  assert.ok(!placed.has(pGhost._id) && !placed.has(pBusy._id) && !placed.has(pSlow._id));
  const cand = (id) => body.candidates.find((x) => x.id === id);
  assert.equal(cand(pBusy._id).timing.blocked, "max_jobs");
  assert.equal(cand(pGhost._id).schedulable, false);
  assert.deepEqual(cand(pGhost._id).timing.issues, ["no_schedule"]);
  assert.equal(cand(pGhost._id).capacity.status, "unknown");
  // The three sources stay apart: busy's other job has no plan, so it is an estimate
  assert.equal(cand(pBusy._id).capacity.estimated.jobs, 1);
  assert.equal(cand(pBusy._id).capacity.confirmed.jobs, 0);
  assert.equal(cand(pDev._id).timing.basis, "declared");
  for (const kind of ["best", "cheapest", "earliest", "balanced", "robust"]) {
    assert.ok(body.options.some((o) => o.kind === kind || o.also.includes(kind)), kind);
  }

  // Tighten the deadline below what is possible: say by how much, and what else would work
  const tight = await client.agent.put(`/api/projects/${project._id}`).send({ deadline: iso(14) });
  assert.equal(tight.status, 200, JSON.stringify(tight.body));
  const late = (await client.agent.get(`/api/projects/${project._id}/team-options`)).body;
  assert.equal(late.options.filter((o) => o.kind !== "partial").length, 0);
  const ext = late.infeasible.remedies.find((r) => r.kind === "extend_deadline");
  assert.equal(ext.days, 23 - 15);
  assert.equal(ext.finishDate, iso(22));
  assert.ok(late.infeasible.reasons.some((r) => r.kind === "too_late" && r.roleId === dev._id));
  // Dropping the photos doesn't save it (the developer alone needs until day 17): not offered.
  // Dropping the developer does (photos done by day 6).
  const drops = late.infeasible.remedies.filter((r) => r.kind === "drop_role").map((r) => r.roleId);
  assert.deepEqual(drops, [dev._id]);
  const partial = late.options.find((o) => o.kind === "partial");
  assert.deepEqual(partial.picks.map((p) => p.candidateId), [pQuick._id]);
});

test("capacity: a pending hire holds the time, an expired one doesn't, a paid one confirms it", async () => {
  const f = await newUser({ seller: true });
  await declare(f, { weeklyHours: 20 });
  const [c1, c2, c3] = await Promise.all([newUser(), newUser(), newUser()]);
  const [p1, p2, p3] = await Promise.all([soloProject(c1), soloProject(c2), soloProject(c3)]);
  const plan = { durationDays: 30, weeklyHours: 15 };
  const prop1 = await propose(f, p1._id, { plan });
  const prop2 = await propose(f, p2._id, { plan });
  const prop3 = await propose(f, p3._id, { plan });

  const h1 = await c1.agent.post(`/api/proposals/${prop1._id}/accept`).send({ provider: "mock" });
  assert.equal(h1.status, 201, JSON.stringify(h1.body));
  let cap = (await capacityFor(f.user._id)).get(String(f.user._id));
  assert.deepEqual([cap.tentative.weeklyHours, cap.confirmed.weeklyHours, cap.free], [15, 0, 5]);
  const order1 = await Order.findById(h1.body.orderId).lean();
  assert.equal(order1.plan.weeklyHours, 15);
  assert.equal(Math.round((order1.plan.end - order1.plan.start) / DAY), 30);

  // A second client can't take the same hours while the first payment is pending
  const h2 = await c2.agent.post(`/api/proposals/${prop2._id}/accept`).send({ provider: "mock" });
  assert.equal(h2.status, 409);
  assert.equal(h2.body.details.code, "CAPACITY_FULL");
  assert.deepEqual(h2.body.details.capacity, { free: 5, need: 15, estimated: false });

  // The first reservation expires (and the clean-up job hasn't run yet: a crash, say): it no longer holds
  await Order.updateOne({ _id: h1.body.orderId }, { reservedUntil: new Date(Date.now() - 1000) });
  const h2b = await c2.agent.post(`/api/proposals/${prop2._id}/accept`).send({ provider: "mock" });
  assert.equal(h2b.status, 201, JSON.stringify(h2b.body));
  assert.equal((await pay(c2.agent, h2b.body.paymentId)).body.status, "paid");
  cap = (await capacityFor(f.user._id)).get(String(f.user._id));
  assert.deepEqual([cap.confirmed.weeklyHours, cap.tentative.weeklyHours, cap.free], [15, 0, 5]);

  // The first client pays late, after someone else took the time: the hire is refused and refunded
  const late = await pay(c1.agent, h1.body.paymentId);
  assert.equal(late.status, 200);
  const o1 = await Order.findById(h1.body.orderId).lean();
  assert.equal(o1.status, "cancelled");
  assert.equal(o1.paymentStatus, "refund_pending");
  assert.match(o1.refund.reason, /time was taken/);

  // Still full for a third client
  const h3 = await c3.agent.post(`/api/proposals/${prop3._id}/accept`).send({ provider: "mock" });
  assert.equal(h3.body.details.code, "CAPACITY_FULL");
});

test("capacity: two clients hiring the same freelancer at the same moment get one yes and one no", async () => {
  const f = await newUser({ seller: true });
  await declare(f, { weeklyHours: 20, maxConcurrentJobs: 3 });
  const clients = await Promise.all([newUser(), newUser()]);
  const projects = await Promise.all(clients.map((c) => soloProject(c)));
  const props = [];
  for (const p of projects) props.push(await propose(f, p._id, { plan: { durationDays: 10, weeklyHours: 15 } }));
  const results = await Promise.all(clients.map((c, i) => c.agent.post(`/api/proposals/${props[i]._id}/accept`).send({ provider: "mock" })));
  assert.deepEqual(results.map((r) => r.status).sort(), [201, 409], JSON.stringify(results.map((r) => r.body)));
  assert.equal(await Order.countDocuments({ sellerId: String(f.user._id), status: "pending_payment" }), 1);
});

test("capacity: the most jobs at once is a hard limit; undeclared capacity is hired but unverified", async () => {
  const f = await newUser({ seller: true });
  await declare(f, { maxConcurrentJobs: 1 }); // no weekly hours said
  const [c1, c2] = await Promise.all([newUser(), newUser()]);
  const [p1, p2] = await Promise.all([soloProject(c1), soloProject(c2)]);
  const a = await propose(f, p1._id);
  const b = await propose(f, p2._id);
  assert.equal((await c1.agent.post(`/api/proposals/${a._id}/accept`).send({ provider: "mock" })).status, 201);
  const second = await c2.agent.post(`/api/proposals/${b._id}/accept`).send({ provider: "mock" });
  assert.equal(second.status, 409);
  assert.equal(second.body.details.code, "CAPACITY_MAX_JOBS");

  // Someone who declared nothing can still be hired (the client decides), any number of times
  const g = await newUser({ seller: true });
  const [d1, d2] = await Promise.all([newUser(), newUser()]);
  const [q1, q2] = await Promise.all([soloProject(d1), soloProject(d2)]);
  for (const [client, proj] of [[d1, q1], [d2, q2]]) {
    const prop = await propose(g, proj._id, { plan: { durationDays: 10, weeklyHours: 30 } });
    assert.equal((await client.agent.post(`/api/proposals/${prop._id}/accept`).send({ provider: "mock" })).status, 201);
  }
  const cap = (await capacityFor(g.user._id)).get(String(g.user._id));
  assert.equal(cap.status, "unknown");
  assert.equal(cap.free, null);
  assert.equal(cap.tentative.weeklyHours, 60); // recorded, though nothing to check it against
});

test("capacity: a milestone contract holds the time while its first payment is awaited, then for real", async () => {
  const f = await newUser({ seller: true });
  await declare(f, { weeklyHours: 20 });
  const [c1, c2] = await Promise.all([newUser(), newUser()]);
  const [p1, p2] = await Promise.all([soloProject(c1), soloProject(c2)]);
  const a = await propose(f, p1._id, { plan: { durationDays: 20, weeklyHours: 15 } });
  const b = await propose(f, p2._id, { plan: { durationDays: 20, weeklyHours: 15 } });
  const milestones = [{ title: "Design", amount: 10000 }, { title: "Build", amount: 10000 }];
  const h1 = await c1.agent.post(`/api/proposals/${a._id}/accept`).send({ provider: "mock", milestones });
  assert.equal(h1.status, 201, JSON.stringify(h1.body));
  const contract = await Contract.findOne({ proposalId: a._id }).lean();
  assert.equal(contract.plan.weeklyHours, 15);
  let cap = (await capacityFor(f.user._id)).get(String(f.user._id));
  assert.deepEqual([cap.tentative.jobs, cap.tentative.weeklyHours], [1, 15]); // the contract, counted once
  assert.equal((await c2.agent.post(`/api/proposals/${b._id}/accept`).send({ provider: "mock" })).body.details.code, "CAPACITY_FULL");
  // Its first payment window passes: the pending contract stops holding the time
  await Order.updateOne({ _id: h1.body.orderId }, { reservedUntil: new Date(Date.now() - 1000) });
  cap = (await capacityFor(f.user._id)).get(String(f.user._id));
  assert.equal(cap.tentative.jobs, 0);
  // Paid in time instead: confirmed for the contract's whole plan
  await Order.updateOne({ _id: h1.body.orderId }, { reservedUntil: new Date(Date.now() + 3600_000) });
  assert.equal((await pay(c1.agent, h1.body.paymentId)).body.status, "paid");
  cap = (await capacityFor(f.user._id)).get(String(f.user._id));
  assert.deepEqual([cap.confirmed.jobs, cap.confirmed.weeklyHours, cap.tentative.jobs], [1, 15, 0]);
});
