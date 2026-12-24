// The search box in the words people type: French, Arabic, Darija, English, accents and typing mistakes.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import request from "supertest";
import { app, gigPayload, newUser, setupDb, teardownDb } from "./helpers.js";
import User from "../models/user.model.js";
import { parseSearch } from "../services/search.js";
import { TAXONOMY } from "../config/taxonomy.js";
import { upToDate } from "../scripts/syncCatalog.js";
import { CATEGORIES, WILAYAS, WILAYAS_AR, slugify } from "../config/catalog.js";

const gig = (seller, title, category, subCategory, extra = {}) =>
  seller.agent.post("/api/gigs").send(gigPayload({ title, category, subCategory, serviceDescription: "Careful work, on time.", serviceSearchTags: [], ...extra }));
let plumber;

before(async () => {
  await setupDb();
  plumber = await newUser({ seller: true });
  const oran = await newUser({ seller: true });
  await User.updateOne({ _id: plumber.user._id }, { state: "Algiers", userOccupation: "Plombier" });
  await User.updateOne({ _id: oran.user._id }, { state: "Oran", userOccupation: "Electrician" });
  const made = await Promise.all([
    gig(plumber, "Repair of leaks at home", "Construction & Crafts", "Plumbing"),
    gig(oran, "House wiring and sockets", "Construction & Crafts", "Electrical"),
    gig(oran, "Bathroom pipes replaced", "Construction & Crafts", "Plumbing"),
    gig(oran, "A mark for your business", "Graphics & Design", "Logo Design"),
    gig(oran, "I will translate your documents", "Writing & Translation", "Translation"),
    gig(oran, "I will build your React website", "Programming & Tech", "Web Development"),
  ]);
  for (const r of made) assert.equal(r.status, 201, JSON.stringify(r.body));
  await oran.agent.post("/api/products").send({ title: "Leather bag", description: "Made by hand", category: "Bags & Accessories", price: 4000, stock: 2, images: ["https://example.com/b.png"] });
});
after(teardownDb);

const titles = async (q, extra = "") => (await request(app).get(`/api/gigs?search=${encodeURIComponent(q)}${extra}`)).body.map((g) => g.title);

test("a trade is found in any language, with mistakes, whatever the title says", async () => {
  for (const q of ["plumber", "plombier", "plomberie", "سباك", "بلومبي", "plombié", "un bon plombier svp"]) {
    assert.deepEqual((await titles(q)).sort(), ["Bathroom pipes replaced", "Repair of leaks at home"], q);
  }
  for (const q of ["électricien", "electrisien", "كهربائي"]) assert.deepEqual(await titles(q), ["House wiring and sockets"], q);
  for (const q of ["logo", "logo design", "تصميم شعار"]) assert.deepEqual(await titles(q), ["A mark for your business"], q);
  for (const q of ["traduction", "traducteur", "ترجمة"]) assert.deepEqual(await titles(q), ["I will translate your documents"], q);
  for (const q of ["site web", "web developer", "développeur web"]) assert.deepEqual(await titles(q), ["I will build your React website"], q);
});

test("a wilaya in the query puts the nearest first and hides nobody", async () => {
  assert.deepEqual(await titles("plombier alger"), ["Repair of leaks at home", "Bathroom pipes replaced"]);
  assert.deepEqual(await titles("plombier à Oran"), ["Bathroom pipes replaced", "Repair of leaks at home"]);
  assert.deepEqual(await titles("سباك وهران"), ["Bathroom pipes replaced", "Repair of leaks at home"]);
  assert.deepEqual(await titles("سباك في الجزائر العاصمة"), ["Repair of leaks at home", "Bathroom pipes replaced"]);
  assert.equal(parseSearch("دروس فيزياء").wilaya, null, "physics is not Illizi");
  for (const [q, w] of [["سباك بوهران", "Oran"], ["نجار في البليدة", "Blida"], ["كهربائي بالعاصمة", "Algiers"], ["بناء إليزي", "Illizi"]]) assert.equal(parseSearch(q).wilaya, w, q);
  for (const [i, ar] of WILAYAS_AR.entries()) {
    for (const name of [ar, WILAYAS[i]]) {
      const p = parseSearch(`سباك ${name}`);
      assert.equal(p.wilaya, WILAYAS[i], name);
      assert.deepEqual(p.words, ["سباك"], `${name} is the place, not a word to look for`);
    }
    if (ar !== "الجزائر") assert.equal(parseSearch(ar).whereOnly, true, ar);
  }
  assert.equal((await titles("سباك الجزائر")).length, 2, "the country's name is not a word to look for");
  assert.deepEqual(await titles("Alger"), ["Repair of leaks at home"]);
});

