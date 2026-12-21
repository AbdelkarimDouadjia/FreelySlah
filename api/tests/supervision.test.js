// The intermediary (supervisor) marketplace: an optional, independent, experienced professional
// hired by the client. Profiles and directory, conflict-of-interest rules, advisory reviews of
// deliveries and disputes, status reports, reputation, and no power over money.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { setupDb, teardownDb, newUser, SUPERVISOR_PROFILE } from "./helpers.js";
import Order from "../models/order.model.js";

before(setupDb);
after(teardownDb);

const pay = (agent, paymentId) => agent.post(`/api/payments/${paymentId}/mock`).send({ outcome: "success" });

const project = async (client, overrides = {}) => {
  const r = await client.agent.post("/api/projects").send({
    title: "Online store for a pastry shop",
    description: "Catalogue, cash on delivery and a small back office for orders.",
    category: "Programming & Tech",
    budgetType: "fixed",
    fixedPrice: 100000,
    isTeam: true,
    supervisor: { enabled: true, feePercent: 10 },
    roles: [
      { title: "Developer", budget: 60000 },
      { title: "Designer", budget: 30000 },
    ],
    ...overrides,
  });
  assert.equal(r.status, 201, JSON.stringify(r.body));
  return r.body;
};
const propose = (who, p, body) => who.agent.post("/api/proposals").send({ projectId: p._id, coverLetter: "I have done this many times before.", ...body });
const hire = async (client, proposalId) => {
  const h = await client.agent.post(`/api/proposals/${proposalId}/accept`).send({ provider: "mock" });
  assert.equal(h.status, 201, JSON.stringify(h.body));
  await pay(client.agent, h.body.paymentId);
  return h.body.orderId;
};

test("supervisor profiles: experience required, listed in the directory, ranked by reputation", async () => {
  const seller = await newUser({ seller: true });
  const junior = await seller.agent.put("/api/supervisors/me").send({ ...SUPERVISOR_PROFILE, yearsExperience: 1 });
  assert.equal(junior.status, 400);
  assert.match(junior.body.message, /at least 2 years/);
  const client = await newUser();
  assert.equal((await client.agent.put("/api/supervisors/me").send(SUPERVISOR_PROFILE)).status, 400); // not a freelancer
  assert.equal((await seller.agent.put("/api/supervisors/me").send({ ...SUPERVISOR_PROFILE, minFeePercent: 20, maxFeePercent: 10 })).status, 400);
  assert.equal((await seller.agent.put("/api/supervisors/me").send(SUPERVISOR_PROFILE)).status, 200);

  const list = (await client.agent.get("/api/supervisors?category=Programming %26 Tech")).body;
  const me = list.find((s) => s._id === seller.user._id);
  assert.ok(me, "listed");
  assert.equal(me.stats.projectsSupervised, 0);
  assert.equal(me.stats.rating, null);
  assert.equal((await client.agent.get("/api/supervisors?category=Writing")).body.some((s) => s._id === seller.user._id), false);
  const one = await client.agent.get(`/api/supervisors/${seller.user._id}`);
  assert.equal(one.status, 200);
  assert.equal(one.body.supervisorProfile.yearsExperience, 6);
  // unpublishing removes them from the directory
  await seller.agent.put("/api/supervisors/me").send({ ...SUPERVISOR_PROFILE, enabled: false });
  assert.equal((await client.agent.get(`/api/supervisors/${seller.user._id}`)).status, 404);
});

