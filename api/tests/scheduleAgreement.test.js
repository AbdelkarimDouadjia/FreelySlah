// The schedule chosen in team options is the schedule a hire reserves: the freelancer agrees to it
// when it differs from what they offered, and it is checked again at hiring time.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { setupDb, teardownDb, newUser } from "./helpers.js";
import Order from "../models/order.model.js";
import Proposal from "../models/proposal.model.js";

before(setupDb);
after(teardownDb);

const DAY = 86400000;
const iso = (days) => new Date(Date.now() + days * DAY).toISOString().slice(0, 10);
const ymd = (d) => new Date(d).toISOString().slice(0, 10);
const pay = (agent, paymentId) => agent.post(`/api/payments/${paymentId}/mock`).send({ outcome: "success" });

const declare = async (who, workPlan) => {
  const r = await who.agent.put(`/api/users/${who.user._id}`).send({ workPlan });
  assert.equal(r.status, 200, JSON.stringify(r.body));
};
const propose = async (who, projectId, body) => {
  const r = await who.agent.post("/api/proposals").send({ projectId, coverLetter: "I have done this kind of work many times.", ...body });
  assert.equal(r.status, 201, JSON.stringify(r.body));
  return r.body;
};
const teamProject = async (client, roles, extra = {}) => {
  const r = await client.agent.post("/api/projects").send({
    title: "Catalogue site for a furniture maker",
    description: "Design the pages, then build the site from the designs.",
    category: "Programming & Tech",
    budgetType: "fixed",
    fixedPrice: 120000,
    isTeam: true,
    deadline: iso(40),
    roles,
    ...extra,
  });
  assert.equal(r.status, 201, JSON.stringify(r.body));
  return r.body;
};
const apply = async (client, projectId, ids) => {
  const r = await client.agent.post(`/api/projects/${projectId}/team-options/apply`).send({ picks: ids.map((proposalId) => ({ proposalId })) });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  return r.body;
};
const hire = (client, proposalId) => client.agent.post(`/api/proposals/${proposalId}/accept`).send({ provider: "mock" });

/** Designer (6 days) then developer (15 days, waits for the designs). */
const designThenBuild = async () => {
  const client = await newUser();
  const project = await teamProject(client, [
    { title: "Designer", budget: 30000 },
    { title: "Developer", budget: 70000, dependsOn: ["0"] },
  ]);
  const [designRole, devRole] = project.roles;
  const [designer, dev] = await Promise.all([newUser({ seller: true }), newUser({ seller: true })]);
  await declare(designer, { weeklyHours: 30 });
  await declare(dev, { weeklyHours: 40 });
  const pDesign = await propose(designer, project._id, { roleId: designRole._id, hourlyPrice: 25000, plan: { durationDays: 6, weeklyHours: 20 } });
  const pDev = await propose(dev, project._id, { roleId: devRole._id, hourlyPrice: 60000, plan: { durationDays: 15, weeklyHours: 30 } });
  return { client, project, designRole, devRole, designer, dev, pDesign, pDev };
};

