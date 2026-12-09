// Team discovery before proposals: suggested → interested → confirmed → proposals → hire.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { setupDb, teardownDb, newUser } from "./helpers.js";
import User from "../models/user.model.js";
import { TeamDraft } from "../models/teamDiscovery.model.js";
import { forgetSellerCache } from "../services/matching.js";

before(setupDb);
after(teardownDb);

const iso = (days) => new Date(Date.now() + days * 86400000).toISOString().slice(0, 10);

const setup = async () => {
  const client = await newUser();
  const [dev, designer, dev2, outsider] = await Promise.all([1, 2, 3, 4].map(() => newUser({ seller: true })));
  await User.updateOne({ _id: dev.user._id }, { userProfile: [{ userSkills: [{ skill: "React" }, { skill: "Node.js" }] }], workPlan: { weeklyHours: 30 } });
  await User.updateOne({ _id: dev2.user._id }, { userProfile: [{ userSkills: [{ skill: "React" }] }] });
  await User.updateOne({ _id: designer.user._id }, { userProfile: [{ userSkills: [{ skill: "Figma" }] }], workPlan: { weeklyHours: 20 } });
  forgetSellerCache();
  const r = await client.agent.post("/api/projects").send({
    title: "Booking app for a hair salon",
    description: "Design the screens, then build the booking app.",
    category: "Programming & Tech",
    budgetType: "fixed",
    fixedPrice: 100000,
    isTeam: true,
    deadline: iso(60),
    roles: [
      { title: "UI designer", skills: ["Figma"], budget: 30000 },
      { title: "React developer", skills: ["React", "Node.js"], budget: 60000, dependsOn: ["0"] },
    ],
  });
  assert.equal(r.status, 201, JSON.stringify(r.body));
  const project = r.body;
  const [designRole, devRole] = project.roles;
  return { client, dev, designer, dev2, outsider, project, designRole, devRole };
};
const interest = (who, project, roleId, extra = {}) =>
  who.agent.post(`/api/projects/${project._id}/interest`).send({ roleId, price: 25000, note: "I have built three booking apps this year.", plan: { durationDays: 10, weeklyHours: 20 }, ...extra });

test("suggested before anyone applies; interest is checked, one role per freelancer", async () => {
  const { client, dev, designer, dev2, outsider, project, designRole, devRole } = await setup();
  // Only the client (or supervisor) sees the discovery view
  assert.equal((await dev.agent.get(`/api/projects/${project._id}/discovery`)).status, 403);
  let view = (await client.agent.get(`/api/projects/${project._id}/discovery`)).body;
  const of = (v, id) => v.candidates.filter((c) => c.freelancerId === String(id));
  const devSuggested = of(view, dev.user._id).find((c) => c.roleId === devRole._id);
  assert.equal(devSuggested.status, "suggested");
  assert.equal(devSuggested.priceEstimated, true);
  assert.equal(devSuggested.price, 60000); // the role's plan stands in, flagged as an estimate
  assert.equal(devSuggested.schedulable, false); // nothing said about this job: no date promised
  assert.ok(of(view, designer.user._id).some((c) => c.roleId === designRole._id && c.status === "suggested"));
  assert.equal(view.interestedTeams.options.length, 0);

  // Interest: validated, only for sellers, never on one's own project
  assert.equal((await interest(dev, project, devRole._id, { note: "short" })).status, 400);
  assert.equal((await interest(client, project, devRole._id)).status, 400); // own project
  assert.equal((await interest(dev, project, "nope")).status, 400);
  assert.equal((await interest(dev, project, devRole._id, { price: 55000 })).status, 201);
  assert.equal((await interest(designer, project, designRole._id)).status, 201);
  // Switching role withdraws the first interest
  assert.equal((await interest(dev2, project, designRole._id)).status, 201);
  assert.equal((await interest(dev2, project, devRole._id, { price: 40000 })).status, 201);
  const mine = (await dev2.agent.get(`/api/projects/${project._id}/discovery/mine`)).body;
  assert.equal(mine.interest.roleId, devRole._id);

  view = (await client.agent.get(`/api/projects/${project._id}/discovery`)).body;
  const devNow = of(view, dev.user._id).find((c) => c.roleId === devRole._id);
  assert.deepEqual([devNow.status, devNow.price, devNow.priceEstimated], ["interested", 55000, false]);
  assert.ok(!of(view, dev2.user._id).some((c) => c.roleId === designRole._id && c.status === "interested"));
  // A team from the interested only, with dates (design first, then development)
  const best = view.interestedTeams.options.find((o) => o.kind === "best");
  assert.equal(best.picks.length, 2);
  assert.equal(best.estimatedPrices, false);
  const devPick = best.picks.find((p) => p.roleId === devRole._id);
  assert.equal(devPick.start, 10);
  assert.ok(view.suggestedTeams.options.length > 0);
  assert.equal(of(view, outsider.user._id).length, 0); // no matching skill, no interest
});