test("conflicts of interest: one seat per person, a profile to apply, ties disclosed", async () => {
  const client = await newUser();
  const p = await project(client);
  const plain = await newUser({ seller: true });
  const noProfile = await propose(plain, p, { kind: "supervisor" });
  assert.equal(noProfile.status, 400);
  assert.equal(noProfile.body.details.code, "SUPERVISOR_PROFILE_REQUIRED");

  // someone who applied to work can't also supervise, and the other way round
  const both = await newUser({ supervisor: true });
  const work = await propose(both, p, { roleId: p.roles[0]._id, hourlyPrice: 60000 });
  assert.equal(work.status, 201);
  const twice = await propose(both, p, { kind: "supervisor" });
  assert.equal(twice.status, 409);
  assert.equal(twice.body.details.code, "CONFLICT_OF_INTEREST");
  // once hired as the developer, the client can't invite them to supervise either
  await hire(client, work.body._id);
  const inv = await client.agent.post(`/api/supervisors/${both.user._id}/invite`).send({ projectId: p._id });
  assert.equal(inv.status, 409);

  const sup = await newUser({ supervisor: true });
  const ps = await propose(sup, p, { kind: "supervisor", conflictDeclaration: "None" });
  assert.equal(ps.status, 201, JSON.stringify(ps.body));
  assert.equal((await propose(sup, p, { roleId: p.roles[1]._id, hourlyPrice: 30000 })).status, 409);
  // the client can invite a supervisor from the directory
  assert.equal((await client.agent.post(`/api/supervisors/${sup.user._id}/invite`).send({ projectId: p._id })).status, 200);

  // the supervisor and a freelancer worked together before: disclosed to the client, and the
  // supervisor must declare it before recommending
  await hire(client, ps.body._id);
  const friend = await newUser({ seller: true });
  const earlier = await project(friend, { title: "An earlier project between them" });
  const pe = await propose(sup, earlier, { roleId: earlier.roles[0]._id, hourlyPrice: 20000 });
  await hire(friend, pe.body._id);
  const pf = await propose(friend, p, { roleId: p.roles[1]._id, hourlyPrice: 30000 });
  assert.equal(pf.status, 201);
  const seen = (await client.agent.get(`/api/proposals?projectId=${p._id}`)).body.find((x) => x._id === pf.body._id);
  assert.ok(seen.relationships.some((r) => /with the supervisor: 1 earlier paid order/.test(r)), JSON.stringify(seen.relationships));
  const rec = await sup.agent.post(`/api/proposals/${pf.body._id}/recommend`).send({ note: "Great designer" });
  assert.equal(rec.status, 409);
  assert.equal(rec.body.details.code, "CONFLICT_DECLARATION_REQUIRED");
  const declared = await sup.agent
    .post(`/api/proposals/${pf.body._id}/recommend`)
    .send({ note: "Great designer", declaration: "I worked for this designer's shop last year." });
  assert.equal(declared.status, 200, JSON.stringify(declared.body));
  assert.equal(declared.body.recommendation.declaration, "I worked for this designer's shop last year.");
  assert.equal(declared.body.recommendation.relationships.length, 2);
});

