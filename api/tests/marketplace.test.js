import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import request from "supertest";
import { app, setupDb, teardownDb, newUser, gigPayload, uploadFile, PNG } from "./helpers.js";
import User from "../models/user.model.js";
import Product from "../models/product.model.js";
import Notification from "../models/notification.model.js";

before(setupDb);
after(teardownDb);

const pay = async (agent, paymentId, outcome = "success") => {
  const r = await agent.post(`/api/payments/${paymentId}/mock`).send({ outcome });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  return r.body;
};

test("only freelancers can create gigs; filters and seller card work", async () => {
  const client = await newUser();
  assert.equal((await client.agent.post("/api/gigs").send(gigPayload())).status, 403);

  const seller = await newUser({ seller: true });
  const res = await seller.agent.post("/api/gigs").send(gigPayload());
  assert.equal(res.status, 201);
  assert.equal(res.body.startingPrice, 5000);
  assert.equal(res.body.userId, seller.user._id);

  const list = await request(app).get("/api/gigs?search=react&min=1000&max=6000&category=Programming%20%26%20Tech");
  assert.equal(list.status, 200);
  assert.equal(list.body.length, 1);
  assert.equal(list.body[0].seller._id, seller.user._id);
  assert.equal((await request(app).get("/api/gigs?max=1000")).body.length, 0);

  const upd = await seller.agent.put(`/api/gigs/${res.body._id}`).send({ pricingTiers: [{ title: "Basic", price: 3000, deliveryDays: 2 }] });
  assert.equal(upd.body.startingPrice, 3000);
  assert.equal((await client.agent.put(`/api/gigs/${res.body._id}`).send({ title: "x" })).status, 403);
});

