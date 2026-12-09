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
import env from "../config/env.js";
import { privateRoot, purgeOrphanFiles, uploadRoot } from "../services/storage.js";
import { migratePrivateFiles, restoreMigration } from "../services/fileMigration.js";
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

// ---- Project briefs, legacy public files, canonical attachments ----

const postProject = (agent, files = []) => {
  let r = agent
    .post("/api/projects")
    .field("title", "Brief with confidential plans")
    .field("description", "The attached plans are not for the public.")
    .field("category", "Programming & Tech")
    .field("budgetType", "fixed")
    .field("fixedPrice", "40000");
  for (const f of files) r = r.attach("files", f.buffer, { filename: f.name, contentType: "application/pdf" });
  return r;
};

test("project brief attachments are private: open to freelancers while the project is open, to the team after", async () => {
  const client = await newUser();
  const buyer = await newUser(); // not a freelancer
  const seller = await newUser({ seller: true });
  const hired = await newUser({ seller: true });
  const p = await postProject(client.agent, [{ name: "floor-plan.pdf", buffer: PDF }]);
  assert.equal(p.status, 201, JSON.stringify(p.body));
  const url = p.body.attachments[0].url;
  assert.match(url, /\/api\/files\/[a-f0-9]{24}$/, "stored privately, not under /uploads");
  assert.equal((await StoredFile.findById(url.split("/").pop())).folder, "projects");

  assert.equal((await get(null, url)).status, 401, "anonymous visitors can't open it");
  assert.equal((await get(buyer.agent, url)).status, 404, "nor accounts that aren't freelancers");
  assert.equal((await get(seller.agent, url)).status, 200, "freelancers can, to quote");
  assert.equal((await get(client.agent, url)).status, 200);

  await Project.updateOne({ _id: p.body._id }, { hiredFreelancerId: hired.user._id, status: "in_progress" });
  assert.equal((await get(seller.agent, url)).status, 404, "once staffed, only the team");
  assert.equal((await get(hired.agent, url)).status, 200);

  // removing the attachment detaches it, and the orphan sweep can then remove it
  const kept = await client.agent.put(`/api/projects/${p.body._id}`).field("keepAttachments", "[]");
  assert.equal(kept.status, 200, JSON.stringify(kept.body));
  assert.equal((await get(hired.agent, url)).status, 404);
  assert.equal((await StoredFile.findById(url.split("/").pop())).bindings.length, 0);
});