test("filters still apply, nonsense finds nothing and special characters are safe", async () => {
  assert.deepEqual(await titles("plombier", "&category=Programming%20%26%20Tech"), []);
  assert.deepEqual(await titles("zzqxv"), []);
  for (const q of ["(", ".*", "[a", "\\", "+++", "$where", "de la"]) assert.ok(Array.isArray(await titles(q)), q);
  const twice = await request(app).get("/api/gigs?search=a&search=b");
  assert.equal(twice.status, 200);
});

test("products cross languages; people are found by their trade", async () => {
  for (const q of ["sac cuir", "bag", "حقيبة"]) {
    const r = await request(app).get(`/api/products?search=${encodeURIComponent(q)}`);
    assert.deepEqual(r.body.map((p) => p.title), ["Leather bag"], q);
  }
  const people = (await request(app).get(`/api/users?search=${encodeURIComponent("سباك")}`)).body;
  assert.ok(people.some((u) => u._id === String(plumber.user._id)));
  assert.ok(people.every((u) => !u.password && !u.email));
});

test("suggestions name the trade in three languages and real listings", async () => {
  const s = (await request(app).get("/api/meta/suggest?q=plomb")).body;
  assert.deepEqual(s.trades[0], { name: "Plumbing", category: "Construction & Crafts", subCategory: "Plumbing", fr: "Plomberie", ar: "السباكة", slug: "plumbing" });
  assert.equal(s.services.length, 2);
  assert.deepEqual(Object.keys(s.services[0]).sort(), ["_id", "category", "location", "subCategory", "title"]);
  assert.deepEqual((await request(app).get("/api/meta/suggest?q=")).body, { trades: [], wilaya: null, services: [], products: [] });
});

test("every trade is found by each word of its vocabulary, also inside a longer request", () => {
  const lost = [];
  for (const c of TAXONOMY) {
    for (const [name, fr, ar, list] of c.subs) {
      for (const term of [name, fr, ar, ...list.split("|")].map((w) => w.replace(/\*$/, "")).filter(Boolean)) {
        const found = parseSearch(`${term} ${/[؀-ۿ]/.test(term) ? "مستعجل" : "urgent"}`).trades;
        if (!found.some((x) => x.subCategory === name || (!x.subCategory && x.category === c.name))) lost.push(`${name}: ${term}`);
      }
    }
  }
  assert.deepEqual(lost, []);
});

test("a longer expression wins over a word inside it", () => {
  assert.equal(parseSearch("peinture auto").trades[0].subCategory, "Bodywork & Car Paint");
  assert.equal(parseSearch("peinture maison").trades[0].subCategory, "Painting");
  assert.equal(parseSearch("montage video").trades[0].subCategory, "Video Editing");
  assert.deepEqual(parseSearch("plombier à Alger").words, ["plombier"]);
});

test("the web app's copy of the catalogue is up to date and has no two equal addresses", () => {
  assert.equal(upToDate(), true, "run `npm run catalog:sync` in api/");
  assert.equal(WILAYAS.length, 69);
  assert.equal(WILAYAS_AR.length, 69);
  const slugs = Object.entries(CATEGORIES).flatMap(([name, subs]) => [name, ...subs]).map(slugify);
  assert.equal(new Set(slugs).size, slugs.length);
});
