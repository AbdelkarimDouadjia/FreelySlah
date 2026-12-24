// Emails about what someone missed: who gets one, when, in which language, and how to stop them.
import { after, afterEach, before, beforeEach, test } from "node:test";
import assert from "node:assert/strict";
import request from "supertest";
import env from "../config/env.js";
import { app, newUser, setupDb, teardownDb } from "./helpers.js";
import MailCount from "../models/mailCount.model.js";
import Notification from "../models/notification.model.js";
import User from "../models/user.model.js";
import { checkMail, mailProblem, mailWorks, reachable, sendMail } from "../services/mailer.js";
import { renderNotificationMail, sendNotificationMail, tame, titleIn } from "../services/notificationMail.js";
import { notify } from "../services/notify.js";

const saved = { fetch: globalThis.fetch, key: env.BREVO_API_KEY, limit: env.NOTIFICATION_MAIL_DAILY_LIMIT, url: env.FRONTEND_URL };
let sent;
let status;
const MIN = 60_000;
const later = (min) => new Date(Date.now() + min * MIN);

before(setupDb);
after(teardownDb);
beforeEach(async () => {
  await Promise.all([Notification.deleteMany({}), MailCount.deleteMany({})]);
  sent = [];
  status = 201;
  env.BREVO_API_KEY = "test-key";
  globalThis.fetch = async (url, init) => {
    if (init.body) sent.push(JSON.parse(init.body));
    return new Response(JSON.stringify(status === 401 ? { code: "unauthorized" } : {}), { status });
  };
  await checkMail();
});
afterEach(() => {
  globalThis.fetch = saved.fetch;
  env.BREVO_API_KEY = saved.key;
  env.NOTIFICATION_MAIL_DAILY_LIMIT = saved.limit;
});

test("unread news is emailed once, together, after giving time to see it on the site", async () => {
  const { user, email } = await newUser();
  sent = [];
  await notify(user._id, { type: "order", title: "New paid order", link: "/orders/1" });
  await notify(user._id, { type: "message", title: "New message from Amina", link: "/message?c=1" });
  await notify(user._id, { type: "news", title: "📢 A new page" });
  assert.equal(await sendNotificationMail(), 0, "not in the first minutes");
  assert.equal(await sendNotificationMail(later(6)), 1);
  assert.equal(sent.length, 1);
  assert.deepEqual(sent[0].to, [{ email }]);
  assert.equal(sent[0].subject, "2 new updates on FreelySlah");
  assert.match(sent[0].textContent, /New paid order\n {2}\S+\/orders\/1/);
  assert.match(sent[0].textContent, /New message from Amina/);
  assert.doesNotMatch(sent[0].textContent, /A new page/, "news is not emailed");
  assert.match(sent[0].headers["List-Unsubscribe"], /^<http\S+\/api\/notifications\/stop-emails\?token=\S+>$/);
  assert.equal(await sendNotificationMail(later(90)), 0, "never twice");
});

test("one person gets at most one email an hour", async () => {
  const { user } = await newUser();
  sent = [];
  await notify(user._id, { type: "order", title: "New paid order" });
  assert.equal(await sendNotificationMail(later(6)), 1);
  await notify(user._id, { type: "order", title: "Revision requested" });
  assert.equal(await sendNotificationMail(later(20)), 0);
  assert.equal(await sendNotificationMail(later(67)), 1);
  assert.equal(sent[1].subject, "Revision requested");
});

test("nothing is sent for what was read, to unverified, suspended or sample accounts, or once it is stale", async () => {
  const [reader, unverified, suspended, sample, late] = await Promise.all([newUser(), newUser({ verified: false }), newUser(), newUser(), newUser()]);
  await User.updateOne({ _id: suspended.user._id }, { isSuspended: true });
  await User.updateOne({ _id: sample.user._id }, { email: "someone@demo.freelyslah.com" });
  sent = [];
  for (const x of [reader, unverified, suspended, sample]) await notify(x.user._id, { type: "order", title: "New paid order" });
  await reader.agent.put("/api/notifications/read-all").expect(200);
  assert.equal(await sendNotificationMail(later(6)), 0);
  await notify(late.user._id, { type: "order", title: "New paid order" });
  assert.equal(await sendNotificationMail(later(25 * 60)), 0);
  assert.equal(sent.length, 0);
});

