// Project lifecycle: the workspace sign-off, the contracts and the money tell the same story.
// Acceptance waits for the freelancers' work to be delivered, funded and undisputed; once
// accepted, the work can't change; a project is completed only when the money is settled and
// the work signed off; acceptance can't interleave with a new task.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { setupDb, teardownDb, newUser } from "./helpers.js";
import Contract from "../models/contract.model.js";
import Project from "../models/project.model.js";
import { Task } from "../models/workspace.model.js";
import { touchWork } from "../services/projectLifecycle.js";

before(setupDb);
after(teardownDb);

const pay = (agent, paymentId) => agent.post(`/api/payments/${paymentId}/mock`).send({ outcome: "success" });

const PLAN = [
  { title: "Wireframes", amount: 20000 },
  { title: "Frontend", amount: 25000 },
  { title: "Launch", amount: 15000 },
];

/** A client hires one developer on a 3-milestone contract and funds the first milestone. */
const hired = async ({ supervisor = false } = {}) => {
  const client = await newUser();
  const dev = await newUser({ seller: true });
  const r = await client.agent.post("/api/projects").send({
    title: "Lifecycle project",
    description: "A project used to check that acceptance, contracts and money agree.",
    category: "Programming & Tech",
    budgetType: "fixed",
    fixedPrice: 80000,
    ...(supervisor && { supervisor: { enabled: true, feePercent: 10 } }),
  });
  assert.equal(r.status, 201, JSON.stringify(r.body));
  const project = r.body;
  const p = await dev.agent.post("/api/proposals").send({ projectId: project._id, coverLetter: "I have done this many times before.", hourlyPrice: 60000 });
  assert.equal(p.status, 201, JSON.stringify(p.body));
  const h = await client.agent.post(`/api/proposals/${p.body._id}/accept`).send({ provider: "mock", milestones: PLAN });
  assert.equal(h.status, 201, JSON.stringify(h.body));
  assert.equal((await pay(client.agent, h.body.paymentId)).status, 200);
  const contract = await Contract.findOne({ proposalId: p.body._id });
  let sup = null;
  if (supervisor) {
    sup = await newUser({ supervisor: true });
    const sp = await sup.agent.post("/api/proposals").send({ projectId: project._id, kind: "supervisor", coverLetter: "I will coordinate and review the work." });
    assert.equal(sp.status, 201, JSON.stringify(sp.body));
    const sh = await client.agent.post(`/api/proposals/${sp.body._id}/accept`).send({ provider: "mock" });
    assert.equal(sh.status, 201, JSON.stringify(sh.body));
    await pay(client.agent, sh.body.paymentId);
    sup.orderId = sh.body.orderId;
  }
  const ws = (path = "") => `/api/workspace/${project._id}${path}`;
  return { client, dev, sup, project, contractId: String(contract._id), m: contract.milestones.map((x) => String(x._id)), firstOrderId: String(h.body.orderId), ws };
};

/** One task assigned to the developer, submitted and approved. */
const doneTask = async ({ client, dev, ws }, title = "Build it") => {
  const t = await client.agent.post(ws("/tasks")).send({ title, assigneeId: dev.user._id });
  assert.equal(t.status, 201, JSON.stringify(t.body));
  assert.equal((await dev.agent.post(ws(`/tasks/${t.body._id}/move`)).send({ to: "in_progress" })).status, 200);
  assert.equal((await dev.agent.post(ws(`/tasks/${t.body._id}/submit`)).send({ note: "Done" })).status, 200);
  assert.equal((await client.agent.post(ws(`/tasks/${t.body._id}/review`)).send({ decision: "approve" })).status, 200);
  return t.body;
};

const codes = (r) => (r.body.details?.blockers || []).map((b) => b.code).sort();
const lifecycle = async (agent, ws) => (await agent.get(ws())).body.lifecycle;