test("legacy brief files in the public projects folder are refused at once, then migrated, audited, rerun safely and restorable", async () => {
  const client = await newUser();
  const seller = await newUser({ seller: true });
  const p = await postProject(client.agent);
  const dir = path.join(uploadRoot(), "projects");
  await fs.mkdir(dir, { recursive: true });
  const name = `${Date.now()}-0123456789ab-contract.pdf`;
  await fs.writeFile(path.join(dir, name), PDF);
  const legacyUrl = `${env.API_PUBLIC_URL}/uploads/projects/${name}`;
  const bytes = Buffer.from("%PDF-1.4\n% bytes kept inside an old project document\n%%EOF\n");
  await Project.collection.updateOne(
    { _id: new Project.base.Types.ObjectId(p.body._id) },
    {
      $set: {
        attachments: [
          { _id: new Project.base.Types.ObjectId(), fileName: "contract.pdf", fileType: "application/pdf", url: legacyUrl, size: PDF.length },
          { _id: new Project.base.Types.ObjectId(), fileName: "old-spec.pdf", fileType: "application/pdf", url: "", size: bytes.length, fileData: bytes },
        ],
      },
    }
  );
  // the public URL is dead before any migration
  assert.equal((await request(app).get(`/uploads/projects/${name}`)).status, 404);

  const dry = await migratePrivateFiles({ apply: false });
  assert.ok(dry.moved >= 2);
  assert.equal((await Project.findById(p.body._id)).attachments[0].url, legacyUrl, "a dry run changes nothing");

  // a run that "crashed" after copying one file but before saving the project: the copy exists
  const half = await migratePrivateFiles({ apply: true, removePublicCopies: false });
  await Project.collection.updateOne({ _id: new Project.base.Types.ObjectId(p.body._id) }, { $set: { "attachments.0.url": legacyUrl } });
  const copies = await StoredFile.countDocuments({ legacyUrl });
  assert.equal(copies, 1);

  const r = await migratePrivateFiles({ apply: true });
  assert.equal(await StoredFile.countDocuments({ legacyUrl }), 1, "the rerun reused the copy instead of making another");
  assert.ok(r.reused >= 1);
  const after = await Project.findById(p.body._id).select("+attachments.fileData");
  const [contract, spec] = after.attachments;
  assert.match(contract.url, /\/api\/files\/[a-f0-9]{24}$/);
  assert.match(spec.url, /\/api\/files\/[a-f0-9]{24}$/);
  assert.ok(!spec.fileData?.length, "bytes moved out of the document");
  const opened = await get(seller.agent, spec.url);
  assert.equal(opened.status, 200);
  assert.equal(Buffer.compare(opened.body, bytes), 0);

  // the public copy went to quarantine inside private storage, recorded in the manifest
  await assert.rejects(fs.access(path.join(dir, name)));
  await fs.access(path.join(r.quarantine, "projects", name));
  assert.ok(r.quarantine.startsWith(privateRoot()));
  const manifest = JSON.parse(await fs.readFile(r.manifest, "utf8"));
  assert.ok(manifest.finishedAt);
  assert.ok(manifest.entries.some((e) => e.oldUrl === legacyUrl && e.newUrl === contract.url && e.docId === p.body._id && /^[a-f0-9]{64}$/.test(e.sha256)));
  assert.equal(manifest.quarantined.length, 1);
  assert.equal((await migratePrivateFiles({ apply: true })).moved, 0, "nothing left to move");

  // undo the first complete run: files and references come back, the private copies go
  const undo = await restoreMigration(half.runId, { apply: true });
  assert.deepEqual(undo.problems, []);
  const back = await Project.findById(p.body._id).select("+attachments.fileData");
  assert.equal(back.attachments[1].url, "");
  assert.equal(Buffer.compare(back.attachments[1].fileData, bytes), 0, "the old bytes are back");
  const undo2 = await restoreMigration(r.runId, { apply: true });
  assert.deepEqual(undo2.problems, []);
  assert.equal((await Project.findById(p.body._id)).attachments[0].url, legacyUrl);
  await fs.access(path.join(dir, name)); // back in place (and still refused publicly)
  assert.equal(await StoredFile.countDocuments({ legacyUrl, deletedAt: null }), 0);
  await assert.rejects(restoreMigration("../../etc"), /Invalid run id/);
});

test("attachment URLs are rebuilt by the server: other origins, duplicates and files uploaded for something else are refused", async () => {
  const a = await newUser();
  const b = await newUser();
  const f = await uploadFile(a.agent, { folder: "messages", name: "plan.pdf" });
  const id = f.id;
  const send = (attachments) => a.agent.post("/api/messages").send({ to: b.user._id, desc: "see attached", attachments });

  // the same id on another site is not ours
  assert.equal((await send([{ url: `https://evil.example/api/files/${id}` }])).status, 400);
  assert.equal((await send([{ url: `${env.API_PUBLIC_URL}/api/files/${id}/../../x` }])).status, 400);
  // ours with a query or fragment is accepted and stored canonical; a duplicate only once; the
  // client's name and size are ignored
  const ok = await send([
    { url: `${env.API_PUBLIC_URL}/api/files/${id}#page=2`, fileName: "renamed-by-client.exe", size: 1 },
    { url: `${env.API_PUBLIC_URL}/api/files/${id}?x=1`, fileName: "again.pdf" },
  ]);
  assert.equal(ok.status, 201, JSON.stringify(ok.body));
  assert.equal(ok.body.attachments.length, 1);
  assert.equal(ok.body.attachments[0].url, `${env.API_PUBLIC_URL}/api/files/${id}`);
  assert.equal(ok.body.attachments[0].fileName, "plan.pdf", "metadata comes from the stored record");
  assert.equal(ok.body.attachments[0].size, PDF.length);

  // categories: a credential document can't go into a chat, a chat upload can't be a credential
  const cred = await uploadFile(a.agent, { folder: "credentials", name: "licence.pdf" });
  assert.equal((await send([cred])).status, 400);
  const asCredential = await a.agent.post("/api/users/me/credentials").send({ kind: "diploma", title: "Diploma", issuer: "School", documentUrl: f.url });
  assert.equal(asCredential.status, 400, JSON.stringify(asCredential.body));
  const avatarish = await uploadFile(a.agent, { folder: "proposals", name: "p.pdf" });
  assert.equal((await send([avatarish])).status, 400, "a proposal upload is not a message upload");
});

