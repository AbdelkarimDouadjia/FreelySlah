// Uploads outlive the disk: with FILES_IN_DB a wiped container serves the same files again.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import mongoose from "mongoose";
import request from "supertest";
import { app, setupDb, teardownDb, newUser, uploadFile, PDF, PNG } from "./helpers.js";
import StoredFile from "../models/storedFile.model.js";
import env from "../config/env.js";
import { deleteAccount } from "../services/accounts.js";
import PublicFile from "../models/publicFile.model.js";
import { backupLockPath, deletePrivate, privateRoot, purgeOrphanFiles, storeFile, uploadRoot } from "../services/storage.js";

const saved = { on: env.FILES_IN_DB, user: env.FILES_DB_USER_MB, all: env.FILES_DB_MAX_MB };
before(async () => {
  await setupDb();
  env.FILES_IN_DB = true;
});
after(async () => {
  Object.assign(env, { FILES_IN_DB: saved.on, FILES_DB_USER_MB: saved.user, FILES_DB_MAX_MB: saved.all });
  await teardownDb();
});
const wipe = () => Promise.all([uploadRoot(), privateRoot()].map((d) => fs.rm(d, { recursive: true, force: true })));
const pathOf = (url) => new URL(url).pathname;
const kept = () => mongoose.connection.db.collection("filevault.files").countDocuments();

test("a public photo and a private file come back after the disk is wiped, with the same access rules", async () => {
  const owner = await newUser();
  const other = await newUser();
  const pub = await uploadFile(owner.agent, { folder: "avatars", name: "me.png", buffer: PNG, type: "image/png" });
  const priv = await uploadFile(owner.agent, { folder: "misc", name: "id-card.pdf" });
  await wipe();
  // several visitors at once: each gets the whole file
  for (const r of await Promise.all([1, 2, 3, 4, 5, 6].map(() => request(app).get(pathOf(pub.url))))) {
    assert.equal(r.status, 200);
    assert.equal(Buffer.compare(r.body, PNG), 0);
    assert.match(r.headers["content-security-policy"], /sandbox/);
  }
  assert.equal((await request(app).get(pathOf(priv.url))).status, 401);
  assert.equal((await other.agent.get(pathOf(priv.url))).status, 404);
  const mine = await owner.agent.get(pathOf(priv.url));
  assert.equal(mine.status, 200);
  assert.equal(Buffer.compare(mine.body, PDF), 0);

  const rec = await StoredFile.findById(priv.id);
  assert.equal((await request(app).get(`/uploads/${rec.key.replace(/\\/g, "/")}`)).status, 404, "a private key is no public address");
  const before = await kept();
  await deletePrivate(rec);
  assert.equal(await kept(), before - 1, "a deleted file leaves the database too");
  assert.equal((await owner.agent.get(pathOf(priv.url))).status, 404);
  for (const name of ["1-missing.png", "..%2f..%2fserver.js", "%E0%A4%A"]) assert.ok([400, 404].includes((await request(app).get(`/uploads/avatars/${name}`)).status), name);
});

test("a photo being brought back while its owner leaves doesn't survive", async () => {
  for (let i = 0; i < 5; i += 1) {
    const gone = await newUser();
    const photo = await uploadFile(gone.agent, { folder: "avatars", name: "p.png", buffer: PNG, type: "image/png" });
    await wipe();
    await Promise.all([deleteAccount(gone.user._id), ...[0, 4, 8, 12, 16, 20, 25, 30].map(async (ms) => {
      await new Promise((r) => setTimeout(r, ms));
      await request(app).get(pathOf(photo.url));
    })]);
    assert.equal((await request(app).get(pathOf(photo.url))).status, 404);
  }
});

test("a photo sent while the account is being closed isn't left behind", async () => {
  const gone = await newUser();
  const id = String(gone.user._id);
  await deleteAccount(id);
  // as if the request had been let in just before
  await assert.rejects(storeFile({ buffer: PNG, originalname: "p.png", mimetype: "image/png", size: PNG.length }, "avatars", { ownerId: id }), { status: 401 });
  assert.equal(await mongoose.connection.db.collection("filevault.files").countDocuments({ "metadata.ownerId": id }), 0);
  assert.equal(await PublicFile.countDocuments({ ownerId: id }), 0);
});

test("photos sent at the same time share the room that is left", async () => {
  const u = await newUser();
  env.FILES_DB_USER_MB = (PNG.length * 2.5) / 1024 / 1024;
  const sent = await Promise.all([1, 2, 3, 4, 5, 6].map(() => u.agent.post("/api/uploads?folder=avatars").attach("file", PNG, { filename: "a.png", contentType: "image/png" })));
  env.FILES_DB_USER_MB = saved.user;
  assert.ok(sent.filter((r) => r.status === 201).length <= 2, sent.map((r) => r.status).join());
  assert.equal(sent.filter((r) => ![201, 413].includes(r.status)).length, 0);
});

test("one account can't take all the room, and full storage refuses clearly", async () => {
  const u = await newUser();
  const send = () => u.agent.post("/api/uploads?folder=avatars").attach("file", PNG, { filename: "a.png", contentType: "image/png" });
  env.FILES_DB_USER_MB = (PNG.length * 1.5) / 1024 / 1024;
  assert.equal((await send()).status, 201);
  const mine = await send();
  assert.equal(mine.status, 413);
  assert.match(mine.body.message, /used all its space/);
  env.FILES_DB_USER_MB = saved.user;
  env.FILES_DB_MAX_MB = 0;
  const full = await send();
  env.FILES_DB_MAX_MB = saved.all;
  assert.equal(full.status, 413);
  assert.match(full.body.message, /storage is full/);
});

test("a closed account's portrait is erased from the disk and the database; what it sold stays for its buyers", async () => {
  const gone = await newUser();
  const stays = await newUser();
  const up = (u, folder) => uploadFile(u.agent, { folder, name: "p.png", buffer: PNG, type: "image/png" });
  const [portrait, listing, neighbour] = [await up(gone, "avatars"), await up(gone, "gigs"), await up(stays, "avatars")];
  await deleteAccount(gone.user._id);
  const status = async (f) => (await request(app).get(pathOf(f.url))).status;
  assert.equal(await status(portrait), 404);
  await wipe();
  assert.deepEqual([await status(portrait), await status(listing), await status(neighbour)], [404, 200, 200]);
});

test("photos are erased with the account on a host that keeps its own disk too, and a failed one is tried again", async () => {
  env.FILES_IN_DB = false;
  const gone = await newUser();
  const photo = await uploadFile(gone.agent, { folder: "avatars", name: "p.png", buffer: PNG, type: "image/png" });
  await fs.mkdir(privateRoot(), { recursive: true });
  await fs.writeFile(backupLockPath(), ""); // a backup is running: nothing may be erased now
  await deleteAccount(gone.user._id);
  assert.equal((await request(app).get(pathOf(photo.url))).status, 200);
  await fs.rm(backupLockPath());
  await purgeOrphanFiles();
  env.FILES_IN_DB = true;
  assert.equal((await request(app).get(pathOf(photo.url))).status, 404);
  assert.equal(await PublicFile.countDocuments({ ownerId: String(gone.user._id) }), 0);
});
