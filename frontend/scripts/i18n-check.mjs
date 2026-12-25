// Translation coverage. Every user-facing string is wrapped in t("English text") (or tr(...)); the
// English text is the key. This lists, per language, which keys have no translation.
//   node scripts/i18n-check.mjs                 # summary per language and per file
//   node scripts/i18n-check.mjs --missing ar    # the missing Arabic keys
//   node scripts/i18n-check.mjs --unused        # also print dictionary keys no file uses
//   node scripts/i18n-check.mjs --strict        # fail if any file misses a translation or shows untranslated text
import { readFileSync, readdirSync } from "node:fs";
import { join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { parse } from "@babel/parser";
import traverseModule from "@babel/traverse";
import { readServer, titleBookIsCurrent } from "./server-texts.mjs";

const traverse = traverseModule.default || traverseModule;
const SRC = fileURLToPath(new URL("../src/", import.meta.url));
const LANGS = ["fr", "ar"];

const files = [];
const walk = (d) => readdirSync(d, { withFileTypes: true }).forEach((e) => (e.isDirectory() ? walk(join(d, e.name)) : /\.(jsx?|mjs)$/.test(e.name) && files.push(join(d, e.name))));
walk(SRC);

const keysByFile = new Map();
// a file the parser can't read would otherwise be skipped without a word
const unparsed = [];
// English left outside t(): JSX text, and text in attributes the user sees or hears
const rawByFile = new Map();
const SHOWN_ATTRS = ["placeholder", "title", "alt", "aria-label", "label"];
const isWords = (s) => /[A-Za-z]{3,}/.test(s);
const T_NAMES = ["t", "tr", "N_"];
// text built from a plain string or a template, wherever it sits in an expression, unless t() receives it
const looseText = (path) => {
  const found = [];
  const check = (p) => {
    const n = p.node;
    const text = n.type === "StringLiteral" ? n.value : n.type === "TemplateLiteral" ? n.quasis.map((q) => q.value.cooked).join("…") : "";
    // compared values ("a" === b) and arguments of a function are not shown as they are
    if (isWords(text) && !p.findParent((x) => x === path)?.isBinaryExpression() && !["BinaryExpression", "CallExpression", "MemberExpression", "ObjectProperty"].includes(p.parent.type)) found.push(text);
  };
  if (["StringLiteral", "TemplateLiteral"].includes(path.node?.type)) check(path);
  else path.traverse?.({ StringLiteral: check, TemplateLiteral: check });
  return found;
};
// Names, values the API stores, SVG paths, and lists kept in English on purpose (countries: constants/countries.js)
const NOT_TEXT = /countries\.js|Stack Overflow|X \(Twitter\)|Driver License$|^\S+ [MLC]-?[\d.]+[ ,-]/;
const loose = [];
// What {expression} between two tags writes on the page: English in it, a label map read without
// t() ({STATUS[x]}), or a value of the database shown as it is ({order.status})
const CODES = /^(status|kind|role|workspaceRole|type|targetType|severity|priority|decision|paymentStatus|paymentMethod|reason)$/;
const written = (n) => {
  if (!n) return [];
  if (n.type === "StringLiteral") return isWords(n.value) && !/^(freely|Slah|Esc)$/.test(n.value) ? [n.value] : [];
  if (n.type === "ConditionalExpression") return [...written(n.consequent), ...written(n.alternate)];
  if (n.type === "LogicalExpression") return [...(n.operator === "&&" ? [] : written(n.left)), ...written(n.right)];
  if (n.type === "TemplateLiteral") return [...n.quasis.map((q) => q.value.cooked).filter(isWords), ...n.expressions.flatMap(written)];
  if (["MemberExpression", "OptionalMemberExpression"].includes(n.type)) {
    const map = n.computed ? n : n.object;
    if (map.computed && /^[A-Z_]{4,}$/.test(map.object?.name || "")) return [`${map.object.name}[…]`];
    return !n.computed && CODES.test(n.property.name) && n.property.name !== "reason" ? [`.${n.property.name}`] : [];
  }
  if (n.type === "CallExpression" && /^replace/.test(n.callee.property?.name || "")) return written(n.callee.object).concat(CODES.test(n.callee.object.property?.name || "") ? ["a code"] : []);
  return [];
};
for (const f of files) {
  const src = readFileSync(f, "utf8");
  let ast;
  try {
    ast = parse(src, { sourceType: "module", plugins: ["jsx"] });
  } catch (e) {
    unparsed.push(`${relative(SRC, f)}: ${e.message}`);
    continue;
  }
  const keys = new Set();
  const raw = [];
  const sentences = [];
  traverse(ast, {
    JSXText(p) {
      if (isWords(p.node.value)) raw.push(`${p.node.loc.start.line}: ${p.node.value.trim()}`);
    },
    // a sentence kept in a list or a map, to be shown elsewhere: N_("…") marks it for translation
    StringLiteral(p) {
      const v = p.node.value;
      const inList = ["ArrayExpression", "ObjectProperty", "ConditionalExpression"].includes(p.parent.type) && p.key !== "key";
      if (inList && !p.findParent((x) => x.isJSXAttribute()) && /^[A-Z][^/_]* [^/_]*[a-z]{2,}/.test(v) && !NOT_TEXT.test(`${relative(SRC, f)} ${v}`)) sentences.push([v, p.node.loc.start.line]);
    },
    JSXExpressionContainer(p) {
      if (["JSXElement", "JSXFragment"].includes(p.parent.type)) for (const text of written(p.node.expression)) raw.push(`${p.node.loc.start.line}: {${text}}`);
    },
    JSXAttribute(p) {
      const v = p.node.value;
      if (SHOWN_ATTRS.includes(p.node.name.name) && v?.type === "StringLiteral" && isWords(v.value)) raw.push(`${p.node.loc.start.line}: ${p.node.name.name}="${v.value}"`);
      if (SHOWN_ATTRS.includes(p.node.name.name) && v?.type === "JSXExpressionContainer") for (const text of looseText(p.get("value.expression"))) raw.push(`${p.node.loc.start.line}: ${p.node.name.name}={${text}}`);
    },
    // a default such as ({ title = "Reviews" }) must be a known key: the component translates it
    AssignmentPattern(p) {
      if (["title", "label", "placeholder", "text"].some((n) => p.node.left.name?.toLowerCase().endsWith(n)) && p.node.right.type === "StringLiteral" && isWords(p.node.right.value)) keys.add(p.node.right.value);
    },
    JSXOpeningElement(p) {
      if (p.node.name.name !== "Trans") return;
      const k = p.node.attributes.find((a) => a.name?.name === "i18nKey");
      if (k?.value?.type === "StringLiteral") keys.add(k.value.value);
    },
    CallExpression(p) {
      const c = p.node.callee;
      const isT = (c.type === "Identifier" && T_NAMES.includes(c.name)) || (c.type === "MemberExpression" && c.property.name === "t" && ["i18n", "i18next"].includes(c.object.name));
      const a = p.node.arguments[0];
      if (isT && a?.type === "StringLiteral") keys.add(a.value);
      const says = c.type === "MemberExpression" ? c.object.name === "toast" : ["askConfirm", "askText"].includes(c.name);
      if (says && a) for (const text of looseText(p.get("arguments.0"))) raw.push(`${p.node.loc.start.line}: ${text}`);
    },
  });
  // (a catalogue value or a key used elsewhere is fine)
  loose.push(...sentences.map(([v, line]) => [relative(SRC, f), v, line]));
  if (keys.size) keysByFile.set(relative(SRC, f), keys);
  if (raw.length) rawByFile.set(relative(SRC, f), raw);
}
// Catalog values (categories, specialties, wilayas) are stored in English and shown translated
const catalog = await import(new URL("../src/constants/catalog.js", import.meta.url));
const catalogKeys = new Set([...Object.keys(catalog.CATEGORIES), ...Object.values(catalog.CATEGORIES).flat(), ...(catalog.WILAYAS || []), ...(catalog.PRODUCT_CATEGORIES || [])]);
keysByFile.set("constants/catalog.js", catalogKeys);
const all = new Set([...keysByFile.values()].flatMap((s) => [...s]));
for (const [f, v, line] of loose) if (!all.has(v)) rawByFile.set(f, [...(rawByFile.get(f) || []), `${line}: "${v}" (mark it with N_)`]);
const dicts = Object.fromEntries(LANGS.map((l) => [l, JSON.parse(readFileSync(join(SRC, "i18n", `${l}.json`), "utf8"))]));
// a key with plural forms is translated as key_one / key_other / …
const has = (dict, k) => Boolean(dict[k]) || Object.keys(dict).some((x) => x.startsWith(`${k}_`));
const args = process.argv.slice(2);

if (args[0] === "--missing") {
  const dict = dicts[args[1]];
  const scope = args[2] ? [...(keysByFile.get(args[2]) || [])] : [...all];
  console.log(JSON.stringify(Object.fromEntries(scope.filter((k) => !has(dict, k)).map((k) => [k, ""])), null, 2));
  process.exit(0);
}

const pct = (a, b) => (b ? `${((100 * a) / b).toFixed(0)} %` : "—");
console.log(`Keys in the code: ${all.size}`);
for (const l of LANGS) {
  const done = [...all].filter((k) => has(dicts[l], k)).length;
  const unused = Object.keys(dicts[l]).filter((k) => !all.has(k) && !all.has(k.replace(/_(zero|one|two|few|many|other)$/, "")));
  if (args.includes("--unused")) console.log(unused);
  console.log(`${l}: ${done}/${all.size} translated (${pct(done, all.size)})${unused.length ? `, ${unused.length} unused` : ""}`);
}
let failed = false;
// English is the key itself, so a counted sentence needs its plural there too ("3 tasks", not "3 task")
const english = JSON.parse(readFileSync(join(SRC, "i18n", "en.json"), "utf8"));
const singular = Object.keys(dicts.fr).filter((k) => k.endsWith("_other") && all.has(k.slice(0, -6)) && !english[k]);
if (singular.length) {
  failed = true;
  console.log(`English sentences without a plural (en.json): ${singular.map((k) => `\n  ${k}`).join("")}`);
}
const incomplete = [...keysByFile].filter(([, keys]) => LANGS.some((l) => [...keys].some((k) => !has(dicts[l], k))));
console.log(`\nFiles with untranslated keys: ${incomplete.length}`);
for (const [f, keys] of incomplete) {
  failed = true;
  const line = LANGS.map((l) => `${l} ${pct([...keys].filter((k) => has(dicts[l], k)).length, keys.size)}`);
  console.log(`  ${f.padEnd(56)} ${String(keys.size).padStart(4)} keys  ${line.join("  ")}`);
}
console.log(`Files that could not be parsed: ${unparsed.length}`);
for (const u of unparsed) {
  failed = true;
  console.log(`  ${u}`);
}
console.log(`Files with text outside t(): ${rawByFile.size}`);
for (const [f, raw] of rawByFile) {
  failed = true;
  console.log(`  ${f}`);
  for (const r of raw) console.log(`    ${r}`);
}
// What the API says (api/ is not there in the Docker build: nothing to compare)
const { found: said, titles } = readServer();
// trades named in "works as {{1}}" and "needs a {{1}}": their names are values of the book
const trades = said.size ? (await import(new URL("../../api/services/ai/lexicon.js", import.meta.url))).CONCEPTS.map((c) => c.role.en.toLowerCase()) : [];
const slots = (s) => (s.match(/\{\{\d\}\}/g) || []).sort().join();
let unsaid = 0;
for (const l of said.size ? LANGS : []) {
  const { texts, values } = JSON.parse(readFileSync(join(SRC, "i18n", `server.${l}.json`), "utf8"));
  for (const trade of trades.filter((x) => !values[x])) {
    unsaid += 1;
    console.log(`  ${l}: missing trade in "values": ${trade}`);
  }
  for (const [s, where] of said) {
    if (texts[s] && slots(texts[s]) === slots(s)) continue;
    unsaid += 1;
    console.log(`  ${l}: ${texts[s] ? "values differ" : "missing"}: ${s}  (${where.join(", ")})`);
  }
  const old = Object.keys(texts).filter((s) => !said.has(s));
  if (old.length) console.log(`  ${l}: ${old.length} sentence(s) the API no longer says: ${old.slice(0, 5).join(" | ")}`);
}
console.log(`Sentences of the API without a translation: ${unsaid} (of ${said.size})`);
if (unsaid) failed = true;
if (said.size && !titleBookIsCurrent(titles, LANGS)) {
  failed = true;
  console.log("api/i18n/notifications.json is out of date: run node scripts/server-texts.mjs --titles");
}
if (args.includes("--strict") && failed) {
  console.error("\nWrap the text in t() and add it to every language: run with --missing <lang> [file].");
  process.exit(1);
}