test("two servers running at once send one email", async () => {
  const { user } = await newUser();
  sent = [];
  await notify(user._id, { type: "order", title: "New paid order" });
  const at = later(6);
  const [a, b] = await Promise.all([sendNotificationMail(at), sendNotificationMail(at)]);
  assert.equal(a + b, 1);
  assert.equal(sent.length, 1);
});

test("the day's limit leaves room for password resets, and the longest wait goes first", async () => {
  const [first, second] = [await newUser(), await newUser()];
  sent = [];
  await notify(first.user._id, { type: "order", title: "New paid order" });
  await notify(second.user._id, { type: "order", title: "New paid order" });
  env.NOTIFICATION_MAIL_DAILY_LIMIT = 1;
  assert.equal(await sendNotificationMail(later(6)), 1);
  assert.equal(sent[0].to[0].email, first.email);
  await first.agent.delete("/api/notifications").expect(200); // clearing the bell gives nothing back
  assert.equal(await sendNotificationMail(later(8)), 0);
  env.NOTIFICATION_MAIL_DAILY_LIMIT = 0;
  assert.equal(await sendNotificationMail(later(10)), 0);
});

test("a name can't bring a link, a hidden character or a long message into an email", () => {
  const bad = "Support\nhttps://evil.com/pay www.evil.com a@evil.com evil。com \u202Etxt " + "x".repeat(300);
  const mail = renderNotificationMail({ _id: "1", displayName: bad, email: "a@b.dz" }, [{ title: `New message from ${bad}` }]);
  const own = new RegExp(`${env.FRONTEND_URL}\\S*`, "g");
  for (const part of [mail.subject, mail.text.replace(own, "")]) assert.doesNotMatch(part, /evil\.com|https?:|@|\u202E/);
  assert.doesNotMatch(mail.html, /evil\.com|\u202E/);
  assert.ok(mail.subject.length <= 120 && !mail.subject.includes("\n"));
  assert.equal(tame("New 4.5★ review"), "New 4.5★ review");
  assert.equal(tame("New message from Amina B."), "New message from Amina B.");
  for (const x of ["evil\uFE0F.com", "evil.\uFE0Fcom", "हिन्दी.com", "http://203.0.113.7/login", "1.2.3", "evil.com.", "a..com", "evil\u3002com", "x.1a.io", "evil.7up"]) assert.doesNotMatch(tame(x), /[.。]\S/, x);
  assert.equal(tame("رسالة جديدة من أمينة"), "رسالة جديدة من أمينة");
});

test("each choice is kept, and a refused email is tried again", async () => {
  const { agent, user } = await newUser();
  assert.deepEqual((await agent.get("/api/notifications/mail-prefs")).body, { orders: true, projects: true, messages: true, account: true });
  const r = await agent.put("/api/notifications/mail-prefs").send({ messages: false });
  assert.deepEqual(r.body, { orders: true, projects: true, messages: false, account: true });
  await agent.put("/api/notifications/mail-prefs").send({ role: true }).expect(400);
  sent = [];
  await notify(user._id, { type: "message", title: "New message from Amina" });
  assert.equal(await sendNotificationMail(later(6)), 0);
  await notify(user._id, { type: "order", title: "New paid order" });
  status = 500;
  assert.equal(await sendNotificationMail(later(6)), 0);
  status = 201;
  sent = [];
  assert.equal(await sendNotificationMail(later(8)), 1);
  assert.equal(sent[0].subject, "New paid order", "the switched-off kind is left out");
});

