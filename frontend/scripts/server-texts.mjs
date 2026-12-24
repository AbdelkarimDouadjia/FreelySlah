// The sentences the API sends to people: errors, answers and notifications. They are written in
// English in api/ and translated by the web app (src/i18n/serverText.js). A value inside a sentence
// becomes {{1}}, {{2}}…: `Only ${left} left` is "Only {{1}} left".
//
// A sentence is followed to where it is written: through a constant (also one imported from another
// file), a list of messages by state, a function that returns it, or a helper that is given it
// (`must(ok, "This time has passed.")`). What can't be followed is listed by `unread`.
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { parse } from "@babel/parser";
import traverseModule from "@babel/traverse";

const traverse = traverseModule.default || traverseModule;
const API = fileURLToPath(new URL("../../api/", import.meta.url));
const FOLDERS = ["controllers", "services", "middleware", "utils", "models"];
const SLOT = "\u0000";
const DEPTH = 6; // steps followed from a name to its text

const nameOf = (callee) => callee?.name || callee?.property?.name;
const isFn = (n) => /Function/.test(n?.type || "");
const numbered = (s) => {
  let i = 0;
  return s.replaceAll(SLOT, () => `{{${(i += 1)}}}`).trim();
};
const isWords = (s) => /[A-Za-z]{3,}/.test(s.replaceAll(SLOT, ""));

function reader() {
  const shared = new Map(); // exported constants and functions, by name
  const helpers = new Map(); // functions given a sentence: name → { file, index }

  /** What a function returns, nested functions left out. */
  const returned = (fn) => {
    if (fn.body.type !== "BlockStatement") return [fn.body];
    const out = [];
    const walk = (n) => {
      if (!n || typeof n !== "object") return;
      if (Array.isArray(n)) return n.forEach(walk);
      if (isFn(n)) return;
      if (n.type === "ReturnStatement") out.push(n.argument);
      else Object.entries(n).forEach(([k, v]) => k !== "loc" && walk(v));
    };
    walk(fn.body.body);
    return out;
  };

  /** The node a name stands for, or null. A helper's parameter marks the helper. */
  const behind = (name, ctx) => {
    const b = ctx.scope.getBinding(name);
    if (!b) return null;
    if (b.kind === "module") return shared.get(name) || null;
    if (b.kind === "param") {
      const fn = b.scope.path;
      const called = fn.node.id?.name || (fn.parentPath?.isVariableDeclarator() ? fn.parent.id.name : null);
      const index = fn.node.params.findIndex((p) => p === b.identifier || p.left === b.identifier);
      if (called && index >= 0) helpers.set(called, { file: ctx.file, index });
      return null;
    }
    const at = b.path;
    if (at.isFunctionDeclaration()) return { node: at.node, ctx: { ...ctx, scope: at.scope } };
    if (!at.isVariableDeclarator() || at.node.id.type !== "Identifier") return null;
    const pushed = b.referencePaths
      .filter((r) => r.parent.type === "MemberExpression" && r.parent.property.name === "push" && r.parentPath.parent.type === "CallExpression")
      .flatMap((r) => r.parentPath.parent.arguments);
    const node = pushed.length ? { type: "ArrayExpression", elements: [...(at.node.init?.elements || []), ...pushed] } : at.node.init;
    return node && { node, ctx: { ...ctx, scope: at.get("init").scope || at.scope } };
  };

  /** Every sentence an expression can be, with SLOT where a value goes; [] when it holds no text of its own. */
  const texts = (n, ctx, depth = 0) => {
    if (!n || depth > DEPTH) return [];
    const go = (x, c = ctx) => texts(x, c, depth + 1);
    const same = (x) => texts(x, ctx, depth);
    if (n.type === "StringLiteral") return [n.value];
    if (n.type === "ConditionalExpression") return [...same(n.consequent), ...same(n.alternate)];
    if (n.type === "LogicalExpression") return [...(n.operator === "&&" ? [] : same(n.left)), ...same(n.right)];
    if (n.type === "ArrayExpression") return n.elements.flatMap((x) => same(x?.type === "SpreadElement" ? x.argument : x));
    if (n.type === "BinaryExpression" && n.operator === "+") {
      const [a, b] = [n.left, n.right].map((x) => (same(x).length ? same(x) : [SLOT]));
      return a.flatMap((x) => b.map((y) => x + y));
    }
    if (n.type === "TemplateLiteral") {
      let out = [""];
      n.quasis.forEach((q, i) => {
        out = out.map((s) => s + q.value.cooked);
        const e = n.expressions[i];
        if (!e) return;
        const own = ["ConditionalExpression", "StringLiteral"].includes(e.type) ? same(e) : [];
        // a branch without text of its own is a value
        const options = e.type === "ConditionalExpression" && (!same(e.consequent).length || !same(e.alternate).length) ? [...own, SLOT] : own.length ? own : [SLOT];
        out = out.flatMap((s) => [...new Set(options)].map((o) => s + o));
      });
      return out;
    }
    if (n.type === "ArrowFunctionExpression") return returned(n).flatMap((x) => go(x));
    if (n.type === "Identifier") {
      const to = behind(n.name, ctx);
      return to ? go(to.node, to.ctx) : [];
    }
    if (n.type === "MemberExpression" && n.computed) {
      // MESSAGE[state], { accept: "…" }[answer]
      const to = n.object.type === "Identifier" ? behind(n.object.name, ctx) : { node: n.object, ctx };
      return to?.node.type === "ObjectExpression" ? to.node.properties.flatMap((p) => go(p.value, to.ctx)) : [];
    }
    if (n.type === "AwaitExpression") return same(n.argument);
    if (n.type === "CallExpression") {
      if (["trim", "slice", "join"].includes(n.callee.property?.name)) return go(n.callee.object);
      if (n.callee.property?.name === "map" && isFn(n.arguments[0])) return go(n.arguments[0]);
      const to = n.callee.type === "Identifier" ? behind(n.callee.name, ctx) : null;
      return to && isFn(to.node) ? returned(to.node).flatMap((x) => go(x, to.ctx)) : [];
    }
    return [];
  };
  return { texts, shared, helpers };
}

