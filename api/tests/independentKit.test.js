// The independent evaluation kit (eval/independent/kit.js): its statistics, its refusals and the
// spreadsheet round trip. Fixtures are made up here; they are not labels and not results.
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, writeFileSync, mkdirSync, symlinkSync, unlinkSync, rmdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { fileURLToPath } from "node:url";
import { join } from "node:path";
import { execFileSync } from "node:child_process";
import { adjudicate, evaluate, exhaustiveBriefs, importSheets, kappa, parseCsv, pool, sheets, systems, toCsv, validate, POOL_DEPTH, POOL_RANDOM } from "../eval/independent/kit.js";
import { ranked } from "../services/ranking.js";

const brief = (id, lang, title, extra = {}) => ({ id, lang, source: "written-for-eval", title, description: "", ...extra });
const profile = (id, title, skills, category = "Programming & Tech") => ({ id, lang: "fr", source: "written-for-eval", title, bio: "", skills, gigs: [{ title, category, subCategory: "", tags: [] }], wilaya: "Alger" });
const data = () => ({
  briefs: [brief("b1", "fr", "Site web pour mon restaurant"), brief("b2", "darija-latn", "n7taj wa7ed ydir logo l7anout"), brief("b3", "ar", "أحتاج سباك لإصلاح تسرب الماء")],
  profiles: [
    profile("p1", "Développeur web React", ["React"]),
    profile("p2", "Graphiste, création de logo", ["Logo design"], "Graphics & Design"),
    profile("p3", "Plombier", ["Plomberie"], "Construction & Crafts"),
    profile("p4", "Création de site web WordPress", ["WordPress"]),
    profile("p5", "Intégratrice web, site vitrine", ["HTML", "CSS"]),
    ...Array.from({ length: 20 }, (_, i) => profile(`x${i}`, `Traducteur ${i}`, ["Traduction"], "Writing & Translation")),
  ],
  labels: [],
});

test("kappa: textbook values, weighted and not", () => {
  assert.equal(kappa([0, 1, 2, 3], [0, 1, 2, 3]), 1);
  // po = 0.75, pe = 0.5 → 0.5
  assert.equal(kappa([0, 0, 1, 1], [0, 1, 1, 1], { k: 2, weighted: false }), 0.5);
  // Weighted: a one-step disagreement on 0–3 costs a third, not all
  const w = kappa([0, 1, 2, 3, 3], [1, 1, 2, 3, 2]);
  const u = kappa([0, 1, 2, 3, 3], [1, 1, 2, 3, 2], { weighted: false });
  assert.ok(w > u, `${w} > ${u}`);
  assert.equal(kappa([], []), null);
});

test("CSV: quotes, commas, new lines, Arabic and French-Excel semicolons survive a round trip", () => {
  const rows = [["a", "b"], ['il a dit "oui", puis', "سطر\nثاني"]];
  assert.deepEqual(parseCsv(toCsv(rows)), [{ a: 'il a dit "oui", puis', b: "سطر\nثاني" }]);
  assert.deepEqual(parseCsv("a;b\r\n1;2\r\n"), [{ a: "1", b: "2" }]);
  // A semicolon inside a comma-separated sheet is text, not a separator
  assert.deepEqual(parseCsv("a,b\r\nplomberie; urgent,2\r\n"), [{ a: "plomberie; urgent", b: "2" }]);
  assert.deepEqual(parseCsv(toCsv([["a", "b"], ["x; y", "z"]])), [{ a: "x; y", b: "z" }]);
});

test("validation refuses personal data, missing consent and unknown languages", () => {
  const d = data();
  assert.deepEqual(validate(d), []);
  d.briefs.push(brief("b4", "fr", "Contactez-moi sur karim.test@example.com"));
  d.briefs.push(brief("b5", "fr", "Appelez le 0555 12 34 56"));
  d.briefs.push(brief("b6", "kabyle", "Azul"));
  d.briefs.push({ ...brief("b7", "fr", "Un vrai brief"), source: "contributed" });
  d.briefs.push(brief("b1", "fr", "doublon"));
  const errors = validate(d).join("\n");
  assert.match(errors, /b4: contains an email address/);
  assert.match(errors, /b5: contains an Algerian mobile number/);
  assert.match(errors, /b6: lang must be/);
  assert.match(errors, /b7: contributed text needs "consent": true/);
  assert.match(errors, /b1: duplicate id/);
});

