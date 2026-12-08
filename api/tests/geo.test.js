import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import request from "supertest";
import { app, setupDb, teardownDb, newUser, gigPayload } from "./helpers.js";
import User from "../models/user.model.js";
import { canonicalWilaya, distanceKm, proximity, wilayasWithin, WILAYA_SEATS } from "../config/geo.js";
import { WILAYAS } from "../config/catalog.js";
import { hybridDetails, buildIndex } from "../services/ranking.js";

before(setupDb);
after(teardownDb);

test("distances between wilaya seats are plausible and symmetric", () => {
  assert.equal(WILAYA_SEATS.length, WILAYAS.length);
  // Straight-line references (km): Algiers–Oran ≈ 350, Algiers–Constantine ≈ 320, Algiers–Blida ≈ 40
  const near = (a, b, km, tol) => assert.ok(Math.abs(distanceKm(a, b) - km) <= tol, `${a}–${b}: ${distanceKm(a, b)}`);
  near("Algiers", "Oran", 352, 15);
  near("Algiers", "Constantine", 320, 15);
  near("Algiers", "Blida", 40, 10);
  near("Algiers", "Tamanrasset", 1570, 40);
  for (const a of WILAYAS.slice(0, 10)) for (const b of WILAYAS.slice(40)) assert.equal(distanceKm(a, b), distanceKm(b, a));
  assert.equal(distanceKm("Oran", "Oran"), 0);
  assert.equal(distanceKm("Oran", "Atlantis"), null);
});

test("wilaya names are recognised in English, French, Arabic and with a district", () => {
  assert.equal(canonicalWilaya("alger"), "Algiers");
  assert.equal(canonicalWilaya("ALGIERS"), "Algiers");
  assert.equal(canonicalWilaya("وهران"), "Oran");
  assert.equal(canonicalWilaya("Bab Ezzouar, Alger"), "Algiers");
  assert.equal(canonicalWilaya("bejaia"), "Béjaïa");
  assert.equal(canonicalWilaya("Paris"), null);
  const around = wilayasWithin("Algiers", 100);
  assert.equal(around[0], "Algiers");
  assert.ok(around.includes("Blida") && around.includes("Boumerdès") && !around.includes("Oran"));
});

test("ranking: proximity decays with distance instead of same-wilaya only", () => {
  assert.equal(proximity("Oran", "Oran"), 1);
  assert.ok(proximity("Algiers", "Blida") > proximity("Algiers", "Oran"));
  assert.ok(proximity("Algiers", "Oran") > proximity("Algiers", "Tamanrasset"));

  // Two otherwise identical plumbers for an on-site job in Algiers: the one in
  // a neighbouring wilaya ranks above the one across the country.
  const profiles = ["Blida", "Oran", "Algiers"].map((w) => ({
    id: w,
    wilaya: w,
    skills: ["Plumbing"],
    gigs: [{ title: "Plumbing repairs", category: "Home Services", subCategory: "Plumbing" }],
  }));
  const index = buildIndex(profiles);
  const project = { title: "Fix a leaking pipe at home", description: "Plumber needed on site", category: "Home Services", location: "Algiers" };
  const d = hybridDetails(index, project, profiles);
  assert.ok(d.get("Algiers").score > d.get("Blida").score, "same wilaya first");
  assert.ok(d.get("Blida").score > d.get("Oran").score, "neighbour before far away");
  assert.equal(d.get("Blida").distanceKm, distanceKm("Algiers", "Blida"));
});

const TAG = `geo${Date.now()}`;
const sellerIn = async (state) => {
  const s = await newUser({ seller: true });
  await User.findByIdAndUpdate(s.user._id, { state });
  return s;
};

test("services: near + radius filters by distance and sorts nearest first", async () => {
  const placed = {};
  for (const w of ["Oran", "Blida", "Algiers", "Tizi Ouzou"]) {
    const s = await sellerIn(w);
    const gig = (await s.agent.post("/api/gigs").send(gigPayload({ title: `Plumbing ${TAG} in ${w}`, serviceSearchTags: [TAG] }))).body;
    assert.equal(gig.location, w);
    placed[w] = gig._id;
  }

  const within = await request(app).get(`/api/gigs?search=${TAG}&near=Algiers&radius=100`);
  assert.equal(within.status, 200);
  assert.deepEqual(within.body.map((g) => g.location), ["Algiers", "Blida", "Tizi Ouzou"]);
  assert.equal(within.headers["x-total-count"], "3");
  assert.equal(within.body[0].distanceKm, 0);
  assert.ok(within.body[0].seller, "seller card still attached");

  // No radius: everything, nearest first, with distances
  const all = await request(app).get(`/api/gigs?search=${TAG}&near=alger`);
  assert.deepEqual(all.body.map((g) => g.location), ["Algiers", "Blida", "Tizi Ouzou", "Oran"]);
  assert.ok(all.body[3].distanceKm > 300);

  // An explicit sort keeps its order; distance only filters and annotates
  const cheap = await request(app).get(`/api/gigs?search=${TAG}&near=Oran&radius=50&sort=price_asc`);
  assert.deepEqual(cheap.body.map((g) => g._id), [placed.Oran]);

  // Paging is stable
  const p2 = await request(app).get(`/api/gigs?search=${TAG}&near=Algiers&limit=2&page=2`);
  assert.deepEqual(p2.body.map((g) => g.location), ["Tizi Ouzou", "Oran"]);

  // Unknown origin: ignored (normal listing)
  const unknown = await request(app).get(`/api/gigs?search=${TAG}&near=Atlantis`);
  assert.equal(unknown.body.length, 4);
  assert.equal(unknown.body[0].distanceKm, undefined);
});

test("products and talent: near + radius", async () => {
  const a = await sellerIn("Constantine");
  const b = await sellerIn("Mila");
  const c = await sellerIn("Adrar");
  for (const [s, w] of [[a, "Constantine"], [b, "ميلة"], [c, "Adrar"]]) {
    const r = await s.agent.post("/api/products").send({ title: `Tapis ${TAG}`, description: "Handwoven carpet", category: "Home & Living", price: 9000, stock: 3, location: w, images: ["/x.jpg"] });
    assert.equal(r.status, 201, JSON.stringify(r.body));
  }
  const products = await request(app).get(`/api/products?search=${TAG}&near=Constantine&radius=150`);
  assert.equal(products.status, 200);
  assert.deepEqual(products.body.map((p) => p.location), ["Constantine", "ميلة"]);
  assert.ok(products.body[1].distanceKm > 0 && products.body[1].distanceKm < 60);

  await User.updateMany({ _id: { $in: [a.user._id, b.user._id, c.user._id] } }, { profileTitle: `Weaver ${TAG}` });
  const talent = await request(app).get(`/api/users?search=${TAG}&near=Mila&radius=100`);
  assert.equal(talent.status, 200);
  assert.deepEqual(talent.body.map((u) => u.state), ["Mila", "Constantine"]);
  assert.equal(talent.body[0].password, undefined, "public fields only");
  assert.equal(talent.body[0].email, undefined, "public fields only");
});
