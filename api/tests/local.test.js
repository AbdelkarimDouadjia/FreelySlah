import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import request from "supertest";
import { app, setupDb, teardownDb, newUser, gigPayload, uploadFile } from "./helpers.js";
import User from "../models/user.model.js";
import { analyzeRequirements } from "../services/ai/index.js";

before(setupDb);
after(teardownDb);

const TAG = `trade${Date.now()}`;
const tradesman = async (state, gig = {}) => {
  const s = await newUser({ seller: true });
  await User.findByIdAndUpdate(s.user._id, { state });
  const r = await s.agent.post("/api/gigs").send(
    gigPayload({ title: `Plumbing ${TAG} ${state}`, category: "Construction & Crafts", subCategory: "Plumbing", serviceSearchTags: [TAG], ...gig })
  );
  assert.equal(r.status, 201, JSON.stringify(r.body));
  return { ...s, gig: r.body };
};

test("local trades default to on-site with a travel radius; online categories stay remote", async () => {
  const { gig } = await tradesman("Blida");
  assert.equal(gig.serviceMode, "onsite");
  assert.equal(gig.serviceRadiusKm, 50);
  const dev = await newUser({ seller: true });
  const web = (await dev.agent.post("/api/gigs").send(gigPayload({ title: `Website ${TAG}` }))).body;
  assert.equal(web.serviceMode, "remote");
  // radius is clamped, quote flag is a boolean
  const upd = await dev.agent.put(`/api/gigs/${web._id}`).send({ serviceMode: "both", serviceRadiusKm: 99999, priceOnQuote: "true" });
  assert.equal(upd.status, 200, JSON.stringify(upd.body));
  assert.deepEqual([upd.body.serviceMode, upd.body.serviceRadiusKm, upd.body.priceOnQuote], ["both", 1000, true]);
  const bad = await dev.agent.put(`/api/gigs/${web._id}`).send({ serviceMode: "teleport" });
  assert.equal(bad.status, 400);
});

test("covers=<wilaya>: on-site services whose travel radius reaches the client, nearest first", async () => {
  await tradesman("Algiers", { serviceRadiusKm: 0 }); // own wilaya only
  await tradesman("Tizi Ouzou", { serviceRadiusKm: 50 }); // ≈ 88 km from Algiers: too far for this one
  await tradesman("Oran", { serviceRadiusKm: 400 }); // ≈ 350 km, travels far
  await tradesman("Constantine", { serviceRadiusKm: 100 }); // ≈ 320 km: no
  const remote = await newUser({ seller: true });
  await remote.agent.post("/api/gigs").send(gigPayload({ title: `Plumbing plans ${TAG} online`, serviceSearchTags: [TAG] })); // remote

  const r = await request(app).get(`/api/gigs?search=${TAG}&covers=Algiers`);
  assert.equal(r.status, 200);
  const locs = r.body.map((g) => g.location);
  // Blida (first test, 50 km radius, 38 km away) is in; order is by distance
  assert.deepEqual(locs, ["Algiers", "Blida", "Oran"]);
  assert.equal(r.headers["x-total-count"], "3");
  assert.deepEqual(r.body.map((g) => g.distanceKm), [0, 38, r.body[2].distanceKm]);

  const onsite = await request(app).get(`/api/gigs?search=${TAG}&mode=onsite`);
  assert.ok(onsite.body.every((g) => g.serviceMode !== "remote"));
  const online = await request(app).get(`/api/gigs?search=${TAG}&mode=remote`);
  assert.deepEqual(online.body.map((g) => g.serviceMode), ["remote", "both"].filter((m) => online.body.some((g) => g.serviceMode === m)));
  assert.ok(online.body.length >= 1 && online.body.every((g) => g.serviceMode !== "onsite"));
});

