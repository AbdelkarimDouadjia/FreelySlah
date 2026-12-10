// Matching at scale: candidates come from the seller index, not from the 3000 most recently updated
// sellers; the ranking equals a ranking over every seller; ineligible sellers drop out at once.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import mongoose from "mongoose";
import { setupDb, teardownDb, newUser, gigPayload } from "./helpers.js";
import User from "../models/user.model.js";
import Gig from "../models/gig.model.js";
import SellerIndex from "../models/sellerIndex.model.js";
import { findMatches, findMatchesDetailed, forgetSellerCache, roleFit } from "../services/matching.js";
import { ELIGIBLE, pruneSellerIndex, retrieveCandidates, syncSellerIndex, toProfile } from "../services/sellerIndex.js";
import { buildIndex, hybridDetails } from "../services/ranking.js";

before(setupDb);
after(teardownDb);

const skills = (...xs) => [{ userSkills: xs.map((skill) => ({ skill })) }];
const project = (over = {}) => ({ userId: String(new mongoose.Types.ObjectId()), title: "Weld a steel gate", description: "", skills: [], category: "", roles: [], ...over });
const rebuild = async () => {
  await mongoose.connection.collection("syncstates").deleteOne({ _id: "sellerIndex" }); // as after an INDEX_VERSION bump
  forgetSellerCache();
  await syncSellerIndex();
};

/** The ranking over every eligible seller, built in memory from the source collections (the old way, without the cap). */
const reference = async (q) => {
  const users = await User.find(ELIGIBLE).lean();
  const gigs = await Gig.find({ isActive: true }).lean();
  const profiles = users.map((u) => toProfile(u, gigs.filter((g) => g.userId === String(u._id))));
  const index = buildIndex(profiles, { concepts: true });
  const d = hybridDetails(index, q, profiles);
  const wanted = (q.skills || []).map((s) => s.toLowerCase());
  return profiles
    .filter((p) => {
      const x = d.get(p.id);
      const have = [...p.skills, ...p.gigs.flatMap((g) => g.tags)].map((s) => s.toLowerCase());
      const matched = wanted.filter((w) => have.some((h) => h === w || (w.length > 3 && (h.includes(w) || w.includes(h)))));
      return x.score > 0 && (x.inCategory || x.concepts.length > 0 || matched.length > 0);
    })
    .map((p) => ({ id: p.id, score: Math.round(d.get(p.id).score * 10) / 10 }))
    .sort((a, b) => b.score - a.score || a.id.localeCompare(b.id));
};

test("a seller past the old 3000 cap is matched, and the ranking equals the ranking over every seller", async () => {
  // 3200 sellers written directly (as an import would), the welder the least recently updated
  const old = new Date(Date.now() - 400 * 86400000);
  const welder = new mongoose.Types.ObjectId();
  const now = new Date();
  const docs = [
    { _id: welder, username: "welder", fname: "W", lname: "S", email: "welder@test.dz", password: "x", isSeller: true, profileTitle: "Soudeur, ferronnier", userProfile: skills("Welding", "Wrought iron"), state: "Blida", createdAt: old, updatedAt: old },
    ...Array.from({ length: 3200 }, (_, i) => ({
      username: `bulk${i}`,
      fname: "B",
      lname: String(i),
      email: `bulk${i}@test.dz`,
      password: "x",
      isSeller: true,
      profileTitle: i % 3 ? "Développeur web React" : "Graphic designer, logos",
      userProfile: skills(i % 3 ? "React" : "Logo design", i % 7 ? "JavaScript" : "Illustrator"),
      state: "Alger",
      ratingSum: i % 5,
      ratingCount: i % 5 ? 1 : 0,
      createdAt: now,
      updatedAt: now,
    })),
  ];
  await mongoose.connection.collection("users").insertMany(docs);
  await rebuild();
  assert.equal(await SellerIndex.countDocuments(), await User.countDocuments(ELIGIBLE));

  // The 3000 most recently updated sellers (the old candidate list) don't include the welder
  const recent = await User.find(ELIGIBLE).sort({ updatedAt: -1 }).limit(3000).select("_id").lean();
  assert.equal(recent.some((u) => String(u._id) === String(welder)), false);

  const weld = project({ title: "Soudure d'un portail en fer forgé", skills: ["Welding"] });
  const found = await findMatches(weld, { limit: 5 });
  assert.equal(String(found[0]?.freelancer._id), String(welder));

  // Exactness: same order and scores as the in-memory ranking over all 3201 sellers
  for (const q of [weld, project({ title: "React developer for a dashboard", skills: ["React", "JavaScript"] }), project({ title: "Logo for a bakery", skills: ["Logo design"] })]) {
    const got = await findMatches(q, { limit: 30 });
    const want = (await reference({ ...q, location: q.location })).slice(0, 30);
    assert.deepEqual(
      got.map((m) => ({ id: String(m.freelancer._id), score: m.score })),
      want,
      q.title
    );
  }

  // The pool is only the sellers who share a term: a logo query doesn't load the 2133 developers
  const { coverage } = await retrieveCandidates({ title: "Logo for a bakery", description: "", skills: ["Logo design"] });
  assert.equal(coverage.complete, true);
  assert.ok(coverage.pool < 1200, `pool ${coverage.pool}`);
  assert.equal(coverage.sellers, 3201);

  // Over the pool limit: the most common terms are left out of retrieval, the rare one is kept,
  // and the result says so
  const small = await retrieveCandidates({ title: "React welding", description: "", skills: ["React", "Welding"] }, { poolLimit: 100 });
  assert.equal(small.coverage.complete, false);
  assert.ok(small.coverage.droppedTerms.includes("react"));
  assert.ok(small.profiles.some((p) => p.id === String(welder)));
  const top = await findMatches(project({ title: "React welding", skills: ["React", "Welding"] }), { limit: 1, poolLimit: 100 });
  assert.equal(String(top[0].freelancer._id), String(welder));

  await mongoose.connection.collection("users").deleteMany({ username: { $regex: /^(bulk|welder)/ } });
  await rebuild();
  assert.equal(await SellerIndex.countDocuments(), 0);
});

