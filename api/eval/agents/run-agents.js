// Checks the two calculating agents on cases with known answers and writes results/agents-v1.json.
//   node eval/agents/run-agents.js [--misses]
// Data analyst: eight tables in the formats people export here; the figures come from make-tables.py.
// Document reader: documents written and labelled by the authors, not clients' documents, so the scores
// say how the rules behave on such texts and nothing about others. documents.js was used to correct the
// rules (first runs, before any correction: 49 of 61, then 24 of 39 requirements); documents-unseen.js never was.
import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { analyzeTable } from "../../services/agents/dataAnalyst.js";
import { readDocument } from "../../services/agents/documentReader.js";
import { DOCUMENTS } from "./documents.js";
import { UNSEEN } from "./documents-unseen.js";

const here = (p) => fileURLToPath(new URL(p, import.meta.url));

// ---------- documents ----------
const TAG = /\[\[([^|[\]]+)\|([^[\]]*)\]\]/;
const plain = (s) => s.replace(/^[\s\-•]+/, "").replace(/[\s.;]+$/, "");
/** The document without its labels, and the labels: sentences by kind, dates and amounts by line. */
export const unlabel = (text) => {
  const labels = { sentences: [], dates: [], amounts: [] };
  const clean = text.split("\n").map((line, i) => {
    let s = line;
    for (let m = TAG.exec(s); m; m = TAG.exec(s)) {
      const [tag, value] = m[1].split(":");
      if (tag === "date") labels.dates.push(`${value}@${i + 1}`);
      else if (value) labels.amounts.push(`${tag}${Number(value)}@${i + 1}`);
      else labels.sentences.push({ kind: tag, text: m[2] });
      s = s.replace(TAG, () => m[2]);
    }
    return s;
  });
  return { text: clean.join("\n"), labels };
};
const score = (found, expected) => ({ expected: expected.length, found: found.length, right: found.filter((f) => expected.includes(f)).length });
const add = (a, b) => ({ expected: a.expected + b.expected, found: a.found + b.found, right: a.right + b.right });
const none = { expected: 0, found: 0, right: 0 };

export const checkDocuments = (documents) => {
  const total = { requirements: none, kinds: none, open: none, dates: none, amounts: none };
  const misses = [];
  let hidden = 0; // missed, and not even listed among the sentences the report could not classify
  for (const d of documents) {
    const { text, labels } = unlabel(d.text);
    const o = readDocument({ text });
    const asked = labels.sentences.filter((s) => s.kind !== "open");
    const one = {
      requirements: score(o.requirements.map((r) => plain(r.text)), asked.map((s) => plain(s.text))),
      kinds: score(o.requirements.map((r) => `${r.kind}:${plain(r.text)}`), asked.map((s) => `${s.kind}:${plain(s.text)}`)),
      open: score(o.open.map((r) => plain(r.text)), labels.sentences.filter((s) => s.kind === "open").map((s) => plain(s.text))),
      dates: score(o.dates.map((x) => `${x.date}@${x.line}`), labels.dates),
      amounts: score(o.amounts.map((x) => `${x.currency}${x.amount}@${x.line}`), labels.amounts),
    };
    for (const k of Object.keys(total)) total[k] = add(total[k], one[k]);
    const found = o.requirements.map((r) => plain(r.text));
    const shown = [...o.unsorted.map((r) => plain(r.text)), ...[...o.dates, ...o.amounts].map((x) => x.context)];
    for (const s of asked) {
      if (found.includes(plain(s.text))) continue;
      const seen = shown.some((x) => x.includes(plain(s.text)));
      if (!seen) hidden += 1;
      misses.push({ document: d.id, missed: s.text, shownAsUnclassified: seen });
    }
    for (const f of o.requirements) {
      const s = asked.find((x) => plain(x.text) === plain(f.text));
      if (!s) misses.push({ document: d.id, wrong: f.text });
      else if (s.kind !== f.kind) misses.push({ document: d.id, kind: `${s.kind} read as ${f.kind}`, text: f.text });
    }
  }
  return { documents: documents.length, ...total, hidden, misses };
};

// ---------- tables ----------
const near = (a, b) => Math.abs(a - b) < 0.005;
const same = (groups, expected) => groups.length === Object.keys(expected).length && groups.every((g) => g.value in expected && near(g.total, expected[g.value]));
export const checkTables = () => {
  const reference = JSON.parse(readFileSync(here("./tables/reference.json"), "utf8"));
  const failures = [];
  let checks = 0;
  for (const [id, r] of Object.entries(reference)) {
    const o = analyzeTable({ data: readFileSync(here(`./tables/${id}.csv`), "utf8") });
    const [when, , quantity, amount, phone] = o.columns;
    const count = (code) => o.issues.find((i) => i.code === code)?.count || 0;
    const facts = {
      rows: o.rows === r.rows,
      types: when.type === "date" && quantity.type === "number" && amount.type === "number" && phone.type === "text",
      period: when.dates?.from === r.first && when.dates?.to === r.last,
      quantity: quantity.numbers?.sum === r.quantity,
      amount: near(amount.numbers?.sum ?? NaN, r.amount),
      byCity: o.breakdown?.measure === amount.name && same(o.breakdown.groups, r.byCity),
      byMonth: o.trend?.unit === "month" && same(o.trend.periods, r.byMonth),
      empty: count("missing") === r.empty,
      repeated: count("repeated_rows") === r.repeated,
    };
    for (const [name, ok] of Object.entries(facts)) {
      checks += 1;
      if (!ok) failures.push(`${id}: ${name}`);
    }
  }
  return { tables: Object.keys(reference).length, checks, right: checks - failures.length, failures };
};

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const tables = checkTables();
  const documents = { corrected: checkDocuments(DOCUMENTS), unseen: checkDocuments(UNSEEN) };
  console.log(`Tables: ${tables.right} of ${tables.checks} figures right on ${tables.tables} tables`, tables.failures);
  for (const [set, r] of Object.entries(documents)) {
    console.log(`${set}: ${r.documents} documents`);
    for (const k of ["requirements", "kinds", "open", "dates", "amounts"]) console.log(`  ${k.padEnd(13)} right ${r[k].right} of ${r[k].expected}, wrongly reported ${r[k].found - r[k].right}`);
    console.log(`  missed and not shown anywhere: ${r.hidden}`);
    if (process.argv.includes("--misses")) console.log(r.misses);
  }
  writeFileSync(here("../results/agents-v1.json"), `${JSON.stringify({ about: "Cases written and labelled by the project's authors; no outside review.", tables, documents }, null, 1)}\n`);
}
