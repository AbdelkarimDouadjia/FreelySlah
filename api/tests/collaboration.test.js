import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import request from "supertest";
import { app, setupDb, teardownDb, newUser, gigPayload } from "./helpers.js";
import User from "../models/user.model.js";
import Notification from "../models/notification.model.js";

before(setupDb);
after(teardownDb);

const pay = async (agent, paymentId) => {
  const r = await agent.post(`/api/payments/${paymentId}/mock`).send({ outcome: "success" });
  assert.equal(r.status, 200, JSON.stringify(r.body));
};
const withSkills = (id, skills, state) =>
  User.updateOne({ _id: id }, { userProfile: [{ userSkills: skills.map((skill) => ({ skill })) }], ...(state && { state }) });
const hire = async (client, proposalId) => {
  const r = await client.agent.post(`/api/proposals/${proposalId}/accept`).send({ provider: "mock" });
  assert.equal(r.status, 201, JSON.stringify(r.body));
  await pay(client.agent, r.body.paymentId);
  return r.body.orderId;
};
const finish = async (seller, client, orderId) => {
  assert.equal((await seller.agent.post(`/api/orders/${orderId}/deliver`).send({ message: "Done" })).status, 200);
  assert.equal((await client.agent.post(`/api/orders/${orderId}/complete`)).status, 200);
};

test("team project: budget split, matching, supervisor, group chat, completion", async () => {
  const client = await newUser();
  const dev = await newUser({ seller: true });
  const designer = await newUser({ seller: true });
  const supervisor = await newUser({ supervisor: true });
  const unrelated = await newUser({ seller: true });
  await withSkills(dev.user._id, ["React", "Node.js"], "Oran");
  await withSkills(designer.user._id, ["Figma"], "Algiers");
  await withSkills(supervisor.user._id, ["Project Management", "React"], "Algiers");
  await withSkills(unrelated.user._id, ["Plumbing"], "Oran");
  // the designer also sells a design gig, which counts for matching by category
  await designer.agent.post("/api/gigs").send(gigPayload({ category: "Graphics & Design", subCategory: "UI/UX Design", serviceSearchTags: ["figma"] }));

  const base = {
    title: "Online store for a tailoring shop",
    description: "Design and build an online store with product catalog and cash on delivery.",
    category: "Programming & Tech",
    budgetType: "fixed",
    fixedPrice: 100000,
    location: "Oran",
    isTeam: true,
    supervisor: { enabled: true, feePercent: 10 },
  };
  // roles + supervisor fee must fit in the budget
  const tooMuch = await client.agent.post("/api/projects").send({
    ...base,
    roles: [
      { title: "Developer", skills: ["React"], budget: 70000 },
      { title: "Designer", skills: ["Figma"], budget: 30000 },
    ],
  });
  assert.equal(tooMuch.status, 400);
  assert.match(tooMuch.body.message, /exceed the budget/);
  assert.equal((await client.agent.post("/api/projects").send({ ...base, roles: [{ title: "Solo", budget: 1000 }] })).status, 400);

  const created = await client.agent.post("/api/projects").send({
    ...base,
    roles: [
      { title: "Developer", skills: ["React", "Node.js"], budget: 60000 },
      { title: "Designer", skills: ["Figma"], budget: 25000 },
    ],
  });
  assert.equal(created.status, 201, JSON.stringify(created.body));
  const project = created.body;
  assert.equal(project.budget, 100000);
  assert.equal(project.supervisorFee, 10000);
  const [devRole, designRole] = project.roles;

  // matching: relevant freelancers are notified in the background, the plumber is not.
  // Poll instead of a fixed sleep: the background matching can take longer on a slow machine.
  let ids = [];
  for (const deadline = Date.now() + 5000; Date.now() < deadline; await new Promise((r) => setTimeout(r, 50))) {
    ids = (await Notification.find({ title: /matches your skills/ }).lean()).map((n) => String(n.userId));
    if (ids.includes(dev.user._id) && ids.includes(designer.user._id)) break;
  }
  assert.ok(ids.includes(dev.user._id) && ids.includes(designer.user._id), "dev and designer notified");
  assert.ok(!ids.includes(unrelated.user._id), "plumber not notified");

  const matches = (await client.agent.get(`/api/projects/${project._id}/matches?roleId=${devRole._id}`)).body;
  assert.equal(matches[0].freelancer._id, dev.user._id, "best developer match first");
  assert.ok(matches[0].reasons.some((r) => /based in Oran/.test(r)));
  assert.equal((await dev.agent.get(`/api/projects/${project._id}/matches`)).status, 403);
  assert.equal((await client.agent.post(`/api/projects/${project._id}/invite`).send({ userId: dev.user._id, roleId: devRole._id })).status, 200);
  const recs = (await dev.agent.get("/api/projects/recommended")).body;
  assert.equal(recs[0]._id, project._id);
  assert.ok(recs[0].match.reasons.includes("the client invited you"));

  // proposals target a role or the supervisor seat
  assert.equal((await dev.agent.post("/api/proposals").send({ projectId: project._id, coverLetter: "I build React stores every week.", hourlyPrice: 50000 })).status, 400);
  const pDev = await dev.agent.post("/api/proposals").send({ projectId: project._id, roleId: devRole._id, coverLetter: "I build React stores every week.", hourlyPrice: 55000 });
  assert.equal(pDev.status, 201, JSON.stringify(pDev.body));
  const pDevTwice = await dev.agent.post("/api/proposals").send({ projectId: project._id, roleId: designRole._id, coverLetter: "I can also do the design part.", hourlyPrice: 10000 });
  assert.equal(pDevTwice.status, 400);
  const pDesign = await designer.agent.post("/api/proposals").send({ projectId: project._id, roleId: designRole._id, coverLetter: "Figma designs for fashion brands.", hourlyPrice: 20000 });
  assert.equal(pDesign.status, 201);
  const pSup = await supervisor.agent.post("/api/proposals").send({ projectId: project._id, kind: "supervisor", coverLetter: "I have managed 15 web projects end to end." });
  assert.equal(pSup.status, 201, JSON.stringify(pSup.body));
  assert.equal(pSup.body.totalPrice, 10000);

  // supervisor hired first, sees every proposal and recommends one
  const supOrder = await hire(client, pSup.body._id);
  const afterSup = (await request(app).get(`/api/projects/single/${project._id}`)).body;
  assert.equal(afterSup.status, "in_progress");
  assert.equal(afterSup.supervisor.userId, supervisor.user._id);
  assert.equal(afterSup.budgetSummary.committed, 10000);
  assert.equal(afterSup.budgetSummary.remaining, 90000);
  // the team project still shows up for freelancers while roles are open
  assert.ok((await request(app).get("/api/projects")).body.some((p) => p._id === project._id));
  assert.equal((await supervisor.agent.get(`/api/proposals?projectId=${project._id}`)).body.length, 3);
  assert.equal((await dev.agent.post(`/api/proposals/${pDesign.body._id}/recommend`).send({ note: "x" })).status, 403);
  const rec = await supervisor.agent.post(`/api/proposals/${pDev.body._id}/recommend`).send({ note: "Strong portfolio" });
  assert.equal(rec.status, 200);
  assert.equal(rec.body.recommendation.by, supervisor.user._id);
  assert.equal((await supervisor.agent.get(`/api/projects/${project._id}/matches`)).status, 200);

  // budget control: a bid above what is left is refused
  const greedy = await newUser({ seller: true });
  const big = await greedy.agent.post("/api/proposals").send({ projectId: project._id, roleId: designRole._id, coverLetter: "Premium design agency quality.", hourlyPrice: 95000 });
  assert.equal(big.status, 201);
  const refused = await client.agent.post(`/api/proposals/${big.body._id}/accept`).send({ provider: "mock" });
  assert.equal(refused.status, 400);
  // role budgets are hard limits, checked before the overall budget
  assert.match(refused.body.message, /"Designer" role has a budget of 25000 DZD/);

  const devOrder = await hire(client, pDev.body._id);
  const designOrder = await hire(client, pDesign.body._id);
  const full = (await request(app).get(`/api/projects/single/${project._id}`)).body;
  assert.equal(full.roles.find((r) => r._id === devRole._id).freelancerId, dev.user._id);
  assert.equal(full.roles.find((r) => r._id === designRole._id).freelancerId, designer.user._id);
  assert.equal(full.budgetSummary.committed, 85000);
  assert.ok(full.members[dev.user._id] && full.members[supervisor.user._id]);
  assert.equal((await greedy.agent.get("/api/proposals")).body[0].status, "rejected");
  // every seat is filled: the project leaves the public listing
  assert.equal((await request(app).get("/api/projects")).body.some((p) => p._id === project._id), false);

  // team group chat with client, supervisor and both members
  const convs = (await designer.agent.get("/api/conversations")).body;
  const team = convs.find((c) => c.isGroup);
  assert.ok(team, "team chat exists");
  assert.equal(team.members.length, 4);
  const sent = await dev.agent.post("/api/messages").send({ conversationId: team.id, desc: "Hi team, repo is ready." });
  assert.equal(sent.status, 201);
  assert.equal((await client.agent.get("/api/conversations/unread")).body.total, 1);
  assert.equal((await supervisor.agent.get("/api/conversations/unread")).body.total, 1);
  assert.equal((await unrelated.agent.get(`/api/messages/${team.id}`)).status, 404);

  // the project completes only when every hire is completed
  await finish(dev, client, devOrder);
  assert.equal((await request(app).get(`/api/projects/single/${project._id}`)).body.status, "in_progress");
  await finish(designer, client, designOrder);
  assert.equal((await request(app).get(`/api/projects/single/${project._id}`)).body.status, "in_progress");
  await finish(supervisor, client, supOrder);
  assert.equal((await request(app).get(`/api/projects/single/${project._id}`)).body.status, "completed");
});

