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
import Order from "../models/order.model.js";
import Payment from "../models/payment.model.js";
import { workChange } from "../services/projectLifecycle.js";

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
  let ran = false;
  await assert.rejects(
    workChange(p._id, async () => {
      ran = true;
    }),
    (e) => e.status === 409 && e.details?.code === "PROJECT_ACCEPTED"
  );
  assert.equal(ran, false, "nothing runs once the project is accepted");
});

// ---- Phase 3B: unfilled roles, seat removal, refunds, races, crash safety ----

/** A team project (developer + designer); only the developer is hired, with a one-off payment. */
const team = async () => {
  const client = await newUser();
  const dev = await newUser({ seller: true });
  const r = await client.agent.post("/api/projects").send({
    title: "Team lifecycle project",
    description: "Two roles; one is never filled.",
    category: "Programming & Tech",
    budgetType: "fixed",
    fixedPrice: 80000,
    isTeam: true,
    roles: [
      { title: "Developer", skills: ["React"], budget: 50000 },
      { title: "Designer", skills: ["Figma"], budget: 30000 },
    ],
  });
  assert.equal(r.status, 201, JSON.stringify(r.body));
  const project = r.body;
  const [devRole, designRole] = project.roles;
  const p = await dev.agent.post("/api/proposals").send({ projectId: project._id, roleId: devRole._id, coverLetter: "I build React apps for a living.", hourlyPrice: 45000 });
  assert.equal(p.status, 201, JSON.stringify(p.body));
  const h = await client.agent.post(`/api/proposals/${p.body._id}/accept`).send({ provider: "mock" });
  assert.equal(h.status, 201, JSON.stringify(h.body));
  assert.equal((await pay(client.agent, h.body.paymentId)).status, 200);
  const ws = (path = "") => `/api/workspace/${project._id}${path}`;
  return { client, dev, project, devRole, designRole, orderId: String(h.body.orderId), paymentId: String(h.body.paymentId), ws };
};

/** Deliver and release one order. */
const settle = async (f, orderId) => {
  assert.equal((await f.dev.agent.post(`/api/orders/${orderId}/deliver`).send({ message: "Delivered" })).status, 200);
  assert.equal((await f.client.agent.post(`/api/orders/${orderId}/complete`)).status, 200);
};

test("an unfilled role blocks acceptance; it is removed only by a scope change the client approves", async () => {
  const f = await team();
  await doneTask(f);
  await settle(f, f.orderId);
  const acc = await f.client.agent.post(f.ws("/accept")).send({});
  assert.equal(acc.status, 400);
  assert.deepEqual(codes(acc), ["ROLE_UNFILLED"]);
  assert.deepEqual(acc.body.details.blockers[0].roles, ["Designer"]);

  // not by editing the project once work has started
  const edit = await f.client.agent.put(`/api/projects/${f.project._id}`).send({ roles: JSON.stringify([{ _id: f.devRole._id, title: "Developer", budget: 50000 }]) });
  assert.equal(edit.status, 400, JSON.stringify(edit.body));
  assert.equal(edit.body.details?.code, "SEAT_REMOVAL_NEEDS_SCOPE_CHANGE");
  assert.equal((await Project.findById(f.project._id)).roles.length, 2);

  // a filled role can't be the target; a member may propose, only the client decides
  assert.equal((await f.dev.agent.post(f.ws("/scope")).send({ title: "Drop the developer", action: { kind: "remove_role", roleId: f.devRole._id } })).status, 400);
  const sc = await f.dev.agent.post(f.ws("/scope")).send({ title: "We don't need a designer", action: { kind: "remove_role", roleId: f.designRole._id } });
  assert.equal(sc.status, 201, JSON.stringify(sc.body));
  assert.equal(sc.body.action.roleTitle, "Designer");
  assert.equal((await f.dev.agent.post(f.ws(`/scope/${sc.body._id}/decide`)).send({ decision: "approve" })).status, 403);
  assert.equal((await Project.findById(f.project._id)).roles.length, 2, "proposing changes nothing");
  const ok = await f.client.agent.post(f.ws(`/scope/${sc.body._id}/decide`)).send({ decision: "approve" });
  assert.equal(ok.status, 200, JSON.stringify(ok.body));
  const after = await Project.findById(f.project._id);
  assert.deepEqual(after.roles.map((r) => r.title), ["Developer"]);

  const acc2 = await f.client.agent.post(f.ws("/accept")).send({});
  assert.equal(acc2.status, 200, JSON.stringify(acc2.body));
  assert.equal((await Project.findById(f.project._id)).status, "completed");
});