test("attaching races the orphan sweep: a file is either attached and kept, or refused and removed, never both", async () => {
  const a = await newUser();
  const b = await newUser();
  for (let i = 0; i < 6; i++) {
    const f = await uploadFile(a.agent, { folder: "messages", name: `race-${i}.pdf` });
    await StoredFile.updateOne({ _id: f.id }, { $set: { createdAt: new Date(Date.now() - 48 * 3600_000) } }, { timestamps: false });
    const [sent] = await Promise.all([a.agent.post("/api/messages").send({ to: b.user._id, desc: "race", attachments: [f] }), purgeOrphanFiles()]);
    const rec = await StoredFile.findById(f.id);
    if (sent.status === 201) {
      assert.equal(rec.deletedAt, null, `attached file ${i} must survive`);
      assert.equal((await get(b.agent, f.url)).status, 200);
    } else {
      assert.ok([400, 409].includes(sent.status), `${sent.status} ${JSON.stringify(sent.body)}`);
      assert.ok(rec.deletedAt, `refused file ${i} was swept`);
      assert.equal(await Message.countDocuments({ "attachments.url": f.url }), 0, "no message points at a removed file");
    }
  }
});

// A minimal zip writer (stored, no compression) for the inspection tests
const zip = (entries, { encrypt = false, fakeSize } = {}) => {
  const locals = [];
  const centrals = [];
  let offset = 0;
  for (const [name, data] of entries) {
    const n = Buffer.from(name);
    const d = Buffer.from(data);
    const lh = Buffer.alloc(30);
    lh.writeUInt32LE(0x04034b50, 0);
    lh.writeUInt16LE(20, 4);
    lh.writeUInt16LE(encrypt ? 1 : 0, 6);
    lh.writeUInt32LE(d.length, 18);
    lh.writeUInt32LE(fakeSize ?? d.length, 22);
    lh.writeUInt16LE(n.length, 26);
    const ch = Buffer.alloc(46);
    ch.writeUInt32LE(0x02014b50, 0);
    ch.writeUInt16LE(20, 4);
    ch.writeUInt16LE(20, 6);
    ch.writeUInt16LE(encrypt ? 1 : 0, 8);
    ch.writeUInt32LE(d.length, 20);
    ch.writeUInt32LE(fakeSize ?? d.length, 24);
    ch.writeUInt16LE(n.length, 28);
    ch.writeUInt32LE(offset, 42);
    locals.push(lh, n, d);
    centrals.push(ch, n);
    offset += 30 + n.length + d.length;
  }
  const cd = Buffer.concat(centrals);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(entries.length, 8);
  end.writeUInt16LE(entries.length, 10);
  end.writeUInt32LE(cd.length, 12);
  end.writeUInt32LE(offset, 16);
  return Buffer.concat([...locals, cd, end]);
};