test("pooling: every system's top results plus random ones, deterministic and in a blind order", () => {
  const d = data();
  const pairs = pool(d);
  const b1 = pairs.filter(([b]) => b === "b1").map(([, p]) => p);
  assert.ok(b1.includes("p1"));
  assert.ok(b1.length >= POOL_RANDOM && b1.length <= POOL_DEPTH * 4 + POOL_RANDOM);
  assert.equal(new Set(b1).size, b1.length);
  assert.deepEqual(pool(d), pairs); // same sheets for every annotator
  // Blind: the sheet order is not any system's ranking, so annotators can't tell what was found first
  const sys = systems(d.profiles);
  const q = { title: d.briefs[0].title, description: "", skills: [], category: "", subCategory: "", location: "" };
  let compared = 0;
  for (const score of Object.values(sys)) {
    const top = ranked(score(q)).filter((id) => b1.includes(id));
    if (top.length < 2) continue;
    compared++;
    assert.notDeepEqual(b1.slice(0, top.length), top);
  }
  assert.ok(compared > 0);
});

test("import: blanks stay unlabelled, bad grades and unknown concepts are refused", () => {
  const d = data();
  const s = sheets(d, "ann1");
  const rel = parseCsv(s.relevance);
  rel[0].relevance_0_3 = "2";
  rel[1].relevance_0_3 = "5";
  const back = (rows) => toCsv([Object.keys(rows[0]), ...rows.map((r) => Object.values(r))]);
  const needs = parseCsv(s.needs);
  needs[0][Object.keys(needs[0])[3]] = "web|restaurant-owner";
  let r = importSheets("ann1", back(rel), back(needs));
  assert.match(r.errors.join("\n"), /is not 0, 1, 2 or 3/);
  assert.match(r.errors.join("\n"), /unknown concept restaurant-owner/);
  rel[1].relevance_0_3 = "";
  needs[0][Object.keys(needs[0])[3]] = "web";
  needs[1][Object.keys(needs[1])[3]] = "-";
  r = importSheets("ann1", back(rel), back(needs));
  assert.deepEqual(r.errors, []);
  assert.equal(r.labels.relevance.length, 1);
  assert.deepEqual(r.labels.needs, [{ brief: "b1", needs: ["web"] }, { brief: "b2", needs: [] }]);
});

const labelsFrom = (annotator, grades, needs) => ({ annotator, relevance: Object.entries(grades).map(([k, grade]) => ({ brief: k.split("|")[0], profile: k.split("|")[1], grade })), needs });

test("adjudication and the status of a run: one annotator is not independent, low agreement is not reliable", () => {
  const d = data();
  const g1 = { "b1|p1": 3, "b1|p2": 0, "b1|x1": 0, "b2|p2": 3, "b2|p1": 1, "b3|p3": 3, "b3|p1": 0 };
  d.labels = [labelsFrom("ann1", g1, [{ brief: "b1", needs: ["web"] }, { brief: "b3", needs: ["plumber"] }])];
  assert.match(evaluate(d).status, /not-independent/);
  assert.equal(adjudicate(d.labels).relevance.size, 0); // one opinion never becomes a label

  d.labels.push(labelsFrom("ann2", { ...g1, "b2|p1": 0 }, [{ brief: "b1", needs: ["web"] }, { brief: "b3", needs: ["plumber", "web"] }]));
  const r = evaluate(d);
  assert.equal(r.status, "ok");
  assert.equal(r.labelledPairs, 7);
  assert.equal(r.matching.hybrid.all.n, 3);
  assert.ok(r.matching.hybrid.all.ndcg10 > 0);
  // Majority needs: "web" for b3 was named by one of two, so it isn't gold
  assert.deepEqual(adjudicate(d.labels).needs.get("b3"), ["plumber"]);
  assert.ok(r.extraction.all.tp + r.extraction.all.fn === 2);

  // Grades 0 and 3 on the same pair: the cautious grade is kept and the pair is listed for discussion
  d.labels[1] = labelsFrom("ann2", { ...g1, "b1|p1": 0, "b2|p2": 0, "b3|p3": 0, "b1|p2": 3 }, []);
  const bad = evaluate(d);
  assert.match(bad.status, /unreliable/);
  assert.ok(bad.disputed.some((x) => x.pair === "b1|p1"));
  assert.equal(adjudicate(d.labels).relevance.get("b1|p1"), 0);
});