test("eligibility: profile edits, gigs, suspension, deletion and writes that skip the hooks", async () => {
  const admin = await newUser({ admin: true });
  const seller = await newUser({ seller: true });
  const other = await newUser({ seller: true });
  const id = String(seller.user._id);
  const oid = new mongoose.Types.ObjectId(id);
  const q = project({ title: "Plombier pour une fuite", skills: ["Plumbing"] });
  const ids = async () => (await findMatches(q, { limit: 10 })).map((m) => String(m.freelancer._id));

  // A profile edit is matched at once (write-through)
  assert.equal((await seller.agent.put(`/api/users/${id}`).send({ userProfile: skills("Plumbing"), profileTitle: "Plombier" })).status, 200);
  assert.ok((await SellerIndex.exists({ userId: id, terms: "plumbing" })));
  assert.deepEqual(await ids(), [id]);

  // A gig adds its category and tags; pausing the gig removes them
  const g = await other.agent.post("/api/gigs").send(gigPayload({ title: "Réparation de fuites d'eau", category: "Home Services", serviceSearchTags: ["plumbing"] }));
  assert.equal(g.status, 201, JSON.stringify(g.body));
  assert.ok((await ids()).includes(String(other.user._id)));
  assert.equal((await admin.agent.put(`/api/admin/gigs/${g.body._id}`).send({ isActive: false })).status, 200);
  assert.equal((await SellerIndex.findOne({ userId: String(other.user._id) }).lean()).categories.length, 0);
  assert.equal((await ids()).includes(String(other.user._id)), false);

  // Suspension by an admin: out of the index and of the matches at once
  assert.equal((await admin.agent.put(`/api/admin/users/${id}`).send({ isSuspended: true, suspendedReason: "spam" })).status, 200);
  assert.equal(await SellerIndex.exists({ userId: id }), null);
  assert.deepEqual(await ids(), []);
  assert.equal((await admin.agent.put(`/api/admin/users/${id}`).send({ isSuspended: false })).status, 200);
  assert.deepEqual(await ids(), [id]);

  // A write that skips the hooks and doesn't touch updatedAt (a script, another service): the sync
  // can't see it, but the read-time check drops the seller and removes the stale entry
  await mongoose.connection.collection("users").updateOne({ _id: oid }, { $set: { isSuspended: true, updatedAt: new Date(Date.now() - 86400000) } });
  assert.ok(await SellerIndex.exists({ userId: id }));
  assert.deepEqual(await ids(), []);
  assert.equal(await SellerIndex.exists({ userId: id }), null);
  await mongoose.connection.collection("users").updateOne({ _id: oid }, { $set: { isSuspended: false } });
  await rebuild();
  assert.deepEqual(await ids(), [id]);

  // roleFit (team formation) and pruning see the same index
  const fit = await roleFit({ ...q, roles: [{ _id: "r1", title: "Plombier", skills: ["Plumbing"] }] }, "r1", [id]);
  assert.ok(fit.get(id).fit > 0);
  await mongoose.connection.collection("users").updateOne({ _id: oid }, { $set: { isSeller: false } });
  assert.equal(await pruneSellerIndex(), 1);
  await mongoose.connection.collection("users").updateOne({ _id: oid }, { $set: { isSeller: true } });
  await rebuild();

  // Account deletion: gone from the index at once
  assert.equal((await seller.agent.delete(`/api/users/${id}`).send({ password: seller.password })).status, 200);
  assert.equal(await SellerIndex.exists({ userId: id }), null);
  assert.deepEqual(await ids(), []);
});

