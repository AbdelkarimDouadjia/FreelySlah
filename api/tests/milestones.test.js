// Milestone contracts: the full lifecycle with test payments, budget bounds, amendments,
// cancellation and refunds, ending and replacing a freelancer, no duplicate release.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { setupDb, teardownDb, newUser } from "./helpers.js";
import Order from "../models/order.model.js";
import Contract from "../models/contract.model.js";
import Project from "../models/project.model.js";
import Transaction from "../models/transaction.model.js";
import User from "../models/user.model.js";
import { expireStalePayments } from "../services/orders.js";
import { reconcilePayments } from "../services/reconciliation.js";

before(setupDb);
after(teardownDb);

const pay = (agent, paymentId, outcome = "success") => agent.post(`/api/payments/${paymentId}/mock`).send({ outcome });

const teamProject = async (client, { budget = 100000, roles } = {}) => {
  const r = await client.agent.post("/api/projects").send({
    title: "Milestone team project",
    description: "A project used to check milestone contracts end to end.",
    category: "Programming & Tech",
    budgetType: "fixed",
    fixedPrice: budget,
    isTeam: true,
    roles: roles || [
      { title: "Developer", skills: ["React"], budget: 60000 },
      { title: "Designer", skills: ["Figma"], budget: 40000 },
    ],
  });
  assert.equal(r.status, 201, JSON.stringify(r.body));
  return r.body;
};

const propose = async (seller, project, roleId, price) => {
  const r = await seller.agent
    .post("/api/proposals")
    .send({ projectId: project._id, roleId, coverLetter: "I have done this many times before.", hourlyPrice: price });
  assert.equal(r.status, 201, JSON.stringify(r.body));
  return r.body;
};

const PLAN = [
  { title: "Wireframes", amount: 20000, deliverable: "Figma file" },
  { title: "Frontend", amount: 25000, deliverable: "Deployed preview" },
  { title: "Launch", amount: 15000 },
];

/** Client hires the developer on a 3-milestone plan and pays the first milestone. */
const hired = async () => {
  const client = await newUser();
  const dev = await newUser({ seller: true });
  const project = await teamProject(client);
  const role = project.roles[0];
  const p = await propose(dev, project, role._id, 60000);
  const h = await client.agent.post(`/api/proposals/${p._id}/accept`).send({ provider: "mock", milestones: PLAN });
  assert.equal(h.status, 201, JSON.stringify(h.body));
  const contract = await Contract.findOne({ proposalId: p._id });
  assert.equal(contract.status, "pending");
  assert.equal((await pay(client.agent, h.body.paymentId)).status, 200);
  return { client, dev, project, role, proposal: p, contractId: String(contract._id), firstOrderId: String(h.body.orderId) };
};

const getContract = async (agent, id) => {
  const r = await agent.get(`/api/contracts/${id}`);
  assert.equal(r.status, 200, JSON.stringify(r.body));
  return r.body;
};

const states = (c) => c.milestones.map((m) => m.state);

test("a milestone plan must add up to the agreed price", async () => {
  const client = await newUser();
  const dev = await newUser({ seller: true });
  const project = await teamProject(client);
  const p = await propose(dev, project, project.roles[0]._id, 60000);
  const bad = await client.agent
    .post(`/api/proposals/${p._id}/accept`)
    .send({ provider: "mock", milestones: [{ title: "One", amount: 30000 }, { title: "Two", amount: 20000 }] });
  assert.equal(bad.status, 400);
  assert.match(bad.body.message, /add up to 50000 DZD but the agreed price is 60000 DZD/);
  const tiny = await client.agent
    .post(`/api/proposals/${p._id}/accept`)
    .send({ provider: "mock", milestones: [{ title: "One", amount: 59950 }, { title: "Two", amount: 50 }] });
  assert.equal(tiny.status, 400);
  assert.equal(await Contract.countDocuments({ proposalId: p._id }), 0);
  assert.equal(await Order.countDocuments({ proposalId: p._id }), 0);
});

