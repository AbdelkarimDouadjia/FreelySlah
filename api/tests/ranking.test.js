// Ranking metrics, the evaluation harness, and cross-lingual matching in production.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { setupDb, teardownDb, newUser } from "./helpers.js";
import { ndcgAt, precisionAt, recallAt, reciprocalRank } from "../eval/metrics.js";
import { runMatching } from "../eval/run-matching.js";
import { buildIndex, bm25, tokenize } from "../services/ranking.js";
import User from "../models/user.model.js";
import Notification from "../models/notification.model.js";

const withSkills = (id, skills, state) =>
  User.updateOne({ _id: id }, { userProfile: [{ userSkills: skills.map((skill) => ({ skill })) }], ...(state && { state }) });

before(setupDb);
after(teardownDb);

test("metrics on hand-computed examples", () => {
  const labels = new Map([["a", 3], ["b", 0], ["c", 2], ["d", 1]]);
  assert.equal(precisionAt(["a", "b", "c"], labels, 2), 0.5);
  assert.equal(recallAt(["b", "c"], labels, 2), 0.5); // 2 relevant (grade ≥ 2), 1 found
  assert.equal(reciprocalRank(["b", "d", "c"], labels), 1 / 3);
  assert.equal(ndcgAt(["a", "c", "d"], labels, 3), 1); // ideal order
  const swapped = ndcgAt(["c", "a", "d"], labels, 3);
  assert.ok(swapped < 1 && swapped > 0.8);
  assert.equal(ndcgAt(["b"], new Map([["b", 0]]), 10), null); // no relevant item: undefined, not 0
});

test("tokenizer and BM25 basics", () => {
  assert.deepEqual(tokenize("Les Plombiers à Alger"), ["plombier", "alger"]);
  assert.deepEqual(tokenize("السباك في الجزائر"), ["سباك", "جزاير"]); // hamza on ya is dropped, the same way in documents and queries
  const docs = [
    { id: "p", title: "سباك", bio: "أعمال الترصيص", skills: [], gigs: [] },
    { id: "d", title: "Designer", bio: "logos", skills: [], gigs: [] },
  ];
  const q = { title: "Plombier pour une fuite", description: "", skills: [] };
  assert.equal(bm25(buildIndex(docs), q).get("p"), 0); // no shared word
  assert.ok(bm25(buildIndex(docs, { concepts: true }), q).get("p") > 0); // shared need across languages
});

test("the harness runs every system on every split and condition", async () => {
  for (const condition of ["as-labelled", "no-category"]) {
    const r = await runMatching({ condition });
    assert.equal(r.condition, condition);
    for (const system of ["baseline", "bm25", "bm25c", "hybrid"]) {
      for (const split of ["dev", "test"]) {
        const s = r.summary[system][split];
        assert.equal(s.n, 12);
        for (const k of ["p5", "r10", "ndcg10", "mrr"]) assert.ok(s[k] >= 0 && s[k] <= 1, `${system} ${split} ${k}`);
      }
    }
  }
});

test("production matching works across languages, both ways, and stays relevant", async () => {
  const client = await newUser();
  const plumber = await newUser({ seller: true });
  const designer = await newUser({ seller: true });
  await withSkills(plumber.user._id, [], "Oran");
  await User.findByIdAndUpdate(plumber.user._id, { profileTitle: "سباك", desc: "أعمال الترصيص الصحي وتركيب السخانات في وهران" });
  await withSkills(designer.user._id, ["Logo Design"], "Oran");

  // A French brief, with the form's default category left unchanged, reaches the Arabic-speaking plumber
  const created = await client.agent.post("/api/projects").send({
    title: "Plombier pour une fuite",
    description: "Fuite d'eau sous l'évier de la cuisine, intervention à Oran cette semaine.",
    category: "Programming & Tech",
    budgetType: "fixed",
    fixedPrice: 8000,
    location: "Oran",
    skills: ["plomberie"],
  });
  assert.equal(created.status, 201, JSON.stringify(created.body));
  // Match notifications are sent after the response; wait for them instead of a fixed sleep, which flakes on a busy machine.
  const findNotified = async () => (await Notification.find({ title: /matches your skills/, link: `/project/${created.body._id}` }).lean()).map((n) => String(n.userId));
  let notified = await findNotified();
  for (let waited = 0; !notified.includes(plumber.user._id) && waited < 5000; waited += 100) {
    await new Promise((r) => setTimeout(r, 100));
    notified = await findNotified();
  }
  assert.ok(notified.includes(plumber.user._id), "the plumber is notified");
  assert.ok(!notified.includes(designer.user._id), "the designer is not");

  const matchRes = await client.agent.get(`/api/projects/${created.body._id}/matches`);
  assert.equal(matchRes.headers["x-match-coverage"], "exact"); // a handful of sellers: nothing truncated
  const matches = matchRes.body;
  assert.equal(matches[0].freelancer._id, plumber.user._id);
  assert.ok(matches[0].reasons.includes("works as plumber"), JSON.stringify(matches[0].reasons));

  // …and the plumber finds it in their "Best matches"
  const recs = (await plumber.agent.get("/api/projects/recommended")).body;
  assert.ok(recs.some((p) => p._id === created.body._id && p.match.reasons.includes("needs a plumber")), JSON.stringify(recs.map((r) => r.match)));
  assert.equal((await designer.agent.get("/api/projects/recommended")).body.some((p) => p._id === created.body._id), false);
});
