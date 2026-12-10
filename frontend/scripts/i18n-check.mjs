// Translation coverage. Every user-facing string is wrapped in t("English text") (or tr(...)); the
// English text is the key. This lists, per language, which keys have no translation.
//   node scripts/i18n-check.mjs                 # summary per language and per file
//   node scripts/i18n-check.mjs --missing ar    # the missing Arabic keys
//   node scripts/i18n-check.mjs --strict        # fail if a file in CORE misses a translation
import { readFileSync, readdirSync } from "node:fs";
import { join, relative } from "node:path";
import { parse } from "@babel/parser";
import traverseModule from "@babel/traverse";

const traverse = traverseModule.default || traverseModule;
const SRC = new URL("../src/", import.meta.url).pathname;
const LANGS = ["fr", "ar"];
// The flows translated in full; CI keeps them complete (see docs/I18N.md)
export const CORE = [
  "components/NavbarF/NavbarF.jsx",
  "components/NavbarF/Navigation.jsx",
  "components/section/Footer.jsx",
  "components/ui/index.jsx",
  "components/LanguageSwitcher.jsx",
  "components/PaymentMethods.jsx",
  "components/ListingLayout.jsx",
  "pages/Login/Login.jsx",
  "pages/Signup/Signup.jsx",
  "pages/ProjectForm/ProjectForm.jsx",
  "pages/Project/Project.jsx",
  "pages/ManageProjects/ProjectProposals.jsx",
  "pages/Orders/OrderDetails.jsx",
  "pages/Appointments/Appointments.jsx",
  "components/BookingPanel.jsx",
  "components/BookingSettings.jsx",
  "components/QuoteForm.jsx",
  "components/QuoteCard.jsx",
  "components/CustomOfferButton.jsx",
  "components/ShipmentPanel.jsx",
  "components/ReturnPanel.jsx",
  "pages/Supervisors/FindSupervisor.jsx",
  "pages/Supervisors/SupervisorPage.jsx",
  "pages/Settings/components/SupervisorProfile.jsx",
  "pages/Settings/components/Credentials.jsx",
  "pages/Wallet/Wallet.jsx",
  "pages/Product/Product.jsx",
  "pages/ManageProducts/ProductForm.jsx",
  "context/CartContext.jsx",
  "utils/format.js",
  "constants/catalog.js",
  "components/section/footer.js",
  "components/section/FooterHeader.jsx",
  "components/section/FooterSocial.jsx",
  "components/Banner/Banner.jsx",
  "pages/Home/Home.jsx",
  "pages/Home/Categories.jsx",
  "pages/Home/Services.jsx",
  "pages/Home/Testimonials.jsx",
  "components/cards/GigCard.jsx",
  "components/cards/ProductCard.jsx",
  "components/Distance.jsx",
  "components/ServiceBadges.jsx",
  "components/ServiceWhere.jsx",
  "pages/FindService/FindService.jsx",
  "pages/Service/Service.jsx",
  "pages/Profile/PublicProfile.jsx",
  "pages/Settings/components/Credentials.jsx",
  "pages/Settings/components/Availability.jsx",
  "components/TeamDiscovery.jsx",
  "components/ScheduleAgreement.jsx",
  "components/ReviewForm.jsx",
  "pages/Pay/Pay.jsx",
  "pages/Pay/MockPayment.jsx",
  "pages/Pay/PaymentResult.jsx",
  "pages/Orders/Orders.jsx",
  "pages/Notifications/Notifications.jsx",
];

const files = [];
const walk = (d) => readdirSync(d, { withFileTypes: true }).forEach((e) => (e.isDirectory() ? walk(join(d, e.name)) : /\.(jsx?|mjs)$/.test(e.name) && files.push(join(d, e.name))));
walk(SRC);

const keysByFile = new Map();
for (const f of files) {
  const src = readFileSync(f, "utf8");
  let ast;
  try {
    ast = parse(src, { sourceType: "module", plugins: ["jsx"] });
  } catch {
    continue;
  }
  const keys = new Set();
  traverse(ast, {
    JSXOpeningElement(p) {
      if (p.node.name.name !== "Trans") return;
      const k = p.node.attributes.find((a) => a.name?.name === "i18nKey");
      if (k?.value?.type === "StringLiteral") keys.add(k.value.value);
    },
    CallExpression(p) {
      const c = p.node.callee;
      const isT = (c.type === "Identifier" && ["t", "tr", "N_"].includes(c.name)) || (c.type === "MemberExpression" && c.property.name === "t" && ["i18n", "i18next"].includes(c.object.name));
      const a = p.node.arguments[0];
      if (isT && a?.type === "StringLiteral") keys.add(a.value);
    },
  });
  if (keys.size) keysByFile.set(relative(SRC, f), keys);
}
// Catalog values (categories, specialties, wilayas) are stored in English and shown translated
const catalog = await import(new URL("../src/constants/catalog.js", import.meta.url));
const catalogKeys = new Set([...Object.keys(catalog.CATEGORIES), ...Object.values(catalog.CATEGORIES).flat(), ...(catalog.WILAYAS || []), ...(catalog.PRODUCT_CATEGORIES || [])]);
keysByFile.set("constants/catalog.js", catalogKeys);
const all = new Set([...keysByFile.values()].flatMap((s) => [...s]));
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
  console.log(`${l}: ${done}/${all.size} translated (${pct(done, all.size)})${unused.length ? `, ${unused.length} unused` : ""}`);
}
let failed = false;
console.log("\nCore flows (must be complete):");
for (const f of CORE) {
  const keys = [...(keysByFile.get(f) || [])];
  const line = LANGS.map((l) => {
    const miss = keys.filter((k) => !has(dicts[l], k)).length;
    if (miss) failed = true;
    return `${l} ${pct(keys.length - miss, keys.length)}`;
  });
  console.log(`  ${f.padEnd(48)} ${String(keys.length).padStart(4)} keys  ${line.join("  ")}`);
}
if (args.includes("--strict") && failed) {
  console.error("\nA core file has untranslated strings: run with --missing <lang> <file>.");
  process.exit(1);
}