test("risky contents are refused: executables in zips, unsafe paths, bombs, encrypted archives, macros, scripted PDFs, RAR/7z", async () => {
  const u = await newUser();
  const up = (buffer, filename, contentType, folder = "deliveries") => u.agent.post(`/api/uploads?folder=${folder}`).attach("file", buffer, { filename, contentType });
  const ZIP = "application/zip";
  const DOCX = "application/vnd.openxmlformats-officedocument.wordprocessingml.document";

  assert.equal((await up(zip([["logo/final.png", "x"], ["notes.txt", "hello"]]), "work.zip", ZIP)).status, 201, "an ordinary zip is fine");
  assert.equal((await up(zip([["setup.exe", "MZ"]]), "work.zip", ZIP)).status, 415);
  assert.equal((await up(zip([["docs/Invoice.PDF.js", "x"]]), "work.zip", ZIP)).status, 415);
  assert.equal((await up(zip([["report.docm", "x"]]), "work.zip", ZIP)).status, 415, "macro-enabled documents inside");
  assert.equal((await up(zip([["inner.zip", "x"]]), "work.zip", ZIP)).status, 415, "nested archives can't be checked");
  assert.equal((await up(zip([["../../etc/cron.d/x", "x"]]), "work.zip", ZIP)).status, 415, "path traversal");
  assert.equal((await up(zip([["a.txt", "x"]], { encrypt: true }), "work.zip", ZIP)).status, 415, "encrypted");
  assert.equal((await up(zip([["a.txt", "x"]], { fakeSize: 0x7fffffff }), "work.zip", ZIP)).status, 415, "zip bomb");
  assert.equal((await up(Buffer.concat([Buffer.from("PK\x03\x04"), Buffer.alloc(40)]), "work.zip", ZIP)).status, 415, "damaged");

  assert.equal((await up(zip([["word/document.xml", "<w/>"]]), "cv.docx", DOCX)).status, 201);
  assert.equal((await up(zip([["word/document.xml", "<w/>"], ["word/vbaProject.bin", "x"]]), "cv.docx", DOCX)).status, 415, "macros in a .docx");
  const ole = Buffer.concat([Buffer.from([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1]), Buffer.alloc(100), Buffer.from("_VBA_PROJECT", "utf16le")]);
  assert.equal((await up(ole, "old.doc", "application/msword")).status, 415, "macros in a legacy .doc");

  assert.equal((await up(Buffer.from("%PDF-1.4\n1 0 obj << /OpenAction << /S /JavaScript /JS (app.alert(1)) >> >>\n%%EOF"), "a.pdf", "application/pdf")).status, 415);
  assert.equal((await up(Buffer.from("%PDF-1.4\n1 0 obj << /OpenAction << /S /#4Caunch /F (cmd.exe) >> >>\n%%EOF"), "a.pdf", "application/pdf")).status, 415, "hex-escaped /Launch");
  assert.equal((await up(Buffer.from("%PDF-1.4\n<< /Type /Catalog /Metadata (JSON export) >>\n%%EOF"), "a.pdf", "application/pdf")).status, 201);

  assert.equal((await up(Buffer.from("Rar!\x1a\x07\x01\x00"), "work.rar", "application/vnd.rar")).status, 415, "RAR can't be listed");
  assert.equal((await up(Buffer.from([0x37, 0x7a, 0xbc, 0xaf, 0x27, 0x1c, 0, 4]), "work.7z", "application/x-7z-compressed")).status, 415);
  // credentials: a PDF or a picture only
  assert.equal((await up(zip([["a.txt", "x"]]), "licence.zip", ZIP, "credentials")).status, 415);
  assert.equal((await up(PDF, "licence.pdf", "application/pdf", "credentials")).status, 201);
});

test("while a backup runs, erased files keep their bytes until the next sweep; a stale lock is ignored", async () => {
  const { backupLockPath, deletePrivate } = await import("../services/storage.js");
  const u = await newUser();
  const f = await uploadFile(u.agent, { folder: "misc", name: "keep-during-backup.pdf" });
  const rec = await StoredFile.findById(f.id);
  const bytes = path.resolve(privateRoot(), rec.key);
  await fs.mkdir(privateRoot(), { recursive: true });
  await fs.writeFile(backupLockPath(), "test");
  try {
    await deletePrivate(rec);
    await fs.access(bytes); // still there for the archive
    const after = await StoredFile.findById(f.id);
    assert.ok(after.deletedAt && after.pendingErase);
    assert.equal((await get(u.agent, f.url)).status, 404, "but already gone for users");
    assert.equal(await purgeOrphanFiles(), 0, "the sweep waits for the backup");
    await fs.access(bytes);
  } finally {
    await fs.rm(backupLockPath(), { force: true });
  }
  await purgeOrphanFiles();
  await assert.rejects(fs.access(bytes), "erased once the backup is over");
  assert.equal((await StoredFile.findById(f.id)).pendingErase, false);

  // a lock left by a crashed backup stops counting after a few hours
  const g = await uploadFile(u.agent, { folder: "misc", name: "stale-lock.pdf" });
  const grec = await StoredFile.findById(g.id);
  await fs.writeFile(backupLockPath(), "old");
  const old = new Date(Date.now() - 7 * 3600_000);
  await fs.utimes(backupLockPath(), old, old);
  try {
    await deletePrivate(grec);
    await assert.rejects(fs.access(path.resolve(privateRoot(), grec.key)));
  } finally {
    await fs.rm(backupLockPath(), { force: true });
  }
});