test("a team is proposed from interested freelancers and confirmed only when everyone accepts", async () => {
  const { client, dev, designer, dev2, outsider, project, designRole, devRole } = await setup();
  await interest(dev, project, devRole._id, { price: 55000 });
  await interest(designer, project, designRole._id);
  const team = (members) => client.agent.post(`/api/projects/${project._id}/teams`).send({ members });
  const members = [
    { roleId: designRole._id, freelancerId: designer.user._id },
    { roleId: devRole._id, freelancerId: dev.user._id },
  ];
  // Only the client; only interested freelancers; within the money
  assert.equal((await dev.agent.post(`/api/projects/${project._id}/teams`).send({ members })).status, 403);
  const notInterested = await team([{ roleId: devRole._id, freelancerId: dev2.user._id }]);
  assert.equal(notInterested.body.details.code, "NOT_INTERESTED");
  await interest(dev2, project, devRole._id, { price: 80000 });
  const tooMuch = await team([{ roleId: designRole._id, freelancerId: designer.user._id }, { roleId: devRole._id, freelancerId: dev2.user._id }]);
  assert.equal(tooMuch.body.details.code, "OVER_BUDGET");

  const first = await team(members);
  assert.equal(first.status, 201, JSON.stringify(first.body));
  // Proposing again replaces the team still waiting for answers
  const second = (await team(members)).body;
  assert.equal((await TeamDraft.findById(first.body._id)).status, "cancelled");

  assert.equal((await outsider.agent.post(`/api/projects/teams/${second._id}/respond`).send({ accept: true })).status, 403);
  // Both answer at the same moment: the team ends confirmed exactly once
  const answers = await Promise.all([dev, designer].map((m) => m.agent.post(`/api/projects/teams/${second._id}/respond`).send({ accept: true })));
  assert.deepEqual(answers.map((a) => a.status), [200, 200]);
  const saved = await TeamDraft.findById(second._id).lean();
  assert.equal(saved.status, "confirmed");
  assert.ok(saved.members.every((m) => m.response === "accepted"));
  assert.equal((await dev.agent.post(`/api/projects/teams/${second._id}/respond`).send({ accept: false })).status, 409);
  // One confirmed team at a time
  assert.equal((await team(members)).body.details.code, "TEAM_CONFIRMED");
  const view = (await client.agent.get(`/api/projects/${project._id}/discovery`)).body;
  assert.ok(view.candidates.filter((c) => c.status === "confirmed").length === 2);

  // Members turn their interest into proposals (same price, schedule, pitch); the client hires as usual
  const prop = await dev.agent.post(`/api/projects/teams/${second._id}/proposal`);
  assert.equal(prop.status, 201, JSON.stringify(prop.body));
  assert.deepEqual([prop.body.totalPrice, prop.body.roleId, prop.body.plan.durationDays], [55000, devRole._id, 10]);
  const again = await dev.agent.post(`/api/projects/teams/${second._id}/proposal`);
  assert.equal(again.body._id, prop.body._id); // idempotent
  assert.equal((await dev2.agent.post(`/api/projects/teams/${second._id}/proposal`)).status, 403);
  const designProp = (await designer.agent.post(`/api/projects/teams/${second._id}/proposal`)).body;
  const hire = await client.agent.post(`/api/proposals/${designProp._id}/accept`).send({ provider: "mock" });
  assert.equal(hire.status, 201, JSON.stringify(hire.body));
});

test("a no, a withdrawal or the client ends a team; nothing is hired", async () => {
  const { client, dev, designer, project, designRole, devRole } = await setup();
  await interest(dev, project, devRole._id, { price: 55000 });
  await interest(designer, project, designRole._id);
  const members = [
    { roleId: designRole._id, freelancerId: designer.user._id },
    { roleId: devRole._id, freelancerId: dev.user._id },
  ];
  const t1 = (await client.agent.post(`/api/projects/${project._id}/teams`).send({ members })).body;
  await designer.agent.post(`/api/projects/teams/${t1._id}/respond`).send({ accept: false });
  assert.equal((await TeamDraft.findById(t1._id)).status, "declined");
  assert.equal((await dev.agent.post(`/api/projects/teams/${t1._id}/respond`).send({ accept: true })).status, 409);

  const t2 = (await client.agent.post(`/api/projects/${project._id}/teams`).send({ members })).body;
  await dev.agent.post(`/api/projects/teams/${t2._id}/respond`).send({ accept: true });
  await designer.agent.post(`/api/projects/teams/${t2._id}/respond`).send({ accept: true });
  // Withdrawing interest cancels even a confirmed team
  assert.equal((await dev.agent.delete(`/api/projects/${project._id}/interest`)).status, 200);
  const after2 = await TeamDraft.findById(t2._id);
  assert.deepEqual([after2.status, after2.reason], ["cancelled", "a member withdrew"]);
  assert.equal((await designer.agent.post(`/api/projects/teams/${t2._id}/proposal`)).status, 409);

  await interest(dev, project, devRole._id, { price: 55000 });
  const t3 = (await client.agent.post(`/api/projects/${project._id}/teams`).send({ members })).body;
  assert.equal((await dev.agent.post(`/api/projects/teams/${t3._id}/cancel`)).status, 403);
  assert.equal((await client.agent.post(`/api/projects/teams/${t3._id}/cancel`)).status, 200);
  assert.equal((await client.agent.post(`/api/projects/teams/${t3._id}/cancel`)).status, 409);
});