test("a truncated pool keeps the best sellers of the common terms, and says when the top k is exact", async () => {
  // 400 React developers (the common term), 3 welders (the rare one). One React developer stands
  // out: more React in the profile, best rating, verified, in the project's wilaya. Inserted first,
  // so an unordered limit wouldn't favour it.
  const at = new Date();
  const star = new mongoose.Types.ObjectId();
  const docs = [
    { _id: star, username: "trunc_star", fname: "S", lname: "S", email: "trunc_star@test.dz", password: "x", isSeller: true, profileTitle: "React developer, React Native, React dashboards", userProfile: skills("React", "React Native"), state: "Blida", ratingSum: 50, ratingCount: 10, isIdVerified: true, createdAt: at, updatedAt: at },
    ...Array.from({ length: 400 }, (_, i) => ({
      username: `trunc_bulk${i}`,
      fname: "B",
      lname: String(i),
      email: `trunc_bulk${i}@test.dz`,
      password: "x",
      isSeller: true,
      profileTitle: i % 2 ? "Développeur web React" : "Full-stack developer (React, Node.js, MongoDB, Docker, AWS)",
      userProfile: skills("React"),
      state: ["Alger", "Oran", "Blida"][i % 3],
      ratingSum: (i * 7) % 21,
      ratingCount: (i * 7) % 21 ? 5 : 0,
      createdAt: at,
      updatedAt: at,
    })),
    ...Array.from({ length: 3 }, (_, i) => ({ username: `trunc_weld${i}`, fname: "W", lname: String(i), email: `trunc_weld${i}@test.dz`, password: "x", isSeller: true, profileTitle: "Soudeur", userProfile: skills("Welding"), state: "Oran", createdAt: at, updatedAt: at })),
  ];
  await mongoose.connection.collection("users").insertMany(docs);
  await rebuild();

  const q = project({ title: "React welding", skills: ["React", "Welding"], location: "Blida" });
  const want = await reference(q);
  const asPairs = (r) => r.matches.map((m) => ({ id: String(m.freelancer._id), score: m.score }));

  // The rarest clause fits, "react" doesn't: the best React developers are chosen by score in the
  // database, so the top 10 is the top 10 over everyone, and it's certified
  const got = await findMatchesDetailed(q, { limit: 10, poolLimit: 50 });
  assert.equal(got.coverage.complete, false);
  assert.ok(got.coverage.droppedTerms.includes("react"));
  assert.ok(got.coverage.pool <= 51, `pool ${got.coverage.pool}`);
  assert.deepEqual(asPairs(got), want.slice(0, 10));
  assert.ok(asPairs(got).some((m) => m.id === String(star)));
  assert.equal(got.coverage.exactTopK, true);
  assert.ok(got.coverage.boundary.tenths <= Math.round(want[9].score * 10));

  // Deterministic: the same answer every time
  assert.deepEqual(asPairs(await findMatchesDetailed(q, { limit: 10, poolLimit: 50 })), asPairs(got));

  // The previous behaviour (common clause dropped, no scoring) misses the star
  const v1 = await findMatchesDetailed(q, { limit: 10, poolLimit: 50, fill: false });
  assert.ok(!asPairs(v1).some((m) => m.id === String(star)));
  assert.notDeepEqual(asPairs(v1), want.slice(0, 10));

  // Asking for more than fits: not certified, and everything above the boundary is still exact
  const many = await findMatchesDetailed(q, { limit: 80, poolLimit: 50 });
  assert.equal(many.coverage.exactTopK, false);
  const b = many.coverage.boundary;
  const sure = asPairs(many).filter((m) => Math.round(m.score * 10) > b.tenths || (Math.round(m.score * 10) === b.tenths && m.id < b.userId));
  assert.ok(sure.length >= 10 && sure.length < 80, `${sure.length} certain`);
  assert.deepEqual(sure, want.slice(0, sure.length));

  // A category bigger than the pool and no term that fits: chosen by score too
  await mongoose.connection.collection("gigs").insertMany(
    docs.slice(0, 120).map((u, i) => ({ userId: String(u._id), title: i % 4 ? "Site vitrine" : "Boutique en ligne", category: "Programming & Tech", subCategory: i % 4 ? "Website Development" : "E-Commerce", serviceSearchTags: [], isActive: true, createdAt: at, updatedAt: at }))
  );
  await rebuild();
  const cq = project({ title: "", skills: [], category: "Programming & Tech", subCategory: "E-Commerce", location: "Blida" });
  const cwant = await reference(cq);
  const cgot = await findMatchesDetailed(cq, { limit: 5, poolLimit: 20 });
  assert.equal(cgot.coverage.droppedCategory, true);
  assert.deepEqual(asPairs(cgot), cwant.slice(0, 5));
  assert.equal(cgot.coverage.exactTopK, true);

  // Without truncation nothing changes
  const full = await findMatchesDetailed(q, { limit: 10 });
  assert.equal(full.coverage.complete, true);
  assert.equal(full.coverage.exactTopK, true);
  assert.deepEqual(asPairs(full), want.slice(0, 10));

  await mongoose.connection.collection("users").deleteMany({ username: { $regex: /^trunc_/ } });
  await mongoose.connection.collection("gigs").deleteMany({ category: "Programming & Tech" });
  await rebuild();
});