test("the hire reserves exactly the schedule the client chose; a different one needs the freelancer's agreement", async () => {
  const { client, project, devRole, dev, pDesign, pDev } = await designThenBuild();
  const applied = await apply(client, project._id, [pDesign._id, pDev._id]);
  const byRole = Object.fromEntries(applied.schedules.map((s) => [s.title, s]));
  // The designer's slot is what they offered: agreed at once
  assert.equal(byRole.Designer.status, "agreed");
  assert.deepEqual(byRole.Designer.changes, []);
  assert.equal(byRole.Designer.start, iso(0));
  assert.equal(byRole.Designer.lastDay, iso(5));
  // The developer offered to start today; the team plan has them wait for the designs
  assert.equal(byRole.Developer.status, "proposed");
  assert.deepEqual(byRole.Developer.changes, ["later_start"]);
  assert.equal(byRole.Developer.start, iso(6));
  assert.equal(byRole.Developer.lastDay, iso(20));

  // Not hired until they agree
  const early = await hire(client, pDev._id);
  assert.equal(early.status, 409);
  assert.equal(early.body.details.code, "SCHEDULE_NOT_AGREED");
  // Only the freelancer answers, and only to the schedule they were shown
  const stored = await Proposal.findById(pDev._id).lean();
  assert.equal((await client.agent.post(`/api/proposals/${pDev._id}/schedule`).send({ rev: stored.schedule.rev, accept: true })).status, 403);
  const stale = await dev.agent.post(`/api/proposals/${pDev._id}/schedule`).send({ rev: stored.schedule.rev - 1, accept: true });
  assert.equal(stale.status, 409);
  assert.equal(stale.body.details.code, "SCHEDULE_CHANGED");
  const yes = await dev.agent.post(`/api/proposals/${pDev._id}/schedule`).send({ rev: stored.schedule.rev, accept: true });
  assert.equal(yes.status, 200, JSON.stringify(yes.body));
  assert.equal(yes.body.schedule.status, "agreed");

  // Both hires reserve exactly the chosen dates and hours
  const h1 = await hire(client, pDesign._id);
  assert.equal(h1.status, 201, JSON.stringify(h1.body));
  await pay(client.agent, h1.body.paymentId);
  const h2 = await hire(client, pDev._id);
  assert.equal(h2.status, 201, JSON.stringify(h2.body));
  const o1 = await Order.findById(h1.body.orderId).lean();
  const o2 = await Order.findById(h2.body.orderId).lean();
  assert.deepEqual([ymd(o1.plan.start), ymd(o1.plan.end), o1.plan.weeklyHours], [iso(0), iso(6), 20]);
  assert.deepEqual([ymd(o2.plan.start), ymd(o2.plan.end), o2.plan.weeklyHours], [iso(6), iso(21), 30]);
  assert.equal(String(o2.seat.roleId), devRole._id);
});

test("too little free time stretches the job; the freelancer sees fewer hours over more days and agrees to it", async () => {
  const client = await newUser();
  const project = await teamProject(client, [{ title: "Developer", budget: 70000 }, { title: "Writer", budget: 20000 }]);
  const dev = await newUser({ seller: true });
  await declare(dev, { weeklyHours: 15 }); // offers 30 h a week, only has 15
  const p = await propose(dev, project._id, { roleId: project.roles[0]._id, hourlyPrice: 60000, plan: { durationDays: 10, weeklyHours: 30 } });
  const { schedules } = await apply(client, project._id, [p._id]);
  assert.equal(schedules[0].status, "proposed");
  assert.deepEqual(schedules[0].changes, ["longer", "fewer_hours"]);
  assert.equal(schedules[0].weeklyHours, 15);
  assert.equal(schedules[0].lastDay, iso(19)); // 10 days at 30 h = 20 days at 15 h
  const rev = (await Proposal.findById(p._id).lean()).schedule.rev;
  assert.equal((await dev.agent.post(`/api/proposals/${p._id}/schedule`).send({ rev, accept: true })).status, 200);
  const h = await hire(client, p._id);
  assert.equal(h.status, 201, JSON.stringify(h.body));
  const o = await Order.findById(h.body.orderId).lean();
  assert.deepEqual([ymd(o.plan.start), ymd(o.plan.end), o.plan.weeklyHours], [iso(0), iso(20), 15]);
});