/** { found: Map sentence → the files that say it, titles: the notification titles among them, unread: places whose text can't be followed }. Empty where api/ is not there (the Docker build). */
export function readServer() {
  const found = new Map();
  const unread = new Set();
  const titles = new Set();
  const { texts, shared, helpers } = reader();
  const files = FOLDERS.filter((d) => existsSync(join(API, d))).flatMap((folder) =>
    readdirSync(join(API, folder), { recursive: true }).filter((x) => String(x).endsWith(".js")).map((f) => {
      const file = `${folder}/${String(f).replaceAll("\\", "/")}`;
      return { file, ast: parse(readFileSync(join(API, file), "utf8"), { sourceType: "module" }) };
    })
  );
  for (const { file, ast } of files) {
    traverse(ast, {
      ExportNamedDeclaration(path) {
        const d = path.get("declaration");
        if (isFn(d.node)) shared.set(d.node.id.name, { node: d.node, ctx: { scope: d.scope, file } });
        for (const v of d.isVariableDeclaration() ? d.get("declarations") : []) {
          if (v.node.init) shared.set(v.node.id.name, { node: v.node.init, ctx: { scope: v.get("init").scope, file } });
        }
      },
    });
  }
  const read = () => {
    for (const { file, ast } of files) {
      const add = (node, scope, must = false, kept = null) => {
        const all = texts(node, { scope, file });
        if (must && node && !all.length) unread.add(`${file}:${node.loc.start.line}`);
        all.filter(isWords).map(numbered).forEach((s) => {
          found.set(s, [...new Set([...(found.get(s) || []), file])]);
          kept?.add(s);
        });
      };
      traverse(ast, {
        CallExpression({ node, scope }) {
          const name = nameOf(node.callee);
          if (name === "createError") add(node.arguments[1], scope, true);
          const helper = node.callee.type === "Identifier" && helpers.get(name);
          if (helper && (helper.file === file || scope.getBinding(name)?.kind === "module")) add(node.arguments[helper.index], scope);
          // form checks: z.string().min(3, "Write a title")
          if (/^(min|max|length|regex|email|url|refine|int|positive|nonempty|enum|string|number)$/.test(node.callee.property?.name || "")) {
            for (const x of node.arguments) if (x.type === "StringLiteral" && x.value.includes(" ")) add(x, scope);
          }
          if (name === "log" && node.arguments.length > 3) add(node.arguments[3], scope); // the workspace's activity log
          if (/^notify/.test(name || "")) {
            for (const a of node.arguments.filter((x) => x.type === "ObjectExpression")) {
              for (const p of a.properties) if (["title", "message"].includes(p.key?.name)) add(p.value, scope, true, p.key.name === "title" ? titles : null);
            }
          }
        },
        // a notice made first and sent later has a title and a message too
        ObjectExpression({ node, scope }) {
          const of = (k) => node.properties.find((p) => p.key?.name === k)?.value;
          if (of("title") && of("message") && of("link")) add(of("title"), scope, false, titles);
          if (of("message")) add(of("message"), scope);
          if (of("description") && of("type") && file !== "services/pageMeta.js") add(of("description"), scope); // a line of the wallet
          if (of("error") && of("status")) add(of("error"), scope); // a run that stopped
        },
        // why someone is suggested, and what two people did together before
        VariableDeclarator(path) {
          if (["reasons", "relationships"].includes(path.node.id.name) && path.node.init) {
            const pushed = path.scope.getBinding(path.node.id.name).referencePaths
              .filter((r) => r.parent.property?.name === "push").flatMap((r) => r.parentPath.parent.arguments);
            [path.node.init, ...pushed].forEach((x) => add(x, path.get("init").scope));
          }
        },
        AssignmentExpression({ node, scope }) {
          if (node.left.name === "message") add(node.right, scope);
        },
      });
    }
  };
  read(); // finds the helpers
  unread.clear();
  read(); // and what they are given
  return { found, titles, unread: [...unread] };
}

