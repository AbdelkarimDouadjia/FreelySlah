// Admin audit trail, account deletion (anonymisation), data export and moderation reports.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import request from "supertest";
import { app, setupDb, teardownDb, newUser, gigPayload, PASSWORD } from "./helpers.js";
import User from "../models/user.model.js";
import Gig from "../models/gig.model.js";
import Order from "../models/order.model.js";
import Report from "../models/report.model.js";
import AdminAudit from "../models/adminAudit.model.js";
import AgentRun from "../models/agentRun.model.js";
import Notification from "../models/notification.model.js";

before(setupDb);
after(teardownDb);

const wait = (ms = 50) => new Promise((r) => setTimeout(r, ms));

test("admin changes are recorded in an append-only audit log, without secrets", async () => {
  const admin = await newUser({ admin: true });
  const target = await newUser();
  const created = await admin.agent.post("/api/admin/users").send({ fname: "Audit", lname: "Me", email: "audit@test.dz", password: "a logged passphrase" });
  assert.equal(created.status, 201);
  await admin.agent.put(`/api/admin/users/${target.user._id}`).send({ isSuspended: true, suspendedReason: "spam" });
  await admin.agent.put(`/api/admin/users/${admin.user._id}`).send({ isSuspended: true }); // refused: still audited
  await wait();

  const log = (await admin.agent.get("/api/admin/audit")).body;
  const create = log.find((e) => e.action === "POST /api/admin/users");
  assert.equal(create.body.password, "[redacted]");
  assert.equal(create.body.email, "audit@test.dz");
  assert.equal(create.actor.email, admin.email);
  const suspend = log.find((e) => e.action === "PUT /api/admin/users/:id" && e.targetId === target.user._id);
  assert.equal(suspend.status, 200);
  assert.equal(suspend.targetType, "user");
  assert.ok(log.some((e) => e.targetId === admin.user._id && e.status === 400), "refused actions are logged too");
  // Reads are not logged
  assert.equal(log.some((e) => e.action.startsWith("GET")), false);
  // Append-only
  await assert.rejects(AdminAudit.updateOne({ _id: create._id }, { status: 1 }), /append-only/);
  await assert.rejects(AdminAudit.deleteMany({}), /append-only/);
  // Admins only
  assert.equal((await target.agent.get("/api/admin/audit")).status, 403); // suspended
  assert.equal((await (await newUser()).agent.get("/api/admin/audit")).status, 403);
});

test("account deletion is refused while money or orders are open", async () => {
  const seller = await newUser({ seller: true });
  const buyer = await newUser();
  const order = await Order.create({
    buyerId: buyer.user._id,
    sellerId: seller.user._id,
    title: "Logo",
    price: 5000,
    paymentMethod: "mock",
    status: "active",
    paymentStatus: "held",
  });
  const check = (await buyer.agent.get("/api/users/me/deletion-check")).body;
  assert.equal(check.blockers.length, 1);
  assert.equal((await buyer.agent.delete("/api/users/me").send({ password: PASSWORD })).status, 409);
  await Order.updateOne({ _id: order._id }, { status: "completed", paymentStatus: "released" });
  await User.updateOne({ _id: seller.user._id }, { balance: 4500 });
  const r = await seller.agent.delete("/api/users/me").send({ password: PASSWORD });
  assert.equal(r.status, 409);
  assert.match(r.body.message, /wallet/);
  // cash-on-delivery fees still owed (a negative balance) block it too
  await User.updateOne({ _id: seller.user._id }, { balance: -450 });
  const owes = await seller.agent.delete("/api/users/me").send({ password: PASSWORD });
  assert.equal(owes.status, 409);
  assert.match(owes.body.message, /owes platform fees/);
  assert.equal((await User.findById(seller.user._id)).deletedAt ?? null, null);
});

