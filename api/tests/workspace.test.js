// Project workspace: permissions per role, task workflow with dependencies, submissions and
// reviews, documents with versions, scope changes with supervisor advice, risks, activity,
// member replacement and the client's final acceptance.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { setupDb, teardownDb, newUser, uploadFile } from "./helpers.js";
import { Activity } from "../models/workspace.model.js";

before(setupDb);
after(teardownDb);

const pay = (agent, paymentId) => agent.post(`/api/payments/${paymentId}/mock`).send({ outcome: "success" });
const FILE = (agent, name = "brief.pdf") => uploadFile(agent, { folder: "workspace", name });

/** Team project with a developer, a designer and a supervisor, all hired with test payments. */
const team = async () => {
  const client = await newUser();
  const dev = await newUser({ seller: true });
  const designer = await newUser({ seller: true });
  const supervisor = await newUser({ supervisor: true });
  const r = await client.agent.post("/api/projects").send({
    title: "Workspace test project",
    description: "A project used to test the shared workspace end to end.",
    category: "Programming & Tech",
    budgetType: "fixed",
    fixedPrice: 100000,
    isTeam: true,
    supervisor: { enabled: true, feePercent: 10 },
    roles: [
      { title: "Developer", skills: ["React"], budget: 60000 },
      { title: "Designer", skills: ["Figma"], budget: 30000 },
    ],
  });
  assert.equal(r.status, 201, JSON.stringify(r.body));
  const project = r.body;
  const hire = async (who, body) => {
    const p = await who.agent.post("/api/proposals").send({ projectId: project._id, coverLetter: "I have done this many times before.", ...body });
    assert.equal(p.status, 201, JSON.stringify(p.body));
    const h = await client.agent.post(`/api/proposals/${p.body._id}/accept`).send({ provider: "mock" });
    assert.equal(h.status, 201, JSON.stringify(h.body));
    await pay(client.agent, h.body.paymentId);
    return h.body.orderId;
  };
  const orders = {
    supervisor: await hire(supervisor, { kind: "supervisor" }),
    dev: await hire(dev, { roleId: project.roles[0]._id, hourlyPrice: 60000 }),
    designer: await hire(designer, { roleId: project.roles[1]._id, hourlyPrice: 30000 }),
  };
  const ws = (path = "") => `/api/workspace/${project._id}${path}`;
  return { client, dev, designer, supervisor, project, orders, ws };
};

test("only the client, hired freelancers and the supervisor can open the workspace", async () => {
  const { client, dev, supervisor, ws } = await team();
  const stranger = await newUser({ seller: true });
  assert.equal((await stranger.agent.get(ws())).status, 403);
  const c = await client.agent.get(ws());
  assert.equal(c.status, 200);
  assert.equal(c.body.role, "client");
  assert.equal(c.body.members.length, 4);
  assert.equal((await dev.agent.get(ws())).body.role, "member");
  const s = (await supervisor.agent.get(ws())).body;
  assert.equal(s.role, "supervisor");
  // the supervisor coordinates and reviews but can't decide scope or accept the project
  assert.ok(s.permissions.includes("task.review"));
  assert.ok(!s.permissions.includes("scope.decide"));
  assert.ok(!s.permissions.includes("accept"));
  const admin = await newUser({ admin: true });
  const a = await admin.agent.get(ws());
  assert.equal(a.body.role, "admin");
  assert.equal((await admin.agent.post(ws("/tasks")).send({ title: "Admin task" })).status, 403);
});