test("AI project plan falls back to keywords without an API key", async () => {
  const client = await newUser();
  assert.equal((await request(app).post("/api/ai/project-plan").send({ title: "x" })).status, 401);
  const r = await client.agent
    .post("/api/ai/project-plan")
    .send({ title: "E-commerce website and logo", description: "I need a website for my shop and a new logo.", budget: 80000 });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  assert.equal(r.body.source, "keywords");
  assert.equal(r.body.category, "Programming & Tech");
  assert.ok(r.body.skills.includes("React"));
  assert.equal(r.body.teamRecommended, true);
  assert.equal(r.body.roles.reduce((s, x) => s + x.budgetShare, 0), 100);
  assert.equal(r.body.roles.reduce((s, x) => s + x.budget, 0), 80000);
});

test("services can be filtered by the seller's wilaya", async () => {
  const seller = await newUser({ seller: true });
  await User.findByIdAndUpdate(seller.user._id, { state: "Tlemcen" });
  const gig = (await seller.agent.post("/api/gigs").send(gigPayload({ title: "Plumbing repairs in Tlemcen" }))).body;
  assert.equal(gig.location, "Tlemcen");
  await User.findByIdAndUpdate(seller.user._id, { $set: { state: "Oran" } });
  const near = (await request(app).get("/api/gigs?location=Oran")).body;
  assert.ok(near.some((g) => g._id === gig._id), "location follows the profile");
  assert.equal((await request(app).get("/api/gigs?location=Tlemcen")).body.some((g) => g._id === gig._id), false);
});