test("command line: validate, sheets, import and run on a folder", () => {
  const dir = mkdtempSync(join(tmpdir(), "kit-"));
  const d = data();
  writeFileSync(join(dir, "briefs.jsonl"), d.briefs.map((x) => JSON.stringify(x)).join("\n"));
  writeFileSync(join(dir, "profiles.jsonl"), d.profiles.map((x) => JSON.stringify(x)).join("\n"));
  const kit = (...args) => execFileSync(process.execPath, ["eval/independent/kit.js", ...args, "--dir", dir], { encoding: "utf8" });
  assert.match(kit("validate"), /3 briefs, 25 profiles, 0 annotators/);
  assert.throws(() => kit("sheets", "--annotator", "Karim Douadjia"), /pseudonym/);
  for (const who of ["ann1", "ann2"]) {
    kit("sheets", "--annotator", who);
    const rows = parseCsv(readFileSync(join(dir, "sheets", `${who}-relevance.csv`), "utf8"));
    for (const r of rows) r.relevance_0_3 = r.profile_id === { b1: "p1", b2: "p2", b3: "p3" }[r.brief_id] ? "3" : "0";
    writeFileSync(join(dir, "sheets", `${who}-relevance.csv`), toCsv([Object.keys(rows[0]), ...rows.map((r) => Object.values(r))]));
    assert.match(kit("import", "--annotator", who), /imported \d+ relevance labels/);
  }
  mkdirSync(join(dir, "out"), { recursive: true });
  const out = kit("run", "--out", join(dir, "out", "r.json"));
  assert.match(out, /status: ok/);
  const saved = JSON.parse(readFileSync(join(dir, "out", "r.json"), "utf8"));
  assert.equal(saved.annotators.length, 2);
  assert.match(kit("agreement"), /ann1 vs ann2: relevance κ=1\.00/);
});

const back = (rows) => toCsv([Object.keys(rows[0]), ...rows.map((r) => Object.values(r))]);
const col = (row, prefix) => Object.keys(row).find((k) => k.startsWith(prefix));

test("requirements aspects: imported in English, French or Arabic, refused when nonsense", () => {
  const d = data();
  const s = sheets(d, "ann1");
  const needs = parseCsv(s.needs);
  const set = (i, values) => Object.entries(values).forEach(([k, v]) => (needs[i][col(needs[i], k)] = v));
  set(0, { wilaya: "16", on_site: "non", budget_dzd: "40 000", deadline: "oui" });
  set(1, { wilaya: "-", on_site: "no", budget_dzd: "-", deadline: "no" });
  set(2, { wilaya: "البليدة", on_site: "نعم", budget_dzd: "", deadline: "" });
  let r = importSheets("ann1", s.relevance, back(needs));
  assert.deepEqual(r.errors, []);
  assert.deepEqual(r.labels.aspects, [
    { brief: "b1", wilaya: "Algiers", onSite: false, budget: 40000, deadline: true },
    { brief: "b2", wilaya: null, onSite: false, budget: null, deadline: false },
    { brief: "b3", wilaya: "Blida", onSite: true },
  ]);
  set(0, { wilaya: "Paris", on_site: "maybe", budget_dzd: "beaucoup" });
  r = importSheets("ann1", s.relevance, back(needs));
  for (const bad of [/"Paris" is not a wilaya/, /"maybe" is not yes or no/, /"beaucoup" is not a number/]) assert.match(r.errors.join("\n"), bad);
});

test("requirements aspects: the rules analysis is scored against the annotators' majority, per language", () => {
  const d = data();
  d.briefs.push(brief("b4", "fr", "Plombier à Blida", { description: "Fuite sous l'évier, budget 15000 DA, avant le 20 mars" }));
  const aspects = (extra) => [{ brief: "b4", wilaya: "Blida", onSite: true, budget: 15000, deadline: true, ...extra }];
  d.labels = [
    { annotator: "ann1", relevance: [], needs: [], aspects: aspects() },
    { annotator: "ann2", relevance: [], needs: [], aspects: aspects() },
    { annotator: "ann3", relevance: [], needs: [], aspects: aspects({ wilaya: "Algiers", budget: 20000 }) },
  ];
  const gold = adjudicate(d.labels).aspects.get("b4");
  assert.deepEqual(gold, { wilaya: "Blida", onSite: true, budget: 15000, deadline: true });
  const r = evaluate(d).analysis;
  for (const k of ["wilaya", "onSite", "budget", "deadline"]) assert.deepEqual([r[k].all.n, r[k].all.correct, r[k].byLang.fr.accuracy], [1, 1, 1], k);
  // A gold the rules miss counts as wrong; no majority means no gold at all
  d.labels = d.labels.map((L, i) => ({ ...L, aspects: aspects({ wilaya: ["Oran", "Oran", "Blida"][i], budget: [1, 2, 3][i] }) }));
  const r2 = evaluate(d).analysis;
  assert.deepEqual([r2.wilaya.all.correct, r2.wilaya.all.n], [0, 1]);
  assert.equal(r2.budget, undefined);
});