test("deleting an account anonymises it, ends sessions and keeps the order history", async () => {
  const seller = await newUser({ seller: true });
  const buyer = await newUser();
  const gig = await seller.agent.post("/api/gigs").send(gigPayload());
  assert.equal(gig.status, 201);
  const order = await Order.create({
    gigId: gig.body._id,
    buyerId: buyer.user._id,
    sellerId: seller.user._id,
    title: "Website",
    price: 5000,
    paymentMethod: "mock",
    status: "completed",
    paymentStatus: "released",
  });

  assert.equal((await seller.agent.delete("/api/users/me").send({ password: "not my password" })).status, 400);
  const del = await seller.agent.delete("/api/users/me").send({ password: PASSWORD });
  assert.equal(del.status, 200);

  const u = await User.findById(seller.user._id).lean();
  assert.ok(u.deletedAt);
  assert.equal(u.fname, "Deleted");
  assert.match(u.email, /@deleted\.invalid$/);
  assert.equal(u.phone, undefined);
  assert.equal(u.payoutMethod, undefined);
  assert.equal((await Gig.findById(gig.body._id)).isActive, false);
  assert.ok(await Order.findById(order._id), "orders are kept for accounting");

  assert.equal((await seller.agent.get("/api/auth/me")).status, 401);
  assert.equal((await request(app).post("/api/auth/login").send({ email: seller.email, password: PASSWORD })).status, 400);
  assert.equal((await request(app).get(`/api/users/${seller.user._id}`)).status, 404);
  const directory = (await request(app).get("/api/users")).body;
  assert.equal(directory.some((x) => x._id === seller.user._id), false);
  // The address can be used again for a new account
  assert.equal((await request(app).post("/api/auth/register").send({ fname: "Again", lname: "Here", email: seller.email, password: "a new beginning now" })).status, 201);
});

test("users can download their data, without secrets", async () => {
  const { agent, user } = await newUser();
  const r = await agent.get("/api/users/me/export");
  assert.equal(r.status, 200);
  assert.match(r.headers["content-disposition"], /attachment/);
  assert.equal(r.body.profile._id, user._id);
  assert.equal(r.body.profile.password, undefined);
  assert.equal(r.body.profile.emailToken, undefined);
  for (const k of ["orders", "messagesSent", "ledger", "withdrawals", "proposals"]) assert.ok(Array.isArray(r.body[k]), k);
  assert.equal((await request(app).get("/api/users/me/export")).status, 401);
});

test("what was given to an AI agent is in the download, and goes with the account", async () => {
  const [leaving, staying] = [await newUser(), await newUser()];
  for (const who of [leaving, staying]) {
    const r = await who.agent.post("/api/agents/data-analyst/runs").send({ input: { data: `city,sales\n${who.user._id},100` } });
    assert.equal(r.status, 201, JSON.stringify(r.body));
  }
  const mine = (await leaving.agent.get("/api/users/me/export")).body.agentRuns;
  assert.deepEqual(mine.map((r) => r.input.data), [`city,sales\n${leaving.user._id},100`]);
  assert.equal((await leaving.agent.delete("/api/users/me").send({ password: PASSWORD })).status, 200);
  assert.equal(await AgentRun.countDocuments({ owner: leaving.user._id }), 0);
  assert.equal(await AgentRun.countDocuments({ owner: staying.user._id }), 1);
});