test("full lifecycle: fund, submit, request changes, resubmit, accept and release each milestone once", async () => {
  const { client, dev, project, contractId, firstOrderId } = await hired();
  let c = await getContract(client.agent, contractId);
  assert.equal(c.status, "active");
  assert.deepEqual(states(c), ["in_progress", "draft", "draft"]);
  assert.equal(c.totals.inEscrow, 20000);
  assert.equal(c.totals.unfunded, 40000);
  // the whole contract is committed against the budget, not just the funded part
  const proj = (await client.agent.get(`/api/projects/single/${project._id}`)).body;
  assert.equal(proj.budgetSummary.committed, 60000);
  assert.equal(proj.budgetSummary.remaining, 40000);
  assert.equal(proj.roles[0].freelancerId, dev.user._id);

  // the freelancer submits, the client asks for changes, then accepts the second submission
  assert.equal((await dev.agent.post(`/api/orders/${firstOrderId}/deliver`).send({ message: "Wireframes v1" })).status, 200);
  assert.equal(states(await getContract(dev.agent, contractId))[0], "submitted");
  assert.equal((await client.agent.post(`/api/orders/${firstOrderId}/revision`).send({ message: "Please add the mobile layout" })).status, 200);
  assert.equal(states(await getContract(dev.agent, contractId))[0], "changes_requested");
  assert.equal((await dev.agent.post(`/api/orders/${firstOrderId}/deliver`).send({ message: "Wireframes v2 with mobile" })).status, 200);
  // two accept clicks at once release the money once
  const accepts = await Promise.all([
    client.agent.post(`/api/orders/${firstOrderId}/complete`).send({}),
    client.agent.post(`/api/orders/${firstOrderId}/complete`).send({}),
  ]);
  assert.ok(accepts.some((r) => r.status === 200));
  const earnings = await Transaction.find({ orderId: firstOrderId, type: "earning" });
  assert.equal(earnings.length, 1);
  c = await getContract(dev.agent, contractId);
  assert.deepEqual(states(c), ["released", "draft", "draft"]);
  assert.equal(c.totals.released, 20000);
  assert.equal(c.status, "active");

  // the freelancer can't fund; the client funds milestone 2; a second funding is refused
  const m2 = c.milestones[1]._id;
  assert.equal((await dev.agent.post(`/api/contracts/${contractId}/milestones/${m2}/fund`).send({ provider: "mock" })).status, 403);
  const f2 = await client.agent.post(`/api/contracts/${contractId}/milestones/${m2}/fund`).send({ provider: "mock" });
  assert.equal(f2.status, 201, JSON.stringify(f2.body));
  const again = await client.agent.post(`/api/contracts/${contractId}/milestones/${m2}/fund`).send({ provider: "mock" });
  assert.equal(again.status, 409);
  assert.equal(states(await getContract(client.agent, contractId))[1], "awaiting_funding");
  await pay(client.agent, f2.body.paymentId);
  assert.equal(states(await getContract(client.agent, contractId))[1], "in_progress");
  await dev.agent.post(`/api/orders/${f2.body.orderId}/deliver`).send({ message: "Frontend done" });
  assert.equal((await client.agent.post(`/api/orders/${f2.body.orderId}/complete`).send({})).status, 200);

  // the last milestone: the contract and the project complete
  const m3 = c.milestones[2]._id;
  const f3 = await client.agent.post(`/api/contracts/${contractId}/milestones/${m3}/fund`).send({ provider: "mock" });
  await pay(client.agent, f3.body.paymentId);
  await dev.agent.post(`/api/orders/${f3.body.orderId}/deliver`).send({ message: "Launched" });
  assert.equal((await client.agent.post(`/api/orders/${f3.body.orderId}/complete`).send({})).status, 200);
  c = await getContract(client.agent, contractId);
  assert.equal(c.status, "completed");
  assert.equal(c.totals.released, 60000);
  const wallet = await User.findById(dev.user._id).select("balance").lean();
  const ledger = await Transaction.find({ userId: dev.user._id, type: "earning" });
  assert.equal(ledger.reduce((s, t) => s + t.amount, 0), wallet.balance);
  assert.equal(ledger.length, 3);

  const report = await reconcilePayments();
  const mine = report.exceptions.filter((e) => /contract|milestone/.test(e.kind));
  assert.deepEqual(mine, []);
});

