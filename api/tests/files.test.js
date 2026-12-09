// Private files: who can read them, at download time, and what can't be uploaded at all.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import path from "node:path";
import request from "supertest";
import { app, setupDb, teardownDb, newUser, uploadFile, PDF, PNG } from "./helpers.js";
import Project from "../models/project.model.js";
import Message from "../models/message.model.js";
import Order from "../models/order.model.js";
import StoredFile from "../models/storedFile.model.js";
import AdminAudit from "../models/adminAudit.model.js";
import User from "../models/user.model.js";
import { signLink } from "../services/fileAccess.js";
import { privateRoot, purgeOrphanFiles, uploadRoot } from "../services/storage.js";
import { migratePrivateFiles } from "../services/fileMigration.js";
import { deleteAccount } from "../services/accounts.js";

before(setupDb);
after(teardownDb);

const pathOf = (url) => new URL(url).pathname + new URL(url).search;
const get = (agent, url) => (agent || request(app)).get(pathOf(url));

test("private uploads get an access-checked URL; anonymous and unrelated users are refused", async () => {
  const owner = await newUser();
  const other = await newUser();
  const f = await uploadFile(owner.agent, { folder: "misc", name: "id-card.pdf" });
  assert.match(f.url, /\/api\/files\/[a-f0-9]{24}$/);

  const mine = await get(owner.agent, f.url);
  assert.equal(mine.status, 200);
  assert.equal(Buffer.compare(mine.body, PDF), 0);
  assert.equal(mine.headers["x-content-type-options"], "nosniff");
  assert.match(mine.headers["content-disposition"], /^attachment; filename="id-card.pdf"/);
  assert.match(mine.headers["content-security-policy"], /sandbox/);
  assert.match(mine.headers["cache-control"], /no-store/);

  assert.equal((await get(null, f.url)).status, 401);
  assert.equal((await get(other.agent, f.url)).status, 404, "not yours looks the same as missing");
  assert.equal((await other.agent.get(`/api/files/${f.id}/link`)).status, 404);
  assert.equal((await other.agent.get(`/api/files/${f.id}/meta`)).status, 404);
  assert.equal((await owner.agent.get("/api/files/not-an-id")).status, 404);

  // the bytes are not under the public folder, and not reachable through /uploads
  const rec = await StoredFile.findById(f.id);
  assert.ok(path.resolve(privateRoot(), rec.key).startsWith(privateRoot()));
  assert.equal((await request(app).get(`/uploads/${rec.key}`)).status, 404);
});

test("files written to a private folder of the old public directory are no longer served", async () => {
  const dir = path.join(uploadRoot(), "messages");
  await fs.mkdir(dir, { recursive: true });
  await fs.writeFile(path.join(dir, "legacy.pdf"), PDF);
  assert.equal((await request(app).get("/uploads/messages/legacy.pdf")).status, 404);
  assert.equal((await request(app).get("/uploads/credentials/legacy.pdf")).status, 404);
  assert.equal((await request(app).get("/uploads/misc/legacy.pdf")).status, 404);
  // public assets still are, with safe headers
  const u = await newUser();
  const pub = await uploadFile(u.agent, { folder: "avatars", name: "me.png", buffer: PNG, type: "image/png" });
  const served = await request(app).get(new URL(pub.url).pathname);
  assert.equal(served.status, 200);
  assert.equal(served.headers["x-content-type-options"], "nosniff");
  assert.match(served.headers["content-security-policy"], /sandbox/);
});

test("uploads must be what they claim: disguised executables, scripts in SVG and mismatched types are refused", async () => {
  const u = await newUser();
  const up = (folder, buffer, filename, contentType) => u.agent.post(`/api/uploads?folder=${folder}`).attach("file", buffer, { filename, contentType });
  assert.equal((await up("misc", Buffer.from("MZ\x90\x00 this is a PE file"), "invoice.pdf", "application/pdf")).status, 415);
  assert.equal((await up("misc", Buffer.from("\x7fELF\x02\x01"), "notes.txt", "text/plain")).status, 415);
  assert.equal((await up("misc", Buffer.from("#!/bin/sh\nrm -rf /"), "notes.txt", "text/plain")).status, 415);
  assert.equal((await up("avatars", Buffer.from('<svg onload="alert(1)"/>'), "a.svg", "image/svg+xml")).status, 415);
  assert.equal((await up("avatars", PDF, "photo.png", "image/png")).status, 415, "PDF bytes labelled PNG");
  assert.equal((await up("avatars", PDF, "cv.pdf", "application/pdf")).status, 415, "an avatar must be a picture");
  assert.equal((await up("misc", Buffer.from([0xff, 0xfe, 0x00, 0x41]), "data.csv", "text/csv")).status, 415, "binary labelled text");
  // the filename can't escape the folder or carry a path
  const ok = await uploadFile(u.agent, { folder: "misc", name: "../../etc/passwd.pdf" });
  assert.equal(ok.fileName, "passwd.pdf");
});