// the states a title ends with ("Contract change accepted", "Status report: at risk")
const STATES = ["accepted", "approved", "cancelled", "declined", "expired", "rejected", "withdrawn", "on track", "at risk", "off track"];
const BOOK = join(API, "i18n/notifications.json");
/**
 * The notification titles with their translations, for the emails the API sends (api/services/notificationMail.js):
 * the few sentences of src/i18n/server.<lang>.json it needs, as api/ ships without the web app.
 */
export const titleBook = (titles, langs) => {
  const pick = (from, keys) => Object.fromEntries(keys.filter((k) => from[k]).map((k) => [k, from[k]]));
  const book = Object.fromEntries(langs.map((l) => {
    const { texts, values } = JSON.parse(readFileSync(fileURLToPath(new URL(`../src/i18n/server.${l}.json`, import.meta.url)), "utf8"));
    return [l, { values: pick(values, STATES), texts: pick(texts, [...titles].sort()) }];
  }));
  return `${JSON.stringify(book, null, 1)}\n`;
};
export const titleBookIsCurrent = (titles, langs) =>
  existsSync(BOOK) && readFileSync(BOOK, "utf8").replaceAll("\r\n", "\n") === titleBook(titles, langs);

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const { found, titles, unread } = readServer();
  if (process.argv.includes("--titles")) {
    mkdirSync(join(API, "i18n"), { recursive: true });
    writeFileSync(BOOK, titleBook(titles, ["fr", "ar"]));
    console.log(`${titles.size} notification titles written`);
  } else if (process.argv.includes("--unread")) console.log(unread.join("\n"));
  else for (const [s, where] of [...found].sort()) console.log(process.argv.includes("--files") ? `${s}\t${where.join(", ")}` : s);
}