test("acceptance waits for delivered, funded work; amendments settle unfunded milestones; release may follow", async () => {
  const f = await hired();
  const { client, dev, ws, contractId, m, firstOrderId } = f;
  assert.deepEqual(codes(await client.agent.post(ws("/accept")).send({})), ["MILESTONE_UNFUNDED", "NO_TASKS", "WORK_UNDELIVERED"]);

  await doneTask(f);
  let r = await client.agent.post(ws("/accept")).send({});
  assert.equal(r.status, 400);
  assert.deepEqual(codes(r), ["MILESTONE_UNFUNDED", "WORK_UNDELIVERED"], "tasks are done, but the paid milestone isn't delivered");

  assert.equal((await dev.agent.post(`/api/orders/${firstOrderId}/deliver`).send({ message: "Wireframes attached" })).status, 200);
  assert.deepEqual(codes(await client.agent.post(ws("/accept")).send({})), ["MILESTONE_UNFUNDED"], "two agreed milestones were never funded");

  // the parties agree to drop the remaining milestones
  const a = await client.agent.post(`/api/contracts/${contractId}/amendments`).send({ cancel: [m[1], m[2]], note: "Scope reduced" });
  assert.equal(a.status, 201, JSON.stringify(a.status));
  assert.deepEqual(codes(await client.agent.post(ws("/accept")).send({})), ["AMENDMENT_OPEN", "MILESTONE_UNFUNDED"]);
  const aid = a.body.amendments.at(-1)._id;
  assert.equal((await dev.agent.post(`/api/contracts/${contractId}/amendments/${aid}/accept`).send({})).status, 200);

  const state = await lifecycle(client.agent, ws);
  assert.equal(state.work, "ready_for_acceptance");
  assert.equal(state.canAccept, true);
  assert.equal(state.money, "awaiting_release");

  const ok = await client.agent.post(ws("/accept")).send({ note: "Thanks" });
  assert.equal(ok.status, 200, JSON.stringify(ok.body));
  assert.deepEqual(ok.body.pending.map((p) => p.code), ["AWAITING_RELEASE"], "release stays a separate, explicit step");
  assert.equal((await Project.findById(f.project._id)).status, "in_progress", "not completed while money is held");

  // the client releases the delivered milestone: money settled and work signed off → completed
  assert.equal((await client.agent.post(`/api/orders/${firstOrderId}/complete`).send({})).status, 200);
  const after = await lifecycle(client.agent, ws);
  assert.equal(after.work, "accepted");
  assert.equal(after.money, "settled");
  assert.equal((await Project.findById(f.project._id)).status, "completed");
});

test("a dispute or an unanswered cancellation request blocks acceptance", async () => {
  const f = await hired();
  const { client, dev, ws, firstOrderId, contractId, m } = f;
  await doneTask(f);
  await dev.agent.post(`/api/orders/${firstOrderId}/deliver`).send({ message: "Here it is" });
  const d = await client.agent.post(`/api/orders/${firstOrderId}/dispute`).send({ reason: "The wireframes are missing two pages we agreed on." });
  assert.equal(d.status, 200, JSON.stringify(d.body));
  assert.ok(codes(await client.agent.post(ws("/accept")).send({})).includes("DISPUTE_OPEN"));
  assert.equal((await lifecycle(client.agent, ws)).money, "disputed");

  // a second project: the client asks to cancel a funded milestone and the freelancer hasn't answered
  const g = await hired();
  await doneTask(g);
  const c = await g.client.agent.post(`/api/contracts/${g.contractId}/milestones/${g.m[0]}/cancel`).send({ reason: "Plans changed" });
  assert.equal(c.status, 200, JSON.stringify(c.body));
  assert.ok(codes(await g.client.agent.post(g.ws("/accept")).send({})).includes("CANCEL_REQUEST_OPEN"));
  assert.ok(contractId && m.length === 3);
});