test("exhaustive briefs: every profile is labelled, and the run measures what pooling missed", () => {
  const d = data();
  const full = exhaustiveBriefs(d.briefs, 1);
  assert.equal(full.size, 1);
  assert.deepEqual(exhaustiveBriefs(d.briefs, 1), full); // the same choice for every annotator
  const [only] = [...full];
  const pairs = pool(d, { exhaustive: 1 });
  assert.equal(pairs.filter(([b]) => b === only).length, d.profiles.length);
  assert.ok(pairs.filter(([b]) => b !== only).length < (d.briefs.length - 1) * d.profiles.length);

  // Two annotators label everything for that brief; some relevant profile is outside the usual pool
  const usual = new Set(pool(d).filter(([b]) => b === only).map(([, p]) => p));
  const hidden = d.profiles.map((p) => p.id).find((id) => !usual.has(id));
  assert.ok(hidden, "the fixture has profiles outside the usual pool");
  const grades = Object.fromEntries(d.profiles.map((p) => [`${only}|${p.id}`, p.id === hidden ? 3 : 0]));
  d.labels = [labelsFrom("ann1", grades, []), labelsFrom("ann2", grades, [])];
  const r = evaluate(d).pooling;
  assert.deepEqual([r.briefs, r.relevant, r.foundByPool, r.poolCoverage], [1, 1, 0, 0]);
  // The hidden profile is outside every system's top 10 (the pool holds them all): recall@10 is 0 with
  // full labels, while the pooled view sees nothing relevant at all and can't score recall
  for (const [name, x] of Object.entries(r.recallAt10)) {
    assert.equal(x.exhaustive, 0, name);
    assert.ok(x.pooledView == null || Number.isNaN(x.pooledView), name);
  }
});

test("command line: sheets with a guide in the annotator's language and exhaustive briefs", () => {
  const dir = mkdtempSync(join(tmpdir(), "kit-"));
  const d = data();
  writeFileSync(join(dir, "briefs.jsonl"), d.briefs.map((x) => JSON.stringify(x)).join("\n"));
  writeFileSync(join(dir, "profiles.jsonl"), d.profiles.map((x) => JSON.stringify(x)).join("\n"));
  const kit = (...args) => execFileSync(process.execPath, ["eval/independent/kit.js", ...args, "--dir", dir], { encoding: "utf8" });
  assert.match(kit("sheets", "--annotator", "ann1", "--lang", "ar", "--exhaustive", "1"), /1 briefs with every profile/);
  assert.match(readFileSync(join(dir, "sheets", "guide-ar.md"), "utf8"), /دليل التصنيف/);
  assert.match(readFileSync(join(dir, "sheets", "ann1-needs.csv"), "utf8"), /wilaya.*on_site.*budget_dzd.*deadline/);
  assert.throws(() => kit("sheets", "--annotator", "ann1", "--lang", "de"), /--lang/);
});

test("command line runs through a workspace junction or symlink", (t) => {
  const dir = mkdtempSync(join(tmpdir(), "kit-link-"));
  const link = join(dir, "linked-kit");
  const kitDir = fileURLToPath(new URL("../eval/independent/", import.meta.url));
  symlinkSync(kitDir, link, process.platform === "win32" ? "junction" : "dir");
  t.after(() => {
    unlinkSync(link);
    unlinkSync(join(dir, "briefs.jsonl"));
    unlinkSync(join(dir, "profiles.jsonl"));
    rmdirSync(dir);
  });
  const fixtures = data();
  for (const key of ["briefs", "profiles"]) {
    writeFileSync(join(dir, key + ".jsonl"), fixtures[key].map(item => JSON.stringify(item)).join("\n"));
  }
  const output = execFileSync(process.execPath, [join(link, "kit.js"), "validate", "--dir", dir], { encoding: "utf8" });
  assert.match(output, /3 briefs, 25 profiles, 0 annotators/);
});