test("credentials: declared privately, verified by an admin, then shown without number or document", async () => {
  const { agent, user, gig } = await tradesman("Médéa", { category: "Construction & Crafts", subCategory: "Electrical", title: `Electrician ${TAG}` });
  const admin = await newUser({ admin: true });
  const visitor = await newUser();

  // validation
  assert.equal((await agent.post("/api/users/me/credentials").send({ kind: "licence", title: "X", issuer: "Y" })).status, 400);
  assert.equal((await agent.post("/api/users/me/credentials").send({ kind: "licence", title: "Approval", issuer: "Agency", trades: ["Teleportation"] })).status, 400);
  assert.equal((await agent.post("/api/users/me/credentials").send({ kind: "licence", title: "Approval", issuer: "Agency", documentUrl: "javascript:alert(1)" })).status, 400);

  const declared = await agent.post("/api/users/me/credentials").send({
    kind: "approval",
    title: "Electrical installation approval",
    issuer: "Issuing body (test)",
    number: "AB-1234",
    year: 2021,
    documentUrl: (await uploadFile(agent, { folder: "credentials", name: "approval.pdf" })).url,
    trades: ["Electrical"],
  });
  assert.equal(declared.status, 201, JSON.stringify(declared.body));
  const cid = declared.body[0]._id;
  assert.equal(declared.body[0].status, "pending");

  // pending: invisible to others, not in /me either (select: false), visible to the owner's endpoint
  const before = (await visitor.agent.get(`/api/users/${user._id}`)).body;
  assert.deepEqual(before.credentials, []);
  assert.deepEqual(before.verifiedTrades, []);
  assert.equal((await agent.get("/api/users/me/credentials")).body.length, 1);

  // only admins review; a rejection needs a reason
  assert.equal((await agent.put(`/api/admin/credentials/${user._id}/${cid}`).send({ status: "verified" })).status, 403);
  const queue = (await admin.agent.get("/api/admin/credentials")).body;
  assert.ok(queue.some((r) => String(r.credential._id) === cid && r.credential.number === "AB-1234"), "admins see the number");
  assert.equal((await admin.agent.put(`/api/admin/credentials/${user._id}/${cid}`).send({ status: "rejected" })).status, 400);
  const ok = await admin.agent.put(`/api/admin/credentials/${user._id}/${cid}`).send({ status: "verified" });
  assert.equal(ok.status, 200, JSON.stringify(ok.body));

  const after = (await visitor.agent.get(`/api/users/${user._id}`)).body;
  assert.equal(after.credentials.length, 1);
  assert.equal(after.credentials[0].title, "Electrical installation approval");
  assert.equal(after.credentials[0].number, undefined, "number stays private");
  assert.equal(after.credentials[0].documentUrl, undefined, "document stays private");
  assert.deepEqual(after.verifiedTrades, ["Electrical"]);

  // the badge reaches the service card
  const card = (await request(app).get(`/api/gigs?search=${TAG}&subCategory=Electrical`)).body.find((g) => g._id === gig._id);
  assert.deepEqual(card.seller.verifiedTrades, ["Electrical"]);
  // nor can the owner set it through the profile update
  await agent.put(`/api/users/${user._id}`).send({ verifiedTrades: ["Gas & Heating"], credentials: [] });
  assert.deepEqual((await visitor.agent.get(`/api/users/${user._id}`)).body.verifiedTrades, ["Electrical"]);

  // removing the credential removes the badge
  await agent.delete(`/api/users/me/credentials/${cid}`);
  assert.deepEqual((await visitor.agent.get(`/api/users/${user._id}`)).body.verifiedTrades, []);
});

test("suspended accounts are hidden from visitors", async () => {
  const s = await newUser({ seller: true });
  const visitor = await newUser();
  await User.updateOne({ _id: s.user._id }, { isSuspended: true });
  assert.equal((await visitor.agent.get(`/api/users/${s.user._id}`)).status, 404);
  assert.equal((await request(app).get(`/api/users/${s.user._id}`)).status, 404);
});

test("requirements analysis routes local needs to the new trades", async () => {
  const cases = [
    ["Fuite d'eau", "J'ai une fuite sous l'évier à Blida, besoin d'un plombier", "Construction & Crafts", "Plumbing"],
    ["Déménagement", "Je cherche un déménageur pour un F3 d'Alger vers Boumerdès", "Home & Local Services", "Moving"],
    ["Chaudière", "Ma chaudière de chauffage central ne démarre plus", "Construction & Crafts", "Gas & Heating"],
    ["ثلاجة", "الثلاجة ما راهيش تبرد، نحتاج مصلح في وهران", "Home & Local Services", "Appliance Repair"],
    ["Peinture", "Repeindre un appartement de 80 m2", "Construction & Crafts", "Painting"],
  ];
  for (const [title, description, category, sub] of cases) {
    const r = await analyzeRequirements({ title, description });
    assert.equal(r.category, category, `${title}: ${r.category}`);
    assert.equal(r.subCategory, sub, `${title}: ${r.subCategory}`);
    assert.equal(r.constraints.onSite, true, title);
  }
});
