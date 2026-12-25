// The data analyst's work: describes every column of a table, finds what is wrong with it, adds up the
// numbers by group and over time. Pure arithmetic: the same table always gives the same report, and
// each figure can be checked in a spreadsheet. Texts are returned as codes, translated by the page.
import { normalize } from "../ai/lexicon.js";
import { holdsContact } from "./contacts.js";
import { readColumn, readTable } from "./table.js";

const round = (n) => Number(n.toPrecision(12)); // hides 0.1 + 0.2
const LIST = 5;
const GROUPS = 12;
const HIDDEN = "@"; // the page says "contact details" for it
// Which number to add up when the person did not say: the money rather than the first quantity
const AMOUNT = /(?<![\p{L}])(montants?|totals?|totaux|amounts?|revenues?|sales|ventes|chiffre d.affaires|ca|budget|المبلغ|المجموع|الاجمالي|المبيعات)(?![\p{L}])/u;

const quantile = (sorted, q) => {
  const at = (sorted.length - 1) * q;
  const low = Math.floor(at);
  return sorted[low] + (sorted[Math.min(low + 1, sorted.length - 1)] - sorted[low]) * (at - low);
};

const describeNumbers = (values, rows) => {
  const known = values.map((v, i) => ({ v, row: rows[i].row })).filter((x) => x.v !== null);
  const sorted = known.map((x) => x.v).sort((a, b) => a - b);
  const sum = sorted.reduce((s, v) => s + v, 0);
  const mean = sum / sorted.length;
  const q1 = quantile(sorted, 0.25);
  const q3 = quantile(sorted, 0.75);
  // Tukey's fences, only when there are enough values for "unusual" to mean something
  const fence = 1.5 * (q3 - q1);
  const outliers = sorted.length >= 8 && fence > 0 ? known.filter((x) => x.v < q1 - fence || x.v > q3 + fence) : [];
  return {
    count: sorted.length,
    sum: round(sum),
    mean: round(mean),
    median: round(quantile(sorted, 0.5)),
    min: sorted[0],
    max: sorted.at(-1),
    deviation: sorted.length > 1 ? round(Math.sqrt(sorted.reduce((s, v) => s + (v - mean) ** 2, 0) / (sorted.length - 1))) : null,
    outliers: { count: outliers.length, examples: outliers.slice(0, LIST).map((x) => ({ row: x.row, value: x.v })) },
  };
};

const tally = (values) => {
  const counts = new Map();
  for (const v of values) if (v !== null) counts.set(v, (counts.get(v) || 0) + 1);
  return counts;
};

/** The same word written in several ways ("Alger", "alger ", "ALGER"): totals by group would split it. */
const spellings = (counts) => {
  const groups = new Map();
  for (const v of counts.keys()) groups.set(normalize(v), [...(groups.get(normalize(v)) || []), v]);
  return [...groups.values()].filter((g) => g.length > 1);
};

/** Rows, total and average per group. Spelling variants count together, under the most frequent one. */
const groupTotals = (groups, measure) => {
  const map = new Map();
  const counts = tally(groups);
  groups.forEach((g, i) => {
    if (g === null) return;
    const key = normalize(g) || g;
    const entry = map.get(key) || { value: g, rows: 0, known: 0, total: 0 };
    if (counts.get(g) > counts.get(entry.value)) entry.value = g;
    entry.rows += 1;
    if (measure?.[i] != null) {
      entry.known += 1;
      entry.total += measure[i];
    }
    map.set(key, entry);
  });
  return [...map.values()].map(({ known, total, ...g }) => ({ ...g, total: measure ? round(total) : null, average: measure && known ? round(total / known) : null }));
};

const pick = (columns, name) => (name ? columns.find((c) => normalize(c.name) === normalize(name)) : null);