test("tasks: dependencies, cycles, submission, review with changes, approval", async () => {
  const { client, dev, designer, supervisor, ws } = await team();
  const mk = async (who, body) => {
    const r = await who.agent.post(ws("/tasks")).send(body);
    assert.equal(r.status, 201, JSON.stringify(r.body));
    return r.body;
  };
  const design = await mk(supervisor, { title: "Design the home page", assigneeId: designer.user._id, acceptanceCriteria: ["Mobile and desktop", "Uses the brand colours"] });
  const build = await mk(client, { title: "Build the home page", assigneeId: dev.user._id, dependsOn: [design._id], priority: "high" });
  // a freelancer creates their own task, and can't assign tasks to others
  const own = await mk(dev, { title: "Set up hosting" });
  assert.equal(own.assigneeId, dev.user._id);
  assert.equal((await dev.agent.post(ws("/tasks")).send({ title: "Logo", assigneeId: designer.user._id })).status, 403);
  // the client can't be an assignee; unknown dependencies and cycles are refused
  assert.equal((await client.agent.post(ws("/tasks")).send({ title: "Me", assigneeId: client.user._id })).status, 400);
  const cycle = await client.agent.patch(ws(`/tasks/${design._id}`)).send({ dependsOn: [build._id] });
  assert.equal(cycle.status, 400);
  assert.match(cycle.body.message, /cycle/);
  assert.equal((await client.agent.patch(ws(`/tasks/${design._id}`)).send({ dependsOn: [design._id] })).status, 400);

  // the build can't start or be submitted before the design is done
  const early = await dev.agent.post(ws(`/tasks/${build._id}/move`)).send({ to: "in_progress" });
  assert.equal(early.status, 400);
  assert.match(early.body.message, /Waiting for: “Design the home page”/);
  assert.equal((await dev.agent.post(ws(`/tasks/${build._id}/submit`)).send({ note: "done" })).status, 400);
  // only the assignee or a manager moves a task; only the assignee submits
  assert.equal((await dev.agent.post(ws(`/tasks/${design._id}/move`)).send({ to: "in_progress" })).status, 403);
  assert.equal((await designer.agent.post(ws(`/tasks/${design._id}/move`)).send({ to: "in_progress" })).status, 200);
  assert.equal((await designer.agent.post(ws(`/tasks/${design._id}/move`)).send({ to: "blocked" })).status, 400); // needs a reason
  assert.equal((await designer.agent.post(ws(`/tasks/${design._id}/move`)).send({ to: "blocked", reason: "Waiting for the logo" })).status, 200);
  assert.equal((await designer.agent.post(ws(`/tasks/${design._id}/move`)).send({ to: "in_progress" })).status, 200);
  assert.equal((await client.agent.post(ws(`/tasks/${design._id}/submit`)).send({ note: "x" })).status, 403);
  assert.equal((await designer.agent.post(ws(`/tasks/${design._id}/submit`)).send({})).status, 400);
  const sub = await designer.agent.post(ws(`/tasks/${design._id}/submit`)).send({ note: "Home page v1", files: [await FILE(designer.agent)], links: ["https://figma.com/file/abc"] });
  assert.equal(sub.status, 200, JSON.stringify(sub.body));
  assert.equal(sub.body.status, "review");
  // "done" only through a review; freelancers don't review
  assert.equal((await client.agent.post(ws(`/tasks/${design._id}/move`)).send({ to: "done" })).status, 400);
  assert.equal((await dev.agent.post(ws(`/tasks/${design._id}/review`)).send({ decision: "approve" })).status, 403);
  // the supervisor asks for changes, then approves the second submission
  assert.equal((await supervisor.agent.post(ws(`/tasks/${design._id}/review`)).send({ decision: "changes" })).status, 400);
  const changes = await supervisor.agent.post(ws(`/tasks/${design._id}/review`)).send({ decision: "changes", note: "The mobile menu is missing" });
  assert.equal(changes.body.status, "in_progress");
  assert.equal(changes.body.revisionCount, 1);
  await designer.agent.post(ws(`/tasks/${design._id}/submit`)).send({ note: "Home page v2 with mobile menu" });
  const ok = await supervisor.agent.post(ws(`/tasks/${design._id}/review`)).send({ decision: "approve", note: "Good" });
  assert.equal(ok.body.status, "done");
  assert.equal(ok.body.submissions.length, 2);
  assert.equal(ok.body.submissions[0].review.decision, "changes_requested");
  assert.equal(ok.body.submissions[1].review.decision, "approved");
  // now the build can start
  assert.equal((await dev.agent.post(ws(`/tasks/${build._id}/move`)).send({ to: "in_progress" })).status, 200);

  const view = (await client.agent.get(ws())).body;
  assert.equal(view.progress.done, 1);
  assert.equal(view.progress.inProgress, 1);
  const log = (await client.agent.get(ws("/activity"))).body.map((a) => a.type);
  for (const t of ["task.created", "task.blocked", "task.submitted", "task.changes_requested", "task.approved"]) assert.ok(log.includes(t), t);
});

test("documents keep their versions; scope changes get supervisor advice and a client decision", async () => {
  const { client, dev, supervisor, ws } = await team();
  const doc = await dev.agent.post(ws("/documents")).send({ title: "Technical spec", kind: "spec", file: await FILE(dev.agent) });
  assert.equal(doc.status, 201, JSON.stringify(doc.body));
  const v2 = await client.agent.post(ws(`/documents/${doc.body._id}/versions`)).send({ file: await FILE(client.agent, "spec-v2.pdf"), note: "Added the payment section" });
  assert.equal(v2.body.versions.length, 2);
  assert.equal((await supervisor.agent.post(ws(`/documents/${doc.body._id}/archive`)).send({})).status, 403);
  assert.equal((await dev.agent.post(ws(`/documents/${doc.body._id}/archive`)).send({})).status, 200);
  assert.equal((await client.agent.get(ws())).body.documents.length, 0);

  const sc = await dev.agent.post(ws("/scope")).send({ title: "Add an Arabic version", description: "RTL layout and translations", costImpact: 15000, daysImpact: 5 });
  assert.equal(sc.status, 201);
  // only the supervisor advises; only the client decides
  assert.equal((await client.agent.post(ws(`/scope/${sc.body._id}/advise`)).send({ recommendation: "approve" })).status, 403);
  const adv = await supervisor.agent.post(ws(`/scope/${sc.body._id}/advise`)).send({ recommendation: "approve", note: "Most customers read Arabic" });
  assert.equal(adv.body.supervisorAdvice.recommendation, "approve");
  assert.equal((await supervisor.agent.post(ws(`/scope/${sc.body._id}/decide`)).send({ decision: "approve" })).status, 403);
  assert.equal((await dev.agent.post(ws(`/scope/${sc.body._id}/decide`)).send({ decision: "approve" })).status, 403);
  const ok = await client.agent.post(ws(`/scope/${sc.body._id}/decide`)).send({ decision: "approve", note: "Go ahead" });
  assert.equal(ok.body.status, "approved");
  assert.equal((await client.agent.post(ws(`/scope/${sc.body._id}/decide`)).send({ decision: "reject" })).status, 409);
  // the proposer can withdraw an open change
  const sc2 = await dev.agent.post(ws("/scope")).send({ title: "Dark mode" });
  assert.equal((await client.agent.post(ws(`/scope/${sc2.body._id}/decide`)).send({ decision: "withdraw" })).status, 403);
  assert.equal((await dev.agent.post(ws(`/scope/${sc2.body._id}/decide`)).send({ decision: "withdraw" })).body.status, "withdrawn");
});