test("a seat can't be removed while a hire for it is being paid, nor once it was filled meanwhile", async () => {
  const f = await team();
  const designer = await newUser({ seller: true });
  const sc = await f.client.agent.post(f.ws("/scope")).send({ title: "Remove the designer role", action: { kind: "remove_role", roleId: f.designRole._id } });
  assert.equal(sc.status, 201, JSON.stringify(sc.body));
  const p = await designer.agent.post("/api/proposals").send({ projectId: f.project._id, roleId: f.designRole._id, coverLetter: "I design clean interfaces.", hourlyPrice: 25000 });
  const h = await f.client.agent.post(`/api/proposals/${p.body._id}/accept`).send({ provider: "mock" });
  assert.equal(h.status, 201, JSON.stringify(h.body));
  const busy = await f.client.agent.post(f.ws(`/scope/${sc.body._id}/decide`)).send({ decision: "approve" });
  assert.equal(busy.status, 409, JSON.stringify(busy.body));
  assert.equal((await Project.findById(f.project._id)).roles.length, 2);
  // the payment goes through: the seat is filled, and the removal can no longer apply
  await pay(f.client.agent, h.body.paymentId);
  const filled = await f.client.agent.post(f.ws(`/scope/${sc.body._id}/decide`)).send({ decision: "approve" });
  assert.equal(filled.status, 409, JSON.stringify(filled.body));
  assert.equal((await Project.findById(f.project._id)).roles.length, 2);
});

test("a hire refunded before completion frees its role, which then blocks acceptance again", async () => {
  const f = await team();
  const designer = await newUser({ seller: true });
  const p = await designer.agent.post("/api/proposals").send({ projectId: f.project._id, roleId: f.designRole._id, coverLetter: "I design clean interfaces.", hourlyPrice: 25000 });
  const h = await f.client.agent.post(`/api/proposals/${p.body._id}/accept`).send({ provider: "mock" });
  await pay(f.client.agent, h.body.paymentId);
  await doneTask(f);
  await settle(f, f.orderId);
  // the designer gives up before delivering: their order is refunded
  const cancel = await designer.agent.post(`/api/orders/${h.body.orderId}/cancel`).send({ reason: "Can't take it on" });
  assert.equal(cancel.status, 200, JSON.stringify(cancel.body));
  const project = await Project.findById(f.project._id);
  assert.equal(project.roles.find((r) => r.title === "Designer").freelancerId, null);
  const acc = await f.client.agent.post(f.ws("/accept")).send({});
  assert.equal(acc.status, 400);
  assert.deepEqual(codes(acc), ["ROLE_UNFILLED"]);
});