export const analyzeTable = ({ data, groupBy = "", measure = "" }) => {
  const table = readTable(data);
  const columns = table.header.map((name, c) => readColumn(name, table.rows.map((r) => r.cells[c]), table.delimiter));
  const issues = [];
  const report = (code, column, found, extra = {}) => issues.push({ code, column, count: found.length, rows: found.slice(0, LIST), ...extra });
  const rowOf = (i) => table.rows[i].row;

  const described = columns.map((c) => {
    const base = { name: c.name, type: c.type, missing: c.missing };
    const missing = c.values.map((v, i) => (v === null && !c.unreadable.includes(i) ? rowOf(i) : 0)).filter(Boolean);
    if (c.type === "empty") {
      issues.push({ code: "empty_column", column: c.name, count: table.rows.length, rows: [] });
      return base;
    }
    if (missing.length) report("missing", c.name, missing);
    if (c.unreadable.length) report(c.type === "date" ? "not_a_date" : "not_a_number", c.name, c.unreadable.map(rowOf));
    if (c.guess) issues.push({ code: c.type === "date" ? "day_first_assumed" : "separator_assumed", column: c.name, count: 0, rows: [], ...(c.type === "number" && { reading: c.guess }) });
    if (c.type === "number") return { ...base, numbers: describeNumbers(c.values, table.rows) };
    if (c.type === "date") {
      const sorted = c.values.filter(Boolean).sort();
      return { ...base, dates: { from: sorted[0], to: sorted.at(-1) } };
    }
    const counts = tally(c.values);
    // people's phone numbers and emails: how many, never which ones (a team or a printed copy may see the report)
    if (c.contact) return { ...base, unique: counts.size, contact: true };
    // a few of them can also sit among other values, such as a name column where some people wrote their email
    for (const v of [...counts.keys()]) if (holdsContact(v, c.name)) counts.delete(v);
    for (const variants of spellings(counts)) issues.push({ code: "spelling", column: c.name, count: variants.length, rows: [], variants: variants.slice(0, LIST) });
    const top = [...counts].sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1)).slice(0, LIST);
    return { ...base, unique: new Set(c.values.filter((v) => v !== null)).size, top: top.map(([value, count]) => ({ value: value.slice(0, 120), count })) };
  });

  const firstSeen = new Map();
  const repeated = [];
  for (const r of table.rows) {
    const key = JSON.stringify(r.cells);
    if (firstSeen.has(key)) repeated.push(r.row);
    else firstSeen.set(key, r.row);
  }
  if (repeated.length) report("repeated_rows", null, repeated);
  if (table.uneven.length) report("uneven_rows", null, table.uneven);
  for (const c of described) if (c.numbers?.outliers.count) issues.push({ code: "unusual", column: c.name, count: c.numbers.outliers.count, rows: c.numbers.outliers.examples.map((x) => x.row) });
  if (table.dropped.rows) issues.push({ code: "rows_left_out", column: null, count: table.dropped.rows, rows: [] });
  if (table.dropped.columns) issues.push({ code: "columns_left_out", column: null, count: table.dropped.columns, rows: [] });

  // What to add up, and by what: the person's choice, or the first number and the first real category
  const asked = { groupBy: pick(columns, groupBy), measure: pick(columns, measure) };
  if (groupBy && !asked.groupBy) issues.push({ code: "no_such_column", column: groupBy, count: 0, rows: [] });
  if (measure && asked.measure?.type !== "number") issues.push({ code: asked.measure ? "not_numeric" : "no_such_column", column: measure, count: 0, rows: [] });
  const numbers = columns.filter((c) => c.type === "number");
  const amount = asked.measure?.type === "number" ? asked.measure : numbers.find((c) => AMOUNT.test(normalize(c.name))) || numbers[0] || null;
  // A category repeats: at most one value for two rows, or at least one repeat in a very small table
  const isCategory = (c) => {
    const n = new Set(c.values.filter((v) => v !== null).map((v) => normalize(String(v)))).size;
    return c.type === "text" && !c.contact && n >= 2 && n <= 100 && n <= (table.rows.length <= 12 ? table.rows.length - 1 : table.rows.length / 2);
  };
  const by = asked.groupBy || columns.find(isCategory) || null;

  let breakdown = null;
  if (by && by !== amount) {
    // The person may ask for their contact column by name; elsewhere a contact is one group, not a line each
    const label = (v) => (v === null ? null : !by.contact && holdsContact(v, by.name) ? HIDDEN : String(v));
    const groups = groupTotals(by.values.map(label), amount?.values).sort((a, b) => (b.total ?? b.rows) - (a.total ?? a.rows) || b.rows - a.rows);
    const whole = groups.reduce((s, g) => s + (g.total ?? g.rows), 0);
    // a share only makes sense when nothing is negative
    const shares = whole > 0 && groups.every((g) => (g.total ?? g.rows) >= 0);
    breakdown = {
      by: by.name,
      measure: amount?.name || null,
      groups: groups.slice(0, GROUPS).map((g) => ({ ...g, value: g.value.slice(0, 120), share: shares ? Math.round(((g.total ?? g.rows) / whole) * 1000) / 10 : null })),
      others: Math.max(0, groups.length - GROUPS),
    };
  }

  let trend = null;
  const time = columns.find((c) => c.type === "date");
  if (time) {
    const dates = time.values.filter(Boolean).sort();
    const days = (Date.parse(dates.at(-1)) - Date.parse(dates[0])) / 86400000;
    const unit = days <= 31 ? "day" : days <= 3 * 366 ? "month" : "year";
    const cut = { day: 10, month: 7, year: 4 }[unit];
    const periods = groupTotals(time.values.map((v) => v && v.slice(0, cut)), amount?.values).sort((a, b) => (a.value < b.value ? -1 : 1));
    if (periods.length > 1) trend = { by: time.name, unit, measure: amount?.name || null, periods: periods.slice(-36) };
  }

  return { rows: table.rows.length, columns: described, issues, breakdown, trend };
};