test("gig order: escrow, delivery, completion, wallet, review, withdrawal", async () => {
  const seller = await newUser({ seller: true });
  const buyer = await newUser();
  const admin = await newUser({ admin: true });
  const gig = (await seller.agent.post("/api/gigs").send(gigPayload())).body;

  assert.equal((await seller.agent.post("/api/orders/checkout").send({ type: "gig", gigId: gig._id, provider: "mock" })).status, 400);
  assert.equal((await buyer.agent.post("/api/orders/checkout").send({ type: "gig", gigId: gig._id, provider: "stripe" })).status, 400);

  const co = await buyer.agent.post("/api/orders/checkout").send({ type: "gig", gigId: gig._id, tierIndex: 1, provider: "mock" });
  assert.equal(co.status, 201, JSON.stringify(co.body));
  assert.match(co.body.redirectUrl, /\/payment\/mock\?paymentId=/);
  const orderId = co.body.orderIds[0];

  // Another user can't pay or see it
  const stranger = await newUser();
  assert.equal((await stranger.agent.post(`/api/payments/${co.body.paymentId}/mock`).send({})).status, 403);
  assert.equal((await stranger.agent.get(`/api/orders/${orderId}`)).status, 403);

  await pay(buyer.agent, co.body.paymentId);
  let order = (await buyer.agent.get(`/api/orders/${orderId}`)).body;
  assert.equal(order.status, "active");
  assert.equal(order.paymentStatus, "held");
  assert.equal(order.price, 12000);
  assert.equal(order.sellerEarning, 10800);
  assert.ok(order.invoiceNumber);
  // paying twice is idempotent
  await pay(buyer.agent, co.body.paymentId);

  // review not allowed before completion
  assert.equal((await buyer.agent.post("/api/reviews").send({ gigId: gig._id, star: 5, desc: "great" })).status, 403);

  assert.equal((await buyer.agent.put(`/api/orders/${orderId}/progress`).send({ progress: 50 })).status, 403);
  assert.equal((await seller.agent.put(`/api/orders/${orderId}/progress`).send({ progress: 50, note: "halfway" })).status, 200);
  assert.equal((await seller.agent.post(`/api/orders/${orderId}/deliver`).send({ message: "Here is your site", files: [await uploadFile(seller.agent, { folder: "deliveries", name: "site.pdf" })] })).status, 200);
  assert.equal((await buyer.agent.post(`/api/orders/${orderId}/revision`).send({ message: "Change the color" })).status, 200);
  assert.equal((await seller.agent.post(`/api/orders/${orderId}/deliver`).send({ message: "v2" })).status, 200);
  const done = await buyer.agent.post(`/api/orders/${orderId}/complete`);
  assert.equal(done.status, 200);
  assert.equal(done.body.paymentStatus, "released");

  const wallet = (await seller.agent.get("/api/wallet")).body;
  assert.equal(wallet.balance, 10800);
  assert.equal(wallet.transactions[0].type, "earning");

  // review after completion, once
  assert.equal((await buyer.agent.post("/api/reviews").send({ gigId: gig._id, star: 4, desc: "Great work!" })).status, 201);
  assert.equal((await buyer.agent.post("/api/reviews").send({ gigId: gig._id, star: 5, desc: "again" })).status, 403);
  const reviews = (await request(app).get(`/api/reviews/${gig._id}`)).body;
  assert.equal(reviews.length, 1);
  assert.ok(reviews[0].user.username);
  const g = (await request(app).get(`/api/gigs/single/${gig._id}`)).body;
  assert.equal(g.starNumber, 1);
  assert.equal(g.sales, 1);

  // withdrawal flow
  assert.equal((await seller.agent.post("/api/wallet/withdrawals").send({ amount: 5000 })).status, 400); // no payout method
  assert.equal((await seller.agent.put("/api/wallet/payout-method").send({ method: "ccp", accountName: "Seller", accountNumber: "0012345678 90" })).status, 200);
  assert.equal((await seller.agent.post("/api/wallet/withdrawals").send({ amount: 999999 })).status, 400);
  const w = await seller.agent.post("/api/wallet/withdrawals").send({ amount: 5000 });
  assert.equal(w.status, 201);
  assert.equal((await seller.agent.get("/api/wallet")).body.balance, 5800);
  assert.equal((await seller.agent.put(`/api/admin/withdrawals/${w.body._id}`).send({ status: "paid" })).status, 403);
  const rej = await admin.agent.put(`/api/admin/withdrawals/${w.body._id}`).send({ status: "rejected", adminNote: "wrong account" });
  assert.equal(rej.status, 200);
  assert.equal((await seller.agent.get("/api/wallet")).body.balance, 10800);
  assert.equal((await admin.agent.put(`/api/admin/withdrawals/${w.body._id}`).send({ status: "paid" })).status, 400);

  const notes = await Notification.find({ userId: seller.user._id });
  assert.ok(notes.some((n) => n.title.includes("New paid order")));
});

test("failed payment cancels the order", async () => {
  const seller = await newUser({ seller: true });
  const buyer = await newUser();
  const gig = (await seller.agent.post("/api/gigs").send(gigPayload())).body;
  const co = (await buyer.agent.post("/api/orders/checkout").send({ type: "gig", gigId: gig._id, provider: "mock" })).body;
  await pay(buyer.agent, co.paymentId, "fail");
  const order = (await buyer.agent.get(`/api/orders/${co.orderIds[0]}`)).body;
  assert.equal(order.status, "cancelled");
  const status = (await buyer.agent.get(`/api/payments/${co.paymentId}`)).body;
  assert.equal(status.payment.status, "failed");
});