test("attaching: only your own uploads, never outside or public links, in private places", async () => {
  const a = await newUser();
  const b = await newUser();
  const aFile = await uploadFile(a.agent, { folder: "messages", name: "a.pdf" });
  const send = (who, attachments) => who.agent.post("/api/messages").send({ to: (who === a ? b : a).user._id, desc: "hi", attachments });
  assert.equal((await send(b, [aFile])).status, 403, "someone else's upload");
  assert.equal((await send(b, [{ fileName: "x.pdf", url: "https://evil.example.com/x.pdf" }])).status, 400);
  assert.equal((await send(b, [{ fileName: "x.png", url: "http://localhost:8800/uploads/avatars/x.png" }])).status, 400);
  // and b still can't read a's file
  assert.equal((await get(b.agent, aFile.url)).status, 404);
});

test("messages: both participants can open the attachment, a third person and anonymous can't; admin reads are audited", async () => {
  const a = await newUser();
  const b = await newUser();
  const c = await newUser();
  const admin = await newUser({ admin: true });
  const f = await uploadFile(a.agent, { folder: "messages", name: "contract.pdf" });
  const sent = await a.agent.post("/api/messages").send({ to: b.user._id, desc: "Signed copy", attachments: [f] });
  assert.equal(sent.status, 201, JSON.stringify(sent.body));
  assert.equal((await get(b.agent, f.url)).status, 200);
  assert.equal((await get(c.agent, f.url)).status, 404);
  assert.equal((await get(null, f.url)).status, 401);

  assert.equal((await get(admin.agent, f.url)).status, 200);
  const audit = await AdminAudit.findOne({ actorId: admin.user._id, targetId: f.id });
  assert.ok(audit, "admin file read is in the audit log");
  assert.equal(audit.action, "GET /api/files/:id");
});

test("workspace: current members can read; a removed freelancer loses access to others' files but keeps their own", async () => {
  const client = await newUser();
  const dev = await newUser({ seller: true });
  const outsider = await newUser({ seller: true });
  const p = await client.agent.post("/api/projects").send({
    title: "Private files project",
    description: "Checks who can read workspace files.",
    category: "Programming & Tech",
    budgetType: "fixed",
    fixedPrice: 50000,
  });
  assert.equal(p.status, 201, JSON.stringify(p.body));
  const pid = p.body._id;
  await Project.updateOne({ _id: pid }, { hiredFreelancerId: dev.user._id, status: "in_progress" });

  const spec = await uploadFile(client.agent, { folder: "workspace", name: "confidential-spec.pdf" });
  const doc = await client.agent.post(`/api/workspace/${pid}/documents`).send({ title: "Spec", file: spec });
  assert.equal(doc.status, 201, JSON.stringify(doc.body));
  const devFile = await uploadFile(dev.agent, { folder: "workspace", name: "draft.pdf" });
  const devDoc = await dev.agent.post(`/api/workspace/${pid}/documents`).send({ title: "Draft", file: devFile });
  assert.equal(devDoc.status, 201, JSON.stringify(devDoc.body));

  assert.equal((await get(dev.agent, spec.url)).status, 200);
  assert.equal((await get(client.agent, devFile.url)).status, 200);
  assert.equal((await get(outsider.agent, spec.url)).status, 404);
  // an outsider can't attach someone's workspace file to their own place either
  assert.equal((await outsider.agent.post("/api/messages").send({ to: client.user._id, desc: "x", attachments: [spec] })).status, 403);

  // the freelancer leaves the project
  await Project.updateOne({ _id: pid }, { hiredFreelancerId: null });
  assert.equal((await get(dev.agent, spec.url)).status, 404, "former member");
  assert.equal((await dev.agent.get(`/api/files/${spec.id}/link`)).status, 404);
  assert.equal((await get(dev.agent, devFile.url)).status, 200, "still the uploader");
  assert.equal((await get(client.agent, devFile.url)).status, 200);
});

