// The document reader's work: finds, in a specification or a contract, what is asked for, the dates,
// the amounts and what is still open, and says on which line each one is. It copies the document's own
// sentences and never rewrites them, so nothing in the result can be invented.
import { detectLanguage, findAmounts, normalize } from "../ai/lexicon.js";

const MAX = 80; // of each kind; more than that is a document to split, not a list to review

// an Arabic word may carry the usual prefixes ("والمطلوب", "الضروري")
const words = (list) => new RegExp(`(?<![\\p{L}])(?:${list.map((w) => (/^[ء-ي]/.test(w) ? `[وفبل]?(?:ال)?${w}` : w)).join("|")})(?![\\p{L}])`, "u");
// Matched on normalised text: no accents, no Arabic diacritics, alef and ya unified (services/ai/lexicon.js)
// in a contract, what a party will do is what it has to do
const PARTY_EN = "(?:client|customer|developer|freelancer|contractor|provider|seller|supplier)s?";
const PARTY_FR = "(?:client|prestataire|developpeur|freelance|vendeur|fournisseur)";
const NEVER = words(["(?:must|should|shall|may|can|will) never", "must not", "shall not", "may not", "cannot", "can't", "do not", "don't", "(?:is|are) not allowed", "(?:is|are) forbidden", "ne doi(?:t|vent) (?:pas|jamais)", "ne devra(?:it|ient)? (?:pas|jamais)", "ne devront (?:pas|jamais)", "interdit(?:e|s|es)?", "ne faut (?:pas|jamais)", "en aucun cas", "ne peu(?:t|vent) (?:pas|en aucun cas)", "n'(?:est|sont) (?:pas |en aucun cas )?(?:autorise|permis)(?:e|s|es)?", "لا يجب", "لا يجوز", "يجب الا", "يجب ان لا", "ممنوع", "يمنع", "لا يسمح", "لا يمكن", "لا ت(?:ستعمل|ستخدم|نشر|ضع|غير)[\\p{L}]*", "ماشي لازم"]);
const MUST = words(["must", "shall", "has to", "have to", "needs? to", "is required", "are required", "mandatory", "you are required to", "(?:is|are) to be", "make sure", "ensure", "we (?:expect|need|want|require)", "please(?! note)", `${PARTY_EN} will`, "doi(?:t|vent)", "devra", "devront", "il faut", "il faudra", "(?:est|sont) tenu(?:e|s|es)? de", "(?:sera|seront|aura|auront)(?! lieu)", "(?:est|sont) inclus(?:e|es)?", "(?:est|sont) a fournir", "necessaires?", "s'engage(?:nt)? a", `${PARTY_FR}s? \\p{L}+r(?:a|ont)`, "obligatoires?", "obligatoirement", "exige(?:e|s|es|r)?", "requis(?:e|es)?", "يجب", "لا بد", "يلزم", "مطلوب(?:ه)?", "ضروري(?:ه)?", "الزامي(?:ه)?", "لازم", "نريد", "نحتاج", "[يت]لتزم", "[يت]تعين", "[يت]شترط", "[يت]رجي", "الرجاء", "علي [\\p{L}]+ ان", "lazem"]);
const SHOULD = words(["should", "ideally", "preferably", "nice to have", "if possible", "(?:we )?would like", "we(?:'d)? prefer", "would be (?:nice|good|useful|welcome|great)", "devrait", "devraient", "idealement", "de preference", "souhait(?:e|es|ee|ees|able|ables)", "si possible", "(?:nous )?aimerions", "on aimerait", "(?:nous preferons|on prefere)", "serai(?:t|ent) (?:bien|bon|utile|preferable|un plus|apprecie[es]*)", "يستحسن", "[ين]فضل", "نرغب", "نود", "نتمني", "حبذا", "ينبغي", "من الافضل", "ان امكن"]);
// A sentence that starts with an order: "Remove every duplicate", "Prévoir un deuxième appareil"
const ORDER = /^(?:remove|add|use|send|provide|deliver|include|make|create|keep|check|replace|translate|write|design|build|prepare|follow|respect|supply|ajoute[rz]|utilise[rz]|envoye[rz]|fourni[rs]|livre[rz]|prevo(?:ir|yez)|cree[rz]|garde[rz]|verifie[rz]|remplace[rz]|tradui(?:re|sez)|redige[rz]|respecte[rz]|remett(?:re|ez)|supprime[rz])\s/;
const FORBID = /^(?:never|avoid|pas d[e'u]|jamais|ne jamais|aucune?|بدون|دون)(?!\p{L})/u;
const LISTED = words(["requirements?", "deliverables?", "scope", "features?", "what we need", "livrables?", "exigences?", "besoins?", "fonctionnalites?", "perimetre", "prestations?", "المتطلبات", "المطلوب", "المخرجات", "التسليمات", "الخصائص", "الوظائف", "نطاق العمل"]);
const OPEN = words(["tbd", "tbc", "to be (?:defined|confirmed|decided|agreed)", "not decided yet", "a (?:definir|confirmer|preciser|voir|valider)", "reste a", "يحدد لاحقا", "تحدد لاحقا", "سيتم تحديد[\\p{L}]*", "غير محدد", "للتاكيد"]);

const MONTHS = [
  ["january", "janvier", "يناير", "جانفي", "jan"],
  ["february", "fevrier", "فبراير", "فيفري", "feb", "fev"],
  ["march", "mars", "مارس", "mar"],
  ["april", "avril", "ابريل", "افريل", "apr", "avr"],
  ["may", "mai", "مايو", "ماي"],
  ["june", "juin", "يونيو", "جوان", "jun"],
  ["july", "juillet", "يوليو", "جويليه", "jul", "juil"],
  ["august", "aout", "اغسطس", "اوت", "aug"],
  ["september", "septembre", "سبتمبر", "sept", "sep"],
  ["october", "octobre", "اكتوبر", "oct"],
  ["november", "novembre", "نوفمبر", "nov"],
  ["december", "decembre", "ديسمبر", "dec"],
];
const MONTH = MONTHS.flat().sort((a, b) => b.length - a.length).join("|");
const monthOf = (name) => MONTHS.findIndex((m) => m.includes(name)) + 1;
const iso = (y, m, d) => {
  const at = new Date(Date.UTC(y, m - 1, d));
  return m >= 1 && at.getUTCMonth() === m - 1 && at.getUTCDate() === d ? at.toISOString().slice(0, 10) : null;
};
const DATES = [
  [/(?<!\d)(20\d\d)-(\d\d?)-(\d\d?)(?!\d)/g, (m) => iso(+m[1], +m[2], +m[3])],
  [/(?<!\d)(\d\d?)[/.](\d\d?)[/.](20\d\d)(?!\d)/g, (m) => iso(+m[3], +m[2], +m[1])], // day first, as written in Algeria
  [new RegExp(`(?<!\\d)(\\d\\d?)(?:er|st|nd|rd|th)?\\s+(?:of\\s+|de\\s+)?(${MONTH})\\.?,?\\s+(20\\d\\d)`, "gu"), (m) => iso(+m[3], monthOf(m[2]), +m[1])],
  [new RegExp(`(?<![\\p{L}])(${MONTH})\\.?\\s+(\\d\\d?)(?:st|nd|rd|th)?,?\\s+(20\\d\\d)`, "gu"), (m) => iso(+m[3], monthOf(m[1]), +m[2])],
];
const digits = (s) => s.replace(/[٠-٩]/g, (d) => d.charCodeAt(0) - 0x660);

// every repetition is bounded: a hostile text of digits or letters must not make the search quadratic
const FOREIGN = /(?:(€|\$|£)\s?(\d[\d\s.,]{0,24})|(?<![\d.,])(\d[\d\s.,]{0,24})(€|\$|£|eur(?:os?)?|usd|dollars?|gbp)(?![\p{L}]))/giu;
const CURRENCY = { "€": "EUR", eur: "EUR", euro: "EUR", euros: "EUR", $: "USD", usd: "USD", dollar: "USD", dollars: "USD", "£": "GBP", gbp: "GBP" };
const amountsIn = (line) => {
  const out = findAmounts(line).map((a) => ({ amount: a.amount, currency: "DZD", unsure: Boolean(a.ambiguous) }));
  for (const m of digits(line).matchAll(FOREIGN)) {
    const n = Number((m[2] || m[3]).trim().replace(/[.,](?=\d{3}(?:\D|$))|\s/g, "").replace(",", ".").replace(/[.]$/, ""));
    if (n > 0) out.push({ amount: n, currency: CURRENCY[(m[1] || m[4]).toLowerCase()], unsure: false });
  }
  return out;
};

const BULLET = /^\s*(?:[-*•–▪◦‣]|\d{1,2}[.)]|[a-z][.)])\s+/i;
const NUMBERED = /^\s*\d{1,2}[.)]\s/;
const ENDED = /[.!?؟]$/;
const count = (s) => s.split(/\s+/).length;
/** The title a line holds, or null. `at` is its place: { first, alone (a blank line above), joined (text right below), items (among numbered items), afterTitle }. */
const titleOf = (raw, at) => {
  const s = raw.trim();
  if (/^#{1,6}\s/.test(s)) return s.replace(/^#+\s*/, "").replace(/:$/, "");
  if (/^(article|section|chapitre|chapter|المادة|البند|الفصل)\s+[\dIVX]+/i.test(s) && s.length <= 90) return s.replace(/[:：]$/, "");
  if (s.length > 90 || (BULLET.test(raw) && !NUMBERED.test(raw)) || at.items) return null;
  const text = s.replace(/^\d+(\.\d+)*[.)]?\s+/, "");
  if (/[:：]$/.test(s)) return text.replace(/[:：]$/, "");
  if (ENDED.test(s)) return null;
  if (at.first && count(s) <= 12) return text;
  if (text !== s && s.length <= 60 && !MUST.test(normalize(s))) return text;
  const letters = s.replace(/[^\p{L}]/gu, "");
  if (letters.length > 3 && /\p{Lu}/u.test(letters) && letters === letters.toUpperCase() && !/\d{3}/.test(s)) return s;
  // "Livrables" on a line of its own, with the list right below it
  return at.alone && count(s) <= 4 && (LISTED.test(normalize(s)) || (at.joined && !at.afterTitle)) ? s : null;
};