test("risks: raised by anyone, scored, updated by the raiser, owner or managers", async () => {
  const { client, dev, designer, ws } = await team();
  const r = await dev.agent.post(ws("/risks")).send({ title: "Payment API not ready", likelihood: 4, impact: 5, mitigation: "Mock it first", ownerId: dev.user._id });
  assert.equal(r.status, 201, JSON.stringify(r.body));
  const stranger = await newUser();
  assert.equal((await client.agent.post(ws("/risks")).send({ title: "Bad owner", ownerId: stranger.user._id })).status, 400);
  assert.equal((await designer.agent.patch(ws(`/risks/${r.body._id}`)).send({ status: "closed" })).status, 403);
  assert.equal((await client.agent.patch(ws(`/risks/${r.body._id}`)).send({ status: "mitigating" })).body.status, "mitigating");
  const view = (await dev.agent.get(ws())).body;
  assert.equal(view.risks[0].score, 20);
});

test("a freelancer who leaves loses access and their open tasks go back to the pool", async () => {
  const { client, designer, orders, ws } = await team();
  const t = await client.agent.post(ws("/tasks")).send({ title: "Logo", assigneeId: designer.user._id });
  await designer.agent.post(ws(`/tasks/${t.body._id}/move`)).send({ to: "in_progress" });
  // the designer cancels their hire: refunded, seat freed
  const c = await designer.agent.post(`/api/orders/${orders.designer}/cancel`).send({ reason: "Not available any more" });
  assert.equal(c.status, 200, JSON.stringify(c.body));
  assert.equal((await designer.agent.get(ws())).status, 403);
  const view = (await client.agent.get(ws())).body;
  const logo = view.tasks.find((x) => x._id === t.body._id);
  assert.equal(logo.assigneeId, null);
  assert.equal(logo.status, "todo");
  assert.equal(view.members.length, 3);
});

test("the client accepts the project only when every task is done, scope is settled and the work delivered", async () => {
  const { client, dev, designer, supervisor, ws, orders } = await team();
  assert.equal((await client.agent.post(ws("/accept")).send({})).status, 400); // no tasks yet
  const t = (await client.agent.post(ws("/tasks")).send({ title: "Ship it", assigneeId: dev.user._id })).body;
  const sc = (await dev.agent.post(ws("/scope")).send({ title: "Extra page" })).body;
  assert.match((await client.agent.post(ws("/accept")).send({})).body.message, /not done/);
  await dev.agent.post(ws(`/tasks/${t._id}/submit`)).send({ note: "Shipped" });
  await supervisor.agent.post(ws(`/tasks/${t._id}/review`)).send({ decision: "approve" });
  assert.match((await client.agent.post(ws("/accept")).send({})).body.message, /scope changes/);
  await client.agent.post(ws(`/scope/${sc._id}/decide`)).send({ decision: "reject" });
  assert.equal((await supervisor.agent.post(ws("/accept")).send({})).status, 403);
  // the tasks are done, but the freelancers' paid orders haven't been delivered
  assert.match((await client.agent.post(ws("/accept")).send({})).body.message, /haven't been delivered/);
  assert.equal((await dev.agent.post(`/api/orders/${orders.dev}/deliver`).send({ message: "Shipped" })).status, 200);
  assert.equal((await designer.agent.post(`/api/orders/${orders.designer}/deliver`).send({ message: "Designs" })).status, 200);
  const ok = await client.agent.post(ws("/accept")).send({ note: "Great work, team" });
  assert.equal(ok.status, 200, JSON.stringify(ok.body));
  assert.equal(ok.body.tasks, 1);
  assert.equal((await client.agent.post(ws("/accept")).send({})).status, 400);
  assert.ok((await client.agent.get(ws())).body.project.acceptance.at);
});

test("the activity log is append-only", async () => {
  const a = await Activity.create({ projectId: "p", type: "x", message: "m" });
  await assert.rejects(Activity.updateOne({ _id: a._id }, { message: "changed" }), /append-only/);
  await assert.rejects(Activity.deleteOne({ _id: a._id }), /append-only/);
});