test("order deliveries and proposals: only the people on them (and the project's supervisor)", async () => {
  const buyer = await newUser();
  const seller = await newUser({ seller: true });
  const stranger = await newUser({ seller: true });
  const supervisor = await newUser({ supervisor: true });
  const p = await buyer.agent.post("/api/projects").send({ title: "Logo design", description: "A logo for a bakery in Blida.", category: "Graphics & Design", budgetType: "fixed", fixedPrice: 9000 });
  await Project.updateOne({ _id: p.body._id }, { "supervisor.userId": supervisor.user._id });
  const { insertedId } = await Order.collection.insertOne({ buyerId: buyer.user._id, sellerId: seller.user._id, projectId: p.body._id, title: "Logo", status: "active" });
  const f = await uploadFile(seller.agent, { folder: "deliveries", name: "logo.pdf" });
  await StoredFile.updateOne({ _id: f.id }, { $push: { bindings: { kind: "order", id: String(insertedId) } } });
  assert.equal((await get(buyer.agent, f.url)).status, 200);
  assert.equal((await get(supervisor.agent, f.url)).status, 200);
  assert.equal((await get(stranger.agent, f.url)).status, 404);

  const cv = await uploadFile(seller.agent, { folder: "proposals", name: "portfolio.pdf" });
  const prop = await seller.agent.post("/api/proposals").send({ projectId: p.body._id, coverLetter: "I design bakery logos every week.", hourlyPrice: 9000, attachments: [cv] });
  assert.equal(prop.status, 201, JSON.stringify(prop.body));
  assert.equal((await get(buyer.agent, cv.url)).status, 200, "the client reads the proposal's files");
  assert.equal((await get(supervisor.agent, cv.url)).status, 200);
  assert.equal((await get(stranger.agent, cv.url)).status, 404, "a competing freelancer can't");
});

test("credential documents: owner and admins only, never on the public profile", async () => {
  const pro = await newUser({ seller: true });
  const other = await newUser();
  const doc = await uploadFile(pro.agent, { folder: "credentials", name: "licence.pdf" });
  const declared = await pro.agent.post("/api/users/me/credentials").send({ kind: "licence", title: "Gas fitter licence", issuer: "Issuing body", documentUrl: doc.url, trades: [] });
  assert.equal(declared.status, 201, JSON.stringify(declared.body));
  assert.equal((await get(other.agent, doc.url)).status, 404);
  const profile = await request(app).get(`/api/users/${pro.user._id}`);
  assert.ok(!JSON.stringify(profile.body).includes(doc.id), "the file id never appears publicly");
  // someone else's document can't be declared as yours
  const theft = await other.agent.post("/api/users/me/credentials").send({ kind: "licence", title: "Stolen licence", issuer: "Issuing body", documentUrl: doc.url });
  assert.equal(theft.status, 403);
  // removing the credential erases the file
  const cid = declared.body[0]._id;
  assert.equal((await pro.agent.delete(`/api/users/me/credentials/${cid}`)).status, 200);
  assert.equal((await get(pro.agent, doc.url)).status, 404);
});

test("signed links: work without a session until they expire; can't be forged or reused for another file", async () => {
  const u = await newUser();
  const f = await uploadFile(u.agent, { folder: "misc", name: "a.pdf" });
  const g = await uploadFile(u.agent, { folder: "misc", name: "b.pdf" });
  const link = (await u.agent.get(`/api/files/${f.id}/link`)).body;
  assert.match(link.url, /\?exp=\d+&u=[a-f0-9]{24}&m=0&sig=/);
  assert.equal((await get(null, link.url)).status, 200);

  const q = new URL(link.url).searchParams;
  const qs = (over) => `?${new URLSearchParams({ ...Object.fromEntries(q), ...over })}`;
  assert.equal((await request(app).get(`/api/files/${g.id}${qs({})}`)).status, 403, "signature is bound to one file");
  const sig = q.get("sig");
  assert.equal((await request(app).get(`/api/files/${f.id}${qs({ sig: `${sig[0] === "A" ? "B" : "A"}${sig.slice(1)}` })}`)).status, 403, "tampered");
  assert.equal((await request(app).get(`/api/files/${f.id}${qs({ exp: String(Number(q.get("exp")) + 3600) })}`)).status, 403, "extended expiry");
  const other = await newUser();
  assert.equal((await request(app).get(`/api/files/${f.id}${qs({ u: other.user._id })}`)).status, 403, "issuer swapped");
  assert.equal((await request(app).get(`/api/files/${f.id}${qs({ m: "1" })}`)).status, 403, "two-factor flag forged");
  const expired = signLink(f.id, { userId: u.user._id }, -10);
  assert.equal((await request(app).get(`/api/files/${f.id}?exp=${expired.exp}&u=${expired.u}&m=0&sig=${expired.sig}`)).status, 403, "expired");
  // links in the old format (no issuer) are refused
  assert.equal((await request(app).get(`/api/files/${f.id}?exp=${q.get("exp")}&sig=${sig}`)).status, 403, "old format");
  // anonymous users can't mint links
  assert.equal((await request(app).get(`/api/files/${f.id}/link`)).status, 401);
});