test("project → proposal → hire (escrow) → dispute → admin refund", async () => {
  const client = await newUser();
  const freelancer = await newUser({ seller: true });
  const other = await newUser({ seller: true });
  const admin = await newUser({ admin: true });

  const proj = await client.agent
    .post("/api/projects")
    .field("title", "Build an e-commerce site")
    .field("description", "Need a full store with Chargily payments")
    .field("category", "Programming & Tech")
    .field("subCategory", "Web Development")
    .field("skills", JSON.stringify(["React", "Node.js"]))
    .field("budgetType", "fixed")
    .field("fixedPrice", "60000")
    .attach("files", Buffer.from("%PDF-1.4 brief"), { filename: "brief.pdf", contentType: "application/pdf" });
  assert.equal(proj.status, 201, JSON.stringify(proj.body));
  assert.deepEqual(proj.body.skills, ["React", "Node.js"]);
  // brief attachments are private files (only the brief's audience can open them)
  assert.match(proj.body.attachments[0].url, /\/api\/files\/[a-f0-9]{24}$/);
  assert.equal((await request(app).get(new URL(proj.body.attachments[0].url).pathname)).status, 401);
  const projectId = proj.body._id;

  const listed = (await request(app).get("/api/projects?search=e-commerce")).body;
  assert.equal(listed[0].client._id, client.user._id);

  assert.equal((await client.agent.post("/api/proposals").send({ projectId, coverLetter: "I can do this quickly and well.", hourlyPrice: 50000 })).status, 400);
  const p1 = await freelancer.agent.post("/api/proposals").send({ projectId, coverLetter: "I have built 20 stores with React.", hourlyPrice: 55000 });
  assert.equal(p1.status, 201, JSON.stringify(p1.body));
  assert.equal(p1.body.totalPrice, 55000);
  assert.equal((await freelancer.agent.post("/api/proposals").send({ projectId, coverLetter: "duplicate proposal text", hourlyPrice: 1 })).status, 400);
  const p2 = await other.agent.post("/api/proposals").send({ projectId, coverLetter: "Cheaper and faster for sure.", hourlyPrice: 40000 });
  assert.equal(p2.status, 201);

  // freelancer sees only own proposal; client sees all
  assert.equal((await freelancer.agent.get(`/api/proposals?projectId=${projectId}`)).body.length, 1);
  assert.equal((await client.agent.get(`/api/proposals?projectId=${projectId}`)).body.length, 2);
  assert.equal((await freelancer.agent.get("/api/proposals")).body[0].project.title, "Build an e-commerce site");

  assert.equal((await other.agent.post(`/api/proposals/${p1.body._id}/accept`).send({ provider: "mock" })).status, 403);
  const hire = await client.agent.post(`/api/proposals/${p1.body._id}/accept`).send({ provider: "mock" });
  assert.equal(hire.status, 201, JSON.stringify(hire.body));
  await pay(client.agent, hire.body.paymentId);

  const project = (await request(app).get(`/api/projects/single/${projectId}`)).body;
  assert.equal(project.status, "in_progress");
  assert.equal(project.hiredFreelancerId, freelancer.user._id);
  const mine = (await other.agent.get("/api/proposals")).body;
  assert.equal(mine[0].status, "rejected");
  assert.equal((await request(app).get("/api/projects")).body.some((p) => p._id === projectId), false);

  const orderId = hire.body.orderId;
  assert.equal((await client.agent.post(`/api/orders/${orderId}/dispute`).send({ reason: "short" })).status, 400);
  assert.equal((await client.agent.post(`/api/orders/${orderId}/dispute`).send({ reason: "The freelancer stopped answering." })).status, 200);
  const disputes = (await admin.agent.get("/api/admin/orders?status=disputed")).body;
  assert.equal(disputes.items.length, 1);
  const res = await admin.agent.post(`/api/admin/orders/${orderId}/resolve`).send({ action: "refund", note: "No delivery" });
  assert.equal(res.status, 200);
  assert.equal(res.body.status, "refunded");
  assert.equal((await request(app).get(`/api/projects/single/${projectId}`)).body.status, "open");
  assert.equal((await freelancer.agent.get("/api/wallet")).body.balance, 0);
});