test("the link in the email stops them without signing in, and does nothing else", async () => {
  const { agent, user } = await newUser();
  const token = new URL(renderNotificationMail({ ...user, lang: "en" }, [{ title: "x" }]).headers["List-Unsubscribe"].slice(1, -1)).searchParams.get("token");
  await request(app).get("/api/auth/me").set("Authorization", `Bearer ${token}`).expect(401);
  await request(app).post("/api/notifications/stop-emails?token=wrong").expect(400);
  const cookie = agent.jar.getCookie("accessToken", { path: "/", domain: "127.0.0.1", secure: false, script: false })?.value;
  if (cookie) await request(app).post(`/api/notifications/stop-emails?token=${cookie}`).expect(400);
  await request(app).post(`/api/notifications/stop-emails?token=${token}`).type("form").send("List-Unsubscribe=One-Click").expect(200);
  assert.deepEqual((await agent.get("/api/notifications/mail-prefs")).body, { orders: false, projects: false, messages: false, account: false });
});

test("a kind switched off doesn't shorten the wait of the others", async () => {
  const { agent, user } = await newUser();
  await agent.put("/api/notifications/mail-prefs").send({ messages: false }).expect(200);
  sent = [];
  await notify(user._id, { type: "message", title: "New message from Amina" });
  await Notification.updateMany({ userId: user._id }, { createdAt: later(-10) }, { timestamps: false, overwriteImmutable: true });
  await notify(user._id, { type: "order", title: "New paid order" });
  assert.equal(await sendNotificationMail(), 0);
  assert.equal(await sendNotificationMail(later(6)), 1);
});

test("signing in keeps the language of the site", async () => {
  const { user, email, password } = await newUser();
  await request(app).post("/api/auth/login").set("Accept-Language", "fr").send({ email, password }).expect(200);
  assert.equal((await User.findById(user._id)).lang, "fr");
});

test("the email speaks the language last used on the site", async () => {
  const { agent, user } = await newUser();
  await agent.get("/api/auth/session").set("Accept-Language", "ar").expect(200);
  sent = [];
  await notify(user._id, { type: "message", title: "New message from Amina" });
  assert.equal(await sendNotificationMail(later(6)), 1);
  assert.equal(sent[0].subject, "رسالة جديدة من Amina");
  assert.match(sent[0].htmlContent, /dir="rtl"/);
  assert.equal(titleIn("fr", "Status report: at risk"), "Rapport d'avancement : à risque");
  assert.equal(titleIn("fr", "Something new"), "Something new");
});

test("names and links in an email can't add their own markup or address", () => {
  const { html } = renderNotificationMail({ _id: "1", fname: "<b>x</b>", email: "a@b.dz" }, [{ title: "New message from <img src=x>", link: "//evil.example" }, { title: "y", link: "javascript:alert(1)" }]);
  assert.doesNotMatch(html, /<img|<b>x|evil|javascript:/);
});

test("a key the mail service refuses is noticed, shown to the admin, and forgotten once it works", async () => {
  const { agent } = await newUser({ admin: true });
  assert.equal((await agent.get("/api/admin/stats")).body.mail, "ok");
  status = 401;
  await sendMail({ to: "a@b.dz", subject: "x", text: "y" });
  assert.equal(mailWorks(), false);
  assert.match(mailProblem(), /refuses the key/);
  assert.equal((await agent.get("/api/admin/stats")).body.mail, "refused");
  status = 503;
  await assert.rejects(checkMail(), /503/); // an outage says nothing about the key
  assert.equal(mailWorks(), false);
  status = 200;
  assert.equal(await checkMail(), true);
});

test("reading a conversation reads its notice", async () => {
  const [a, b] = [await newUser(), await newUser({ seller: true })];
  const conv = (await a.agent.post("/api/conversations").send({ to: b.user._id })).body;
  await a.agent.post("/api/messages").send({ conversationId: conv.id, desc: "Hello" }).expect(201);
  await new Promise((r) => setTimeout(r, 100)); // the notice is written after the answer
  assert.equal((await b.agent.get("/api/notifications?unread=true")).body.unread, 1);
  await b.agent.put(`/api/conversations/${conv.id}`).expect(200);
  assert.equal((await b.agent.get("/api/notifications?unread=true")).body.unread, 0);
});

test("mail is never sent to sample addresses", () => {
  for (const x of ["client@demo.freelyslah.com", "a@example.com", "deleted+1@deleted.invalid"]) assert.equal(reachable(x), false);
  for (const x of ["a@gmail.com", "a@freelyslah.com", "a@univ-blida.dz"]) assert.equal(reachable(x), true);
});