test("signed links stop working when their issuer loses access, is suspended, deleted or logged out everywhere", async () => {
  const client = await newUser();
  const dev = await newUser({ seller: true });
  const p = await client.agent.post("/api/projects").send({
    title: "Link revocation project",
    description: "Checks that a forwarded link dies with its issuer's access.",
    category: "Programming & Tech",
    budgetType: "fixed",
    fixedPrice: 50000,
  });
  const pid = p.body._id;
  await Project.updateOne({ _id: pid }, { hiredFreelancerId: dev.user._id, status: "in_progress" });
  const spec = await uploadFile(client.agent, { folder: "workspace", name: "spec.pdf" });
  assert.equal((await client.agent.post(`/api/workspace/${pid}/documents`).send({ title: "Spec", file: spec })).status, 201);
  const devLink = async () => (await dev.agent.get(`/api/files/${spec.id}/link`)).body.url;

  // removed from the project: the link they had forwarded dies at once
  let url = await devLink();
  assert.equal((await get(null, url)).status, 200, "forwarded link works while the issuer is a member");
  await Project.updateOne({ _id: pid }, { hiredFreelancerId: null });
  assert.equal((await get(null, url)).status, 403, "removed member");
  await Project.updateOne({ _id: pid }, { hiredFreelancerId: dev.user._id });

  // "log out everywhere" revokes links too
  url = await devLink();
  assert.equal((await dev.agent.post("/api/auth/logout-all")).status, 200);
  assert.equal((await get(null, url)).status, 403, "sessions revoked");
  assert.equal((await dev.agent.post("/api/auth/login").send({ email: dev.email, password: dev.password })).status, 200);

  // suspended
  url = await devLink();
  await User.updateOne({ _id: dev.user._id }, { isSuspended: true });
  assert.equal((await get(null, url)).status, 403, "suspended issuer");
  await User.updateOne({ _id: dev.user._id }, { isSuspended: false });

  // deleted
  url = await devLink();
  await User.updateOne({ _id: dev.user._id }, { deletedAt: new Date() });
  assert.equal((await get(null, url)).status, 403, "deleted issuer");
});

test("identity and qualification documents never get shareable links", async () => {
  const pro = await newUser({ seller: true });
  const doc = await uploadFile(pro.agent, { folder: "credentials", name: "licence.pdf" });
  assert.equal((await pro.agent.get(`/api/files/${doc.id}/link`)).status, 400);
  const forged = signLink(doc.id, { userId: pro.user._id });
  assert.equal((await request(app).get(`/api/files/${doc.id}?exp=${forged.exp}&u=${forged.u}&m=0&sig=${forged.sig}`)).status, 403);
  assert.equal((await get(pro.agent, doc.url)).status, 200, "the owner still opens it in their session");
});

test("housekeeping: unattached uploads are purged; account deletion erases private documents", async () => {
  const u = await newUser();
  const orphan = await uploadFile(u.agent, { folder: "misc", name: "orphan.pdf" });
  assert.ok((await purgeOrphanFiles({ olderThanHours: -1 })) >= 1);
  assert.equal((await get(u.agent, orphan.url)).status, 404);

  const doc = await uploadFile(u.agent, { folder: "credentials", name: "diploma.pdf" });
  await u.agent.post("/api/users/me/credentials").send({ kind: "diploma", title: "BTS diploma", issuer: "Training centre", documentUrl: doc.url });
  const rec = await StoredFile.findById(doc.id);
  await deleteAccount(u.user._id);
  assert.ok((await StoredFile.findById(doc.id)).deletedAt);
  await assert.rejects(fs.access(path.resolve(privateRoot(), rec.key)));
});

test("migration moves old public private-folder files into private storage and rewrites references", async () => {
  const a = await newUser();
  const b = await newUser();
  const c = await newUser();
  const sent = await a.agent.post("/api/messages").send({ to: b.user._id, desc: "old message" });
  const dir = path.join(uploadRoot(), "messages");
  await fs.mkdir(dir, { recursive: true });
  const name = `${Date.now()}-abcdef123456-old-invoice.pdf`;
  await fs.writeFile(path.join(dir, name), PDF);
  const legacyUrl = `http://localhost:8800/uploads/messages/${name}`;
  await Message.updateOne({ _id: sent.body._id }, { attachments: [{ fileName: "old-invoice.pdf", fileType: "application/pdf", url: legacyUrl, size: PDF.length }] });

  const dry = await migratePrivateFiles({ apply: false });
  assert.ok(dry.moved >= 1);
  assert.equal((await Message.findById(sent.body._id)).attachments[0].url, legacyUrl, "dry run changes nothing");

  const r = await migratePrivateFiles({ apply: true });
  assert.ok(r.moved >= 1 && r.removed >= 1);
  const url = (await Message.findById(sent.body._id)).attachments[0].url;
  assert.match(url, /\/api\/files\/[a-f0-9]{24}$/);
  assert.equal((await get(b.agent, url)).status, 200);
  assert.equal((await get(c.agent, url)).status, 404);
  await assert.rejects(fs.access(path.join(dir, name)), "public copy erased");
  // idempotent
  assert.equal((await migratePrivateFiles({ apply: true })).moved, 0);
});