test("an accepted project with a refund still on its way completes only when the refund arrives", async () => {
  const f = await team();
  const admin = await newUser({ admin: true });
  const designer = await newUser({ seller: true });
  const p = await designer.agent.post("/api/proposals").send({ projectId: f.project._id, roleId: f.designRole._id, coverLetter: "I design clean interfaces.", hourlyPrice: 25000 });
  const h = await f.client.agent.post(`/api/proposals/${p.body._id}/accept`).send({ provider: "mock" });
  await pay(f.client.agent, h.body.paymentId);
  // paid through a provider without a refund API: the refund waits for an admin
  await Order.updateOne({ _id: h.body.orderId }, { paymentMethod: "chargily" });
  await Payment.updateOne({ _id: h.body.paymentId }, { provider: "chargily" });
  assert.equal((await designer.agent.post(`/api/orders/${h.body.orderId}/cancel`).send({ reason: "Can't do it" })).body.status, "refund_pending");
  // the client removes the empty seat, finishes and accepts
  const sc = await f.client.agent.post(f.ws("/scope")).send({ title: "Go without a designer", action: { kind: "remove_role", roleId: f.designRole._id } });
  assert.equal((await f.client.agent.post(f.ws(`/scope/${sc.body._id}/decide`)).send({ decision: "approve" })).status, 200);
  await doneTask(f);
  await settle(f, f.orderId);
  const acc = await f.client.agent.post(f.ws("/accept")).send({});
  assert.equal(acc.status, 200, JSON.stringify(acc.body));
  assert.ok(acc.body.pending.some((x) => x.code === "REFUND_PENDING"));
  assert.equal((await Project.findById(f.project._id)).status, "in_progress", "not completed while money is on its way back");
  assert.equal((await lifecycle(f.client.agent, f.ws)).money, "refund_pending");
  // the admin confirms the manual refund: now it is complete
  const confirm = await admin.agent.post(`/api/admin/orders/${h.body.orderId}/refund`).send({ reference: "CHG-1", note: "Refunded by bank transfer" });
  assert.equal(confirm.status, 200, JSON.stringify(confirm.body));
  assert.equal((await Project.findById(f.project._id)).status, "completed");
});

test("a dispute or a refund moves the work counter, so an acceptance checking at that moment re-reads", async () => {
  const f = await team();
  const rev0 = (await Project.findById(f.project._id)).workRev;
  const d = await f.client.agent.post(`/api/orders/${f.orderId}/dispute`).send({ reason: "Nothing was delivered on time." });
  assert.equal(d.status, 200, JSON.stringify(d.body));
  const rev1 = (await Project.findById(f.project._id)).workRev;
  assert.ok(rev1 > rev0, "dispute");
  const admin = await newUser({ admin: true });
  const r = await admin.agent.post(`/api/admin/orders/${f.orderId}/resolve`).send({ action: "refund", note: "Refund the client" });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  assert.ok((await Project.findById(f.project._id)).workRev > rev1, "refund");
});

test("every change to the work goes through the counter; a crash inside a change leaves nothing behind", async () => {
  const f = await hired();
  const rev = async () => (await Project.findById(f.project._id)).workRev;
  const steps = [
    ["create a task", () => f.client.agent.post(f.ws("/tasks")).send({ title: "Counted task", assigneeId: f.dev.user._id })],
    ["propose a scope change", () => f.client.agent.post(f.ws("/scope")).send({ title: "Add a page" })],
    ["propose an amendment", () => f.client.agent.post(`/api/contracts/${f.contractId}/amendments`).send({ add: [{ title: "Extra", amount: 5000 }] })],
  ];
  for (const [name, run] of steps) {
    const before = await rev();
    const r = await run();
    assert.ok([200, 201].includes(r.status), `${name}: ${r.status} ${JSON.stringify(r.body)}`);
    assert.ok((await rev()) > before, `${name} moves workRev`);
  }
  const t = await Task.findOne({ projectId: String(f.project._id), title: "Counted task" });
  const before = await rev();
  assert.equal((await f.dev.agent.post(f.ws(`/tasks/${t._id}/move`)).send({ to: "in_progress" })).status, 200);
  assert.ok((await rev()) > before, "moving a task moves workRev");

  // a change that fails half way (a crash, an error) is rolled back by the transaction: no task, no bump
  const n = await Task.countDocuments({ projectId: String(f.project._id) });
  const r0 = await rev();
  await assert.rejects(
    workChange(f.project._id, async (session) => {
      await Task.create([{ projectId: String(f.project._id), title: "Half-made", createdBy: f.client.user._id }], { session });
      throw new Error("crash");
    }),
    /crash/
  );
  assert.equal(await Task.countDocuments({ projectId: String(f.project._id) }), n);
  assert.equal(await rev(), r0);
});