test("amendments: the other party decides, and a contract never exceeds the role or project budget", async () => {
  const { client, dev, contractId } = await hired();
  let c = await getContract(client.agent, contractId);
  const [m1, m2, m3] = c.milestones.map((m) => m._id);

  // funded milestones can't be edited
  const funded = await dev.agent.post(`/api/contracts/${contractId}/amendments`).send({ edit: [{ milestoneId: m1, amount: 30000 }] });
  assert.equal(funded.status, 400);
  // above the 60,000 DZD role budget: proposing is allowed, accepting is refused
  const over = await dev.agent.post(`/api/contracts/${contractId}/amendments`).send({ note: "Extra page", add: [{ title: "Extra page", amount: 5000 }] });
  assert.equal(over.status, 201, JSON.stringify(over.body));
  assert.equal(over.body.openAmendment.amountAfter, 65000);
  // one open change at a time; the proposer can't accept their own change
  assert.equal((await client.agent.post(`/api/contracts/${contractId}/amendments`).send({ cancel: [m3] })).status, 409);
  const aid = over.body.openAmendment._id;
  assert.equal((await dev.agent.post(`/api/contracts/${contractId}/amendments/${aid}/accept`).send({})).status, 403);
  const refused = await client.agent.post(`/api/contracts/${contractId}/amendments/${aid}/accept`).send({});
  assert.equal(refused.status, 400);
  assert.match(refused.body.message, /role budget/);
  assert.equal((await client.agent.post(`/api/contracts/${contractId}/amendments/${aid}/reject`).send({ reason: "Not in the budget" })).status, 200);

  // the role budget is raised (directly, for the test), but the project budget stays the outer limit
  await Project.updateOne({ _id: c.projectId, "roles._id": c.seat.roleId }, { $set: { "roles.$.budget": 150000 } });
  const big = await dev.agent.post(`/api/contracts/${contractId}/amendments`).send({ add: [{ title: "Huge extra", amount: 45000 }] });
  const bigRes = await client.agent.post(`/api/contracts/${contractId}/amendments/${big.body.openAmendment._id}/accept`).send({});
  assert.equal(bigRes.status, 400);
  assert.match(bigRes.body.message, /project budget/);
  await dev.agent.post(`/api/contracts/${contractId}/amendments/${big.body.openAmendment._id}/withdraw`).send({});

  // a change that fits: cancel the launch milestone, reprice the frontend, add a 10,000 DZD extra
  const fit = await client.agent.post(`/api/contracts/${contractId}/amendments`).send({
    note: "Rescope",
    cancel: [m3],
    edit: [{ milestoneId: m2, amount: 30000, title: "Frontend + launch" }],
    add: [{ title: "Extra page", amount: 10000 }],
  });
  assert.equal(fit.status, 201, JSON.stringify(fit.body));
  assert.equal(fit.body.openAmendment.amountAfter, 60000);
  const ok = await dev.agent.post(`/api/contracts/${contractId}/amendments/${fit.body.openAmendment._id}/accept`).send({});
  assert.equal(ok.status, 200, JSON.stringify(ok.body));
  c = ok.body;
  assert.equal(c.amount, 60000);
  assert.deepEqual(states(c), ["in_progress", "draft", "cancelled", "draft"]);
  assert.equal(c.milestones[1].title, "Frontend + launch");
  assert.deepEqual(c.amendments.map((a) => a.status), ["rejected", "withdrawn", "accepted"]);
});

test("cancelling a funded milestone refunds it; the freelancer may decline a client's request", async () => {
  const { client, dev, contractId, firstOrderId } = await hired();
  const c = await getContract(client.agent, contractId);
  const m1 = c.milestones[0]._id;
  // the client asks, the freelancer declines, the client can then dispute
  const ask = await client.agent.post(`/api/contracts/${contractId}/milestones/${m1}/cancel`).send({ reason: "Changed my mind" });
  assert.equal(ask.status, 200, JSON.stringify(ask.body));
  assert.equal(ask.body.milestones[0].cancelRequest.by, client.user._id);
  const no = await dev.agent.post(`/api/contracts/${contractId}/milestones/${m1}/cancel-answer`).send({ accept: false });
  assert.equal(no.status, 200);
  assert.ok(no.body.milestones[0].cancelRequest.declinedAt);
  const dispute = await client.agent.post(`/api/orders/${firstOrderId}/dispute`).send({ reason: "We disagree about the wireframes scope." });
  assert.equal(dispute.status, 200);
  assert.equal(states(await getContract(client.agent, contractId))[0], "disputed");
  // a disputed milestone blocks ending the contract
  const end = await client.agent.post(`/api/contracts/${contractId}/end`).send({ reason: "Stop" });
  assert.equal(end.status, 409);

  // on another contract, the freelancer cancels a funded milestone: refunded at once, money back
  const second = await hired();
  const c2 = await getContract(second.client.agent, second.contractId);
  const r = await second.dev.agent.post(`/api/contracts/${second.contractId}/milestones/${c2.milestones[0]._id}/cancel`).send({ reason: "Can't do it" });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  const after = await getContract(second.client.agent, second.contractId);
  assert.deepEqual(states(after), ["refunded", "draft", "draft"]);
  assert.equal(after.amount, 40000); // the refunded milestone left the contract
  assert.equal(after.status, "active");
  assert.equal((await Order.findById(second.firstOrderId)).paymentStatus, "refunded");
  void dev;
});