test("product cart with two sellers, cash on delivery, stock", async () => {
  const s1 = await newUser({ seller: true, freelancerType: "product" });
  const s2 = await newUser({ seller: true, freelancerType: "product" });
  const buyer = await newUser();
  const mk = (agent, title, price, stock) =>
    agent.post("/api/products").send({ title, description: "Nice", category: "Bags & Accessories", price, stock, images: ["https://example.com/p.png"], location: "Aïn Defla", shippingFee: 500 });
  const a = (await mk(s1.agent, "Travel bag", 4000, 5)).body;
  const b = (await mk(s2.agent, "Backpack", 3000, 1)).body;
  assert.ok(a._id && b._id);

  const store = (await request(app).get(`/api/products/store/${s1.user._id}`)).body;
  assert.equal(store.products.length, 1);
  assert.equal(store.owner.email, undefined);

  const address = { fullName: "Buyer One", phone: "0555000000", address: "1 rue X", city: "Khemis Miliana", state: "Aïn Defla" };
  assert.equal((await buyer.agent.post("/api/orders/checkout").send({ type: "product", items: [{ productId: b._id, qty: 2 }], shippingAddress: address, provider: "cod" })).status, 400);

  const co = await buyer.agent.post("/api/orders/checkout").send({
    type: "product",
    items: [{ productId: a._id, qty: 2 }, { productId: b._id, qty: 1 }],
    shippingAddress: address,
    provider: "cod",
  });
  assert.equal(co.status, 201, JSON.stringify(co.body));
  assert.equal(co.body.orderIds.length, 2);
  assert.match(co.body.redirectUrl, /status=success/);

  const orders = (await buyer.agent.get("/api/orders?role=buyer")).body;
  assert.equal(orders.length, 2);
  const o1 = orders.find((o) => o.sellerId === s1.user._id);
  assert.equal(o1.price, 8500);
  assert.equal(o1.paymentStatus, "cod_pending");
  assert.equal((await Product.findById(a._id)).stock, 3);
  assert.equal((await Product.findById(b._id)).stock, 0);

  assert.equal((await s1.agent.post(`/api/orders/${o1._id}/deliver`).send({})).status, 200);
  const done = await buyer.agent.post(`/api/orders/${o1._id}/complete`);
  assert.equal(done.body.paymentStatus, "cod_collected");
  // COD money is collected by the seller directly: no wallet credit, and the platform fee
  // (10 % of 8500) is owed from the wallet (see tests/returns.test.js)
  assert.equal((await User.findById(s1.user._id)).balance, -850);

  // buyer can cancel the other COD order before shipping → stock restored
  const o2 = orders.find((o) => o.sellerId === s2.user._id);
  assert.equal((await buyer.agent.post(`/api/orders/${o2._id}/cancel`)).status, 200);
  assert.equal((await Product.findById(b._id)).stock, 1);

  assert.equal((await buyer.agent.post("/api/reviews").send({ gigId: a._id, star: 5, desc: "Lovely bag" })).status, 201);
  assert.equal((await request(app).get(`/api/products/single/${a._id}`)).body.starNumber, 1);
});

test("messaging: conversations, unread counters, privacy", async () => {
  const a = await newUser();
  const b = await newUser({ seller: true });
  const c = await newUser();
  const m = await a.agent.post("/api/messages").send({ to: b.user._id, desc: "Hello, are you available?" });
  assert.equal(m.status, 201);
  const convs = (await b.agent.get("/api/conversations")).body;
  assert.equal(convs.length, 1);
  assert.equal(convs[0].unreadCount, 1);
  assert.equal(convs[0].otherUser._id, a.user._id);
  const id = convs[0].id;
  assert.equal((await c.agent.get(`/api/messages/${id}`)).status, 404);
  assert.equal((await c.agent.post("/api/messages").send({ conversationId: id, desc: "intrude" })).status, 404);
  assert.equal((await b.agent.post("/api/messages").send({ conversationId: id, desc: "Yes!", attachments: [await uploadFile(b.agent, { folder: "messages", name: "cv.pdf" })] })).status, 201);
  const msgs = (await a.agent.get(`/api/messages/${id}`)).body;
  assert.equal(msgs.length, 2);
  assert.equal(msgs[1].attachments[0].fileName, "cv.pdf");
  assert.equal((await b.agent.put(`/api/conversations/${id}`)).body.unreadCount, 0);
  assert.equal((await a.agent.get("/api/conversations/unread")).body.total, 1);
  assert.equal((await a.agent.post("/api/messages").send({ to: b.user._id, desc: "" })).status, 400);
  // starting again with the same user reuses the conversation
  assert.equal((await a.agent.post("/api/conversations").send({ to: b.user._id })).body.id, id);
});