test("a declined, outdated or broken schedule is never hired", async () => {
  const { client, project, dev, pDesign, pDev } = await designThenBuild();
  await apply(client, project._id, [pDesign._id, pDev._id]);
  let rev = (await Proposal.findById(pDev._id).lean()).schedule.rev;
  assert.equal((await dev.agent.post(`/api/proposals/${pDev._id}/schedule`).send({ rev, accept: false })).status, 200);
  assert.equal((await hire(client, pDev._id)).body.details.code, "SCHEDULE_DECLINED");

  // Choosing again asks again; the answer is to the new schedule only
  await apply(client, project._id, [pDesign._id, pDev._id]);
  rev = (await Proposal.findById(pDev._id).lean()).schedule.rev;
  assert.equal((await dev.agent.post(`/api/proposals/${pDev._id}/schedule`).send({ rev, accept: true })).status, 200);

  // The deadline moves before the agreed end
  assert.equal((await client.agent.put(`/api/projects/${project._id}`).send({ deadline: iso(15) })).status, 200);
  assert.equal((await hire(client, pDev._id)).body.details.code, "SCHEDULE_PAST_DEADLINE");
  assert.equal((await client.agent.put(`/api/projects/${project._id}`).send({ deadline: iso(40) })).status, 200);

  // Time passed: the agreed start is gone
  await Proposal.updateOne({ _id: pDev._id }, { "schedule.start": new Date(Date.now() - 3 * DAY) });
  assert.equal((await hire(client, pDev._id)).body.details.code, "SCHEDULE_STALE");
  await Proposal.updateOne({ _id: pDev._id }, { "schedule.start": new Date(iso(6)) });

  // The designer is hired with a longer job than planned: the developer's agreed start now clashes
  const h1 = await hire(client, pDesign._id);
  assert.equal(h1.status, 201, JSON.stringify(h1.body));
  await Order.updateOne({ _id: h1.body.orderId }, { "plan.end": new Date(iso(9)) });
  const clash = await hire(client, pDev._id);
  assert.equal(clash.status, 409);
  assert.equal(clash.body.details.code, "SCHEDULE_CONFLICT");

  // Editing the proposal withdraws the agreed schedule; the plain offer (start today) clashes too
  assert.equal((await dev.agent.put(`/api/proposals/${pDev._id}`).send({ hourlyPrice: 58000 })).status, 200);
  assert.equal((await Proposal.findById(pDev._id).lean()).schedule.status, "none");
  assert.equal((await hire(client, pDev._id)).body.details.code, "SCHEDULE_CONFLICT");
});

test("team options wait for hired prerequisites, and promise nothing after one with no reliable end", async () => {
  const { client, project, devRole, pDesign, pDev } = await designThenBuild();
  const h1 = await hire(client, pDesign._id);
  assert.equal(h1.status, 201, JSON.stringify(h1.body));
  await pay(client.agent, h1.body.paymentId);
  const options = async () => (await client.agent.get(`/api/projects/${project._id}/team-options`)).body;
  const devCand = (body) => body.candidates.find((c) => c.id === pDev._id);

  // Hired, paid, ends on day 6: the developer starts then (the prerequisite is no longer a choice)
  let body = await options();
  assert.deepEqual(body.roles.map((r) => r.id), [devRole._id]);
  assert.equal(devCand(body).release, 6);
  assert.equal(devCand(body).timing.waitsFor[0].state, "planned");
  assert.equal(body.options.find((o) => o.kind === "best").picks[0].start, 6);

  for (const [change, issue] of [
    [{ "plan.end": null }, "prerequisite_unknown"],
    [{ "plan.end": new Date(Date.now() - DAY) }, "prerequisite_overdue"],
    [{ "plan.end": new Date(iso(6)), status: "disputed" }, "prerequisite_disputed"],
  ]) {
    await Order.updateOne({ _id: h1.body.orderId }, { $set: { status: "active", ...change } });
    body = await options();
    assert.equal(devCand(body).schedulable, false, issue);
    assert.ok(devCand(body).timing.issues.includes(issue), JSON.stringify(devCand(body).timing));
    assert.ok(!body.options.some((o) => o.picks.some((p) => p.candidateId === pDev._id && p.start != null)), issue);
  }

  // Delivered: nothing to wait for
  await Order.updateOne({ _id: h1.body.orderId }, { $set: { status: "delivered", "plan.end": new Date(iso(6)) } });
  body = await options();
  assert.equal(devCand(body).release, 0);
  assert.equal(devCand(body).schedulable, true);
});