test("reports reach moderators, who can hide content and close every report on it", async () => {
  const seller = await newUser({ seller: true });
  const a = await newUser();
  const b = await newUser();
  const admin = await newUser({ admin: true });
  const gig = (await seller.agent.post("/api/gigs").send(gigPayload())).body;

  const body = { targetType: "gig", targetId: gig._id, reason: "scam_or_fraud", details: "Asks for payment by bank transfer outside the site." };
  assert.equal((await request(app).post("/api/reports").send(body)).status, 401);
  assert.equal((await seller.agent.post("/api/reports").send(body)).status, 400, "own content");
  assert.equal((await a.agent.post("/api/reports").send({ ...body, reason: "made_up" })).status, 400);
  assert.equal((await a.agent.post("/api/reports").send({ ...body, targetId: "507f1f77bcf86cd799439011" })).status, 404);
  assert.equal((await a.agent.post("/api/reports").send(body)).status, 201);
  assert.equal((await a.agent.post("/api/reports").send(body)).status, 409, "one open report per person");
  assert.equal((await b.agent.post("/api/reports").send({ ...body, reason: "off_platform_payment" })).status, 201);
  await wait();
  assert.ok(await Notification.exists({ userId: admin.user._id, title: "New report" }));

  assert.equal((await a.agent.get("/api/admin/reports")).status, 403);
  const list = (await admin.agent.get("/api/admin/reports?status=open")).body;
  assert.equal(list.length, 2);
  assert.equal(list[0].openReports, 2);
  assert.equal(list[0].owner._id, seller.user._id);

  const h = await admin.agent.put(`/api/admin/reports/${list[0]._id}`).send({ status: "actioned", action: "hide_content", resolution: "Off-platform payment request" });
  assert.equal(h.status, 200);
  assert.equal((await Gig.findById(gig._id)).isActive, false);
  assert.equal(await Report.countDocuments({ targetId: gig._id, status: "open" }), 0, "both reports closed");
  assert.equal((await admin.agent.put(`/api/admin/reports/${list[0]._id}`).send({ status: "dismissed" })).status, 409);
  await wait();
  for (const r of [a, b]) assert.ok(await Notification.exists({ userId: r.user._id, title: "Your report was reviewed" }), "every reporter is told");
  // The moderation decision is in the audit log
  await wait();
  const log = (await admin.agent.get("/api/admin/audit?action=reports")).body;
  assert.equal(log.find((e) => e.status === 200).body.action, "hide_content");
  assert.equal(log.find((e) => e.status === 409).body.status, "dismissed", "the refused second decision is logged too");
});

test("a message can be reported only by a member of its conversation", async () => {
  const a = await newUser();
  const b = await newUser();
  const outsider = await newUser();
  const conv = await a.agent.post("/api/conversations").send({ to: b.user._id });
  assert.ok([200, 201].includes(conv.status), JSON.stringify(conv.body));
  const msg = await b.agent.post("/api/messages").send({ conversationId: conv.body.id, desc: "Pay me on BaridiMob instead" });
  assert.equal(msg.status, 201, JSON.stringify(msg.body));
  const body = { targetType: "message", targetId: msg.body._id, reason: "off_platform_payment" };
  assert.equal((await outsider.agent.post("/api/reports").send(body)).status, 404);
  assert.equal((await a.agent.post("/api/reports").send(body)).status, 201);
});

test("an admin can suspend a reported user from the report", async () => {
  const bad = await newUser();
  const reporter = await newUser();
  const admin = await newUser({ admin: true });
  await reporter.agent.post("/api/reports").send({ targetType: "user", targetId: bad.user._id, reason: "harassment" });
  const [r] = (await admin.agent.get("/api/admin/reports?status=open")).body.filter((x) => x.targetId === bad.user._id);
  await admin.agent.put(`/api/admin/reports/${r._id}`).send({ status: "actioned", action: "suspend_user", resolution: "Harassment in messages" });
  assert.equal((await User.findById(bad.user._id)).isSuspended, true);
  assert.equal((await bad.agent.get("/api/auth/me")).status, 403);
});

test("an oversized name or profile text is cut to what the forms allow", async () => {
  const { agent, user } = await newUser();
  const long = "a".repeat(9000);
  const absences = Array.from({ length: 8 }, (_, i) => ({ from: `2027-0${i + 1}-01`, to: `2027-0${i + 1}-05` }));
  const { body } = await agent.put(`/api/users/${user._id}`).send({ displayName: `Two\nlines ${long}`, desc: long, profileTitle: long, workPlan: JSON.stringify({ absences }) }).expect(200);
  assert.equal(body.displayName.length, 60);
  assert.ok(body.displayName.startsWith("Two lines a"));
  assert.equal(body.desc.length, 5000);
  assert.equal(body.profileTitle.length, 120);
  assert.equal(body.workPlan.absences.length, 8, "a list sent as text stays whole");
});