test("once accepted, the work is frozen: no tasks, reopening, scope changes, amendments or new hires", async () => {
  const f = await hired({ supervisor: true });
  const { client, dev, sup, ws, contractId, m, firstOrderId, project } = f;
  const task = await doneTask(f);
  await dev.agent.post(`/api/orders/${firstOrderId}/deliver`).send({ message: "Delivered" });
  const a = await client.agent.post(`/api/contracts/${contractId}/amendments`).send({ cancel: [m[1], m[2]] });
  await dev.agent.post(`/api/contracts/${contractId}/amendments/${a.body.amendments.at(-1)._id}/accept`).send({});

  const ok = await client.agent.post(ws("/accept")).send({});
  assert.equal(ok.status, 200, JSON.stringify(ok.body));
  assert.deepEqual(ok.body.pending.map((p) => p.code).sort(), ["AWAITING_RELEASE", "SUPERVISOR_OPEN"], "the supervisor is paid after acceptance");

  assert.equal((await client.agent.post(ws("/tasks")).send({ title: "One more thing" })).status, 409);
  assert.equal((await client.agent.post(ws(`/tasks/${task._id}/move`)).send({ to: "todo" })).status, 409);
  assert.equal((await client.agent.patch(ws(`/tasks/${task._id}`)).send({ title: "Renamed" })).status, 409);
  assert.equal((await dev.agent.post(ws("/scope")).send({ title: "Extra page" })).status, 409);
  assert.equal((await client.agent.post(`/api/contracts/${contractId}/amendments`).send({ add: [{ title: "Extra", amount: 5000 }] })).status, 409);
  const late = await newUser({ seller: true });
  assert.equal((await late.agent.post("/api/proposals").send({ projectId: project._id, coverLetter: "Can I still join this project?", hourlyPrice: 5000 })).status, 400);
  assert.equal((await client.agent.post(ws("/accept")).send({})).status, 400, "accepted once");
  // documents, reports and payment release still work
  assert.equal((await sup.agent.post(ws("/reports")).send({ health: "on_track", progressPercent: 100, summary: "Everything was delivered and accepted by the client." })).status, 201);
  assert.equal((await client.agent.post(`/api/orders/${firstOrderId}/complete`).send({})).status, 200);
  assert.equal((await Project.findById(project._id)).status, "in_progress", "the supervisor's order is still open");
  await sup.agent.post(`/api/orders/${sup.orderId}/deliver`).send({ message: "Final report" });
  assert.equal((await client.agent.post(`/api/orders/${sup.orderId}/complete`).send({})).status, 200);
  assert.equal((await Project.findById(project._id)).status, "completed");
});

test("paid-out orders don't complete a workspace project the client hasn't signed off", async () => {
  const f = await hired();
  const { client, dev, ws, firstOrderId, contractId, m } = f;
  await client.agent.post(ws("/tasks")).send({ title: "Still open", assigneeId: dev.user._id });
  const a = await client.agent.post(`/api/contracts/${contractId}/amendments`).send({ cancel: [m[1], m[2]] });
  await dev.agent.post(`/api/contracts/${contractId}/amendments/${a.body.amendments.at(-1)._id}/accept`).send({});
  await dev.agent.post(`/api/orders/${firstOrderId}/deliver`).send({ message: "Delivered" });
  assert.equal((await client.agent.post(`/api/orders/${firstOrderId}/complete`).send({})).status, 200);
  const p = await Project.findById(f.project._id);
  assert.notEqual(p.status, "completed", "an open task means the work isn't accepted");
  const state = await lifecycle(client.agent, ws);
  assert.equal(state.money, "settled");
  assert.equal(state.work, "in_progress");
});

test("acceptance and a new task can't interleave: either the task is refused or the acceptance is", async () => {
  let f0;
  for (let round = 0; round < 3; round += 1) {
    const f = await hired();
    f0 = f;
    const { client, dev, ws, firstOrderId, contractId, m } = f;
    await doneTask(f);
    await dev.agent.post(`/api/orders/${firstOrderId}/deliver`).send({ message: "Delivered" });
    const a = await client.agent.post(`/api/contracts/${contractId}/amendments`).send({ cancel: [m[1], m[2]] });
    await dev.agent.post(`/api/contracts/${contractId}/amendments/${a.body.amendments.at(-1)._id}/accept`).send({});

    const [acc, ...made] = await Promise.all([
      client.agent.post(ws("/accept")).send({}),
      ...Array.from({ length: 4 }, (_, i) => dev.agent.post(ws("/tasks")).send({ title: `Late task ${i}` })),
    ]);
    const project = await Project.findById(f.project._id);
    const open = await Task.countDocuments({ projectId: String(project._id), status: { $nin: ["done", "cancelled"] } });
    if (project.acceptance?.at) {
      assert.equal(acc.status, 200);
      assert.equal(open, 0, `accepted with ${open} open task(s) (round ${round})`);
    } else {
      assert.ok([400, 409].includes(acc.status), `acceptance refused (${acc.status})`);
      assert.ok(made.some((r) => r.status === 201));
    }
  }
  // the guard itself: once accepted, work changes are refused
  const p = await Project.create({ userId: f0.client.user._id, title: "t", description: "d", category: "c", budgetType: "fixed", acceptance: { at: new Date() } });
  assert.equal(await touchWork(p._id), false);
});