const kindOf = (n) => {
  if (NEVER.test(n) || FORBID.test(n)) return "must_not";
  if (SHOULD.test(n) && !/(?<!\p{L})must(?!\p{L})/u.test(n)) return "should";
  return MUST.test(n) || ORDER.test(n) ? "must" : null;
};

export const readDocument = ({ text }) => {
  const lines = digits(String(text)).replace(/\r\n?/g, "\n").split("\n");
  const outline = [];
  const requirements = [];
  const dates = [];
  const amounts = [];
  const open = [];
  let section = null;
  let listing = false; // inside a section that lists what is asked for
  let inList = false; // …and its lines still look like a list, even without bullets
  let afterTitle = false;
  let left = 0; // found, but beyond the most the report lists
  const rest = []; // sentences that were not recognised as anything: shown, so a miss can be seen
  const seen = new Set();
  const add = (list, item, key) => {
    if (seen.has(key)) return;
    seen.add(key);
    if (list.length < MAX) list.push(item);
    else left += 1;
  };

  const written = lines.map((raw, i) => ({ raw, line: i + 1 })).filter((l) => l.raw.trim());
  written.forEach(({ raw, line }, i) => {
    const before = written[i - 1];
    const after = written[i + 1];
    const heading = titleOf(raw, {
      first: i === 0,
      alone: !before || line - before.line > 1,
      joined: after?.line === line + 1,
      items: NUMBERED.test(raw) && [before, after].some((x) => NUMBERED.test(x?.raw || "")),
      afterTitle,
    });
    afterTitle = Boolean(heading);
    if (heading) {
      section = heading.trim().slice(0, 120);
      // the document's own title ("Contrat de prestation") is not the title of a list
      listing = LISTED.test(normalize(section)) && (i > 0 || /[:：]$/.test(raw.trim()));
      inList = listing;
      if (outline.length < MAX) outline.push({ title: section, line });
    }
    const bullet = BULLET.test(raw);
    const body = raw.replace(BULLET, "").trim();
    if (!heading && !bullet && ENDED.test(body)) inList = false; // a full sentence: the list is over
    // a full stop ends a sentence only before a space, so "2.5" and "site.dz" stay whole
    for (const sentence of heading ? [] : body.split(/(?<=[.!?؟;])\s+/u)) {
      const s = sentence.trim();
      if (s.length < 4) continue;
      const n = normalize(s);
      const kind = kindOf(n) || ((listing && bullet) || inList ? "listed" : null);
      const item = { text: s.slice(0, 400), line };
      if (OPEN.test(n) || /\?\?|[?؟]$/.test(s)) add(open, item, `o${n}`);
      else if (kind) add(requirements, { ...item, kind, section }, `r${n}`);
      else if (bullet || count(s) >= 3) rest.push(item);
    }
    if (!/\d/.test(raw)) return; // no digit: neither a date nor an amount
    const flat = normalize(raw);
    for (const [pattern, read] of DATES) for (const m of flat.matchAll(pattern)) {
      const date = read(m);
      if (date) add(dates, { date, line, context: raw.trim().slice(0, 200) }, `d${date}${line}`);
    }
    for (const a of amountsIn(raw)) add(amounts, { ...a, line, context: raw.trim().slice(0, 200) }, `a${a.amount}${a.currency}${line}`);
  });
  dates.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : a.line - b.line));

  // a line quoted under Dates or Amounts is on the page already
  const quoted = new Set([...dates, ...amounts].map((x) => x.line));
  const unsorted = rest.filter((x) => !quoted.has(x.line));
  const missing = [];
  if (!requirements.length) missing.push("no_requirement");
  if (!dates.length) missing.push("no_date");
  if (!amounts.length) missing.push("no_amount");
  return {
    language: detectLanguage(text).language,
    lines: lines.length,
    words: String(text).split(/\s+/).filter(Boolean).length,
    outline,
    requirements,
    dates,
    amounts,
    open,
    unsorted: unsorted.slice(0, MAX),
    left: left + Math.max(0, unsorted.length - MAX),
    missing,
    contacts: (String(text).match(/(?<![\w.+-])[\w.+-]{1,64}@[\w-]{1,63}\.[\w.]{2,60}|(?<!\d)(?:\+213|0)[5-7](?:[\s.-]?\d){8}(?!\d)/g) || []).length,
  };
};