test("the supervisor advises on deliveries and disputes but can't move money", async () => {
  const client = await newUser();
  const p = await project(client);
  const sup = await newUser({ supervisor: true });
  const dev = await newUser({ seller: true });
  const supOrder = await hire(client, (await propose(sup, p, { kind: "supervisor" })).body._id);
  const devOrder = await hire(client, (await propose(dev, p, { roleId: p.roles[0]._id, hourlyPrice: 60000 })).body._id);

  // the supervisor can read the work order, without payment details
  const seen = await sup.agent.get(`/api/orders/${devOrder}`);
  assert.equal(seen.status, 200);
  assert.equal(seen.body.myRole, "supervisor");
  assert.equal(seen.body.payment, null);
  assert.equal(seen.body.sellerEarning, undefined);
  assert.equal(seen.body.platformFee, undefined);
  // advice needs a delivery first
  assert.equal((await sup.agent.post(`/api/orders/${devOrder}/advice`).send({ recommendation: "accept", note: "Looks good" })).status, 400);
  await dev.agent.post(`/api/orders/${devOrder}/deliver`).send({ message: "Version 1" });
  assert.equal((await sup.agent.post(`/api/orders/${devOrder}/advice`).send({ recommendation: "refund", note: "x".repeat(5) })).status, 400);
  const adv = await sup.agent.post(`/api/orders/${devOrder}/advice`).send({ recommendation: "changes", note: "The checkout misses the delivery fee" });
  assert.equal(adv.status, 200, JSON.stringify(adv.body));
  assert.equal(adv.body.supervisorAdvice[0].recommendation, "changes");
  // others can't advise
  assert.equal((await dev.agent.post(`/api/orders/${devOrder}/advice`).send({ recommendation: "accept", note: "Mine is fine" })).status, 403);

  // no money powers: accept, refund, request changes, fund or hire
  assert.equal((await sup.agent.post(`/api/orders/${devOrder}/complete`).send({})).status, 403);
  assert.equal((await sup.agent.post(`/api/orders/${devOrder}/cancel`).send({ reason: "x" })).status, 403);
  assert.equal((await sup.agent.post(`/api/orders/${devOrder}/revision`).send({ message: "Please fix" })).status, 403);
  const other = await propose(await newUser({ seller: true }), p, { roleId: p.roles[1]._id, hourlyPrice: 30000 });
  assert.equal((await sup.agent.post(`/api/proposals/${other.body._id}/accept`).send({ provider: "mock" })).status, 403);
  assert.equal((await Order.findById(devOrder)).paymentStatus, "held");

  // on a dispute, the advice goes to the admin too
  await dev.agent.post(`/api/orders/${devOrder}/deliver`).send({ message: "Version 2" }).catch(() => {});
  await client.agent.post(`/api/orders/${devOrder}/dispute`).send({ reason: "The delivery fee is still missing at checkout." });
  const d = await sup.agent.post(`/api/orders/${devOrder}/advice`).send({ recommendation: "release", note: "The fee is there, it shows after the wilaya is chosen" });
  assert.equal(d.status, 200, JSON.stringify(d.body));
  // the supervisor can't read or advise on their own supervision order's money
  assert.equal((await sup.agent.post(`/api/orders/${supOrder}/advice`).send({ recommendation: "accept", note: "Pay me now" })).status, 403);
});

test("status reports, client reviews and the reputation they build", async () => {
  const client = await newUser();
  const p = await project(client);
  const sup = await newUser({ supervisor: true });
  const supOrder = await hire(client, (await propose(sup, p, { kind: "supervisor" })).body._id);
  const ws = `/api/workspace/${p._id}`;
  const body = { health: "at_risk", progressPercent: 40, summary: "Design is done, development started late by a week.", blockers: "Waiting for the logo" };
  assert.equal((await client.agent.post(`${ws}/reports`).send(body)).status, 403);
  const r = await sup.agent.post(`${ws}/reports`).send(body);
  assert.equal(r.status, 201, JSON.stringify(r.body));
  assert.equal((await sup.agent.post(`${ws}/reports/${r.body._id}/ack`).send({})).status, 403);
  const ack = await client.agent.post(`${ws}/reports/${r.body._id}/ack`).send({ note: "Thanks, I'll send the logo today" });
  assert.ok(ack.body.acknowledgedAt);
  assert.equal((await client.agent.get(ws)).body.reports.length, 1);

  // the supervision is completed and the client reviews it once
  await sup.agent.post(`/api/orders/${supOrder}/deliver`).send({ message: "Project delivered and handed over" });
  await client.agent.post(`/api/orders/${supOrder}/complete`).send({});
  const early = await (await newUser()).agent.post("/api/reviews").send({ gigId: supOrder, itemType: "hire", star: 5, desc: "Not my order" });
  assert.equal(early.status, 403);
  const rev = await client.agent.post("/api/reviews").send({ gigId: supOrder, itemType: "hire", star: 4, desc: "Kept everyone on schedule" });
  assert.equal(rev.status, 201, JSON.stringify(rev.body));
  assert.equal(rev.body.role, "supervisor");
  assert.equal((await client.agent.post("/api/reviews").send({ gigId: supOrder, itemType: "hire", star: 5, desc: "Again" })).status, 403);

  const profile = (await client.agent.get(`/api/supervisors/${sup.user._id}`)).body;
  assert.equal(profile.stats.projectsSupervised, 1);
  assert.equal(profile.stats.completed, 1);
  assert.equal(profile.stats.completionRate, 100);
  assert.equal(profile.stats.rating, 4);
  assert.equal(profile.stats.reports, 1);
  assert.equal(profile.reviews.length, 1);
  assert.ok(profile.stats.score > 0);
});