test("notifications, news, contact, admin moderation", async () => {
  const admin = await newUser({ admin: true });
  const user = await newUser();

  assert.equal((await user.agent.post("/api/news").send({ title: "Hello", content: "Platform launch!" })).status, 403);
  const news = await admin.agent.post("/api/news").send({ title: "We are live", content: "FreelySlah is now open in Algeria.", notifyUsers: true });
  assert.equal(news.status, 201);
  assert.equal((await request(app).get("/api/news")).body.length, 1);
  await new Promise((r) => setTimeout(r, 100));
  const notes = (await user.agent.get("/api/notifications")).body;
  assert.ok(notes.unread >= 1);
  await user.agent.put("/api/notifications/read-all");
  assert.equal((await user.agent.get("/api/notifications")).body.unread, 0);

  assert.equal((await request(app).post("/api/contact").send({ name: "A", email: "bad", message: "x" })).status, 400);
  assert.equal((await request(app).post("/api/contact").send({ name: "Ali", email: "ali@test.dz", message: "I need help with my order." })).status, 201);
  assert.equal((await user.agent.get("/api/contact")).status, 403);
  assert.equal((await admin.agent.get("/api/contact")).body.length, 1);

  const stats = (await admin.agent.get("/api/admin/stats")).body;
  assert.ok(stats.users >= 1);
  const created = await admin.agent.post("/api/admin/users").send({ fname: "New", lname: "User", email: "new@test.dz", password: "a sturdy passphrase" });
  assert.equal(created.status, 201);
  const susp = await admin.agent.put(`/api/admin/users/${created.body._id}`).send({ isSuspended: true, suspendedReason: "spam" });
  assert.equal(susp.body.isSuspended, true);
  assert.equal((await request(app).post("/api/auth/login").send({ email: "new@test.dz", password: "a sturdy passphrase" })).status, 403);
  assert.equal((await admin.agent.put(`/api/admin/users/${admin.user._id}`).send({ isSuspended: true })).status, 400);
  assert.equal((await admin.agent.delete(`/api/admin/users/${created.body._id}`)).status, 200);
});

test("uploads are stored and type-checked", async () => {
  const u = await newUser();
  const ok = await u.agent.post("/api/uploads?folder=avatars").attach("file", PNG, { filename: "me.png", contentType: "image/png" });
  assert.equal(ok.status, 201, JSON.stringify(ok.body));
  assert.match(ok.body.url, /\/uploads\/avatars\/.*me\.png$/);
  const served = await request(app).get(new URL(ok.body.url).pathname);
  assert.equal(served.status, 200);
  const bad = await u.agent.post("/api/uploads").attach("file", Buffer.from("MZ"), { filename: "virus.exe", contentType: "application/x-msdownload" });
  assert.equal(bad.status, 415);
  assert.equal((await request(app).post("/api/uploads").attach("file", Buffer.from("x"), { filename: "a.txt", contentType: "text/plain" })).status, 401);
});

test("saved projects and mode switch", async () => {
  const client = await newUser();
  const f = await newUser();
  const p = (await client.agent.post("/api/projects").send({ title: "Logo", description: "Need a logo for a bakery", category: "Graphics & Design", budgetType: "fixed", fixedPrice: 8000 })).body;
  assert.ok(p._id);
  assert.equal((await f.agent.post(`/api/users/me/saved-projects/${p._id}`)).status, 200);
  assert.equal((await f.agent.get("/api/users/me/saved-projects")).body.length, 1);
  await f.agent.delete(`/api/users/me/saved-projects/${p._id}`);
  assert.equal((await f.agent.get("/api/users/me/saved-projects")).body.length, 0);
  const sw = await f.agent.put("/api/users/me/mode").send({ isSeller: true, freelancerType: "product" });
  assert.equal(sw.body.isSeller, true);
  assert.equal(sw.body.freelancerType, "product");
  assert.equal((await f.agent.post("/api/products").send({ title: "Mug", category: "Other", price: 900 })).status, 201);
});

test("unknown routes and bad ids return JSON errors", async () => {
  const r = await request(app).get("/api/nope");
  assert.equal(r.status, 404);
  assert.ok(r.body.message);
  assert.equal((await request(app).get("/api/gigs/single/not-an-id")).status, 404);
  assert.equal((await request(app).get("/api/projects/single/507f1f77bcf86cd799439011")).status, 404);
});