test("ending a contract frees the seat so the client can hire a replacement", async () => {
  const { client, dev, project, role, contractId, firstOrderId } = await hired();
  // can't end while a funded milestone is open
  assert.equal((await dev.agent.post(`/api/contracts/${contractId}/end`).send({})).status, 409);
  await dev.agent.post(`/api/orders/${firstOrderId}/deliver`).send({ message: "Wireframes" });
  await client.agent.post(`/api/orders/${firstOrderId}/complete`).send({});
  // a pending funding checkout is closed by ending the contract
  const c = await getContract(client.agent, contractId);
  const f2 = await client.agent.post(`/api/contracts/${contractId}/milestones/${c.milestones[1]._id}/fund`).send({ provider: "mock" });
  assert.equal(f2.status, 201);
  const end = await client.agent.post(`/api/contracts/${contractId}/end`).send({ reason: "Freelancer unavailable" });
  assert.equal(end.status, 200, JSON.stringify(end.body));
  assert.equal(end.body.status, "ended");
  assert.equal(end.body.amount, 20000); // only what was released stays on the contract
  assert.deepEqual(states(end.body), ["released", "cancelled", "cancelled"]);
  assert.equal((await Order.findById(f2.body.orderId)).status, "cancelled");
  // paying the closed checkout afterwards does not revive the milestone
  await pay(client.agent, f2.body.paymentId);
  assert.notEqual((await Order.findById(f2.body.orderId)).status, "active");

  const proj = (await client.agent.get(`/api/projects/single/${project._id}`)).body;
  assert.equal(proj.roles[0].freelancerId || null, null);
  assert.equal(proj.budgetSummary.committed, 20000);
  // a replacement freelancer is hired for the remaining 40,000 DZD
  const repl = await newUser({ seller: true });
  const p = await propose(repl, project, role._id, 40000);
  const h = await client.agent
    .post(`/api/proposals/${p._id}/accept`)
    .send({ provider: "mock", milestones: [{ title: "Finish frontend", amount: 25000 }, { title: "Launch", amount: 15000 }] });
  assert.equal(h.status, 201, JSON.stringify(h.body));
  await pay(client.agent, h.body.paymentId);
  const after = (await client.agent.get(`/api/projects/single/${project._id}`)).body;
  assert.equal(after.roles[0].freelancerId, repl.user._id);
  assert.equal(after.budgetSummary.committed, 60000);
  // the replacement can't be more than the budget allows: a 50,000 DZD proposal for the designer role is refused
  const big = await propose(await newUser({ seller: true }), project, project.roles[1]._id, 40001);
  assert.equal((await client.agent.post(`/api/proposals/${big._id}/accept`).send({ provider: "mock" })).status, 400);
});

test("an unpaid first milestone cancels the contract and frees the budget", async () => {
  const client = await newUser();
  const dev = await newUser({ seller: true });
  const project = await teamProject(client);
  const p = await propose(dev, project, project.roles[0]._id, 60000);
  const h = await client.agent.post(`/api/proposals/${p._id}/accept`).send({ provider: "mock", milestones: PLAN });
  assert.equal(h.status, 201);
  // the whole contract is reserved while its first payment is pending
  let proj = (await client.agent.get(`/api/projects/single/${project._id}`)).body;
  assert.equal(proj.budgetSummary.pending, 60000);
  // a second hire for the same seat waits
  const other = await propose(await newUser({ seller: true }), project, project.roles[0]._id, 50000);
  const second = await client.agent.post(`/api/proposals/${other._id}/accept`).send({ provider: "mock" });
  assert.equal(second.status, 201); // the earlier checkout is closed first, which cancels the contract
  const contract = await Contract.findOne({ proposalId: p._id });
  assert.equal(contract.status, "cancelled");
  await pay(client.agent, second.body.paymentId, "failed");

  // expiry path
  const p3 = await propose(await newUser({ seller: true }), project, project.roles[1]._id, 40000);
  const h3 = await client.agent
    .post(`/api/proposals/${p3._id}/accept`)
    .send({ provider: "mock", milestones: [{ title: "Logo", amount: 10000 }, { title: "Brand book", amount: 30000 }] });
  assert.equal(h3.status, 201, JSON.stringify(h3.body));
  await Order.updateOne({ _id: h3.body.orderId }, { reservedUntil: new Date(Date.now() - 1000) });
  await expireStalePayments();
  assert.equal((await Contract.findOne({ proposalId: p3._id })).status, "cancelled");
  proj = (await client.agent.get(`/api/projects/single/${project._id}`)).body;
  assert.equal(proj.budgetSummary.pending, 0);
  void h;
});

test("only the parties, the project supervisor and admins can see a contract", async () => {
  const { client, contractId } = await hired();
  const stranger = await newUser({ seller: true });
  assert.equal((await stranger.agent.get(`/api/contracts/${contractId}`)).status, 403);
  const admin = await newUser({ admin: true });
  assert.equal((await admin.agent.get(`/api/contracts/${contractId}`)).body.myRole, "admin");
  const list = await client.agent.get(`/api/contracts`);
  assert.equal(list.body.length, 1);
  assert.equal(list.body[0].myRole, "client");
});
