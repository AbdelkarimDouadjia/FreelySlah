// Platform agents. Each one is code reviewed and versioned here, not uploaded by users, so an agent
// can only do what its `run` function does: no shell, no network beyond the configured AI provider,
// no database access. `run` receives the validated input and a signal that stops it (pass it to anything
// awaited), and returns a structured output. Hiring, paying, messaging and publishing are not available to any agent.
import { z } from "zod";
import env from "../../config/env.js";
import { analyzeRequirements } from "../ai/index.js";
import { activeProvider } from "../ai/providers.js";
import { compute } from "./compute.js";
import { MAX_ROWS } from "./table.js";

const NO_ACCESS = ["hire", "pay", "message", "publish", "other_projects", "files", "network"];

/** Human-readable engine for the catalog: what will really produce the output on this server. */
const briefEngine = () => {
  const p = activeProvider();
  return p ? { kind: "ai", label: "AI model (Anthropic), with the rules engine as fallback" } : { kind: "rules", label: "Rules engine (no AI model is configured on this server)" };
};

// ---------- 1. Brief analyst ----------
const briefInput = z.object({
  title: z.string().trim().min(3, "Add a title of at least 3 characters").max(200),
  description: z.string().trim().max(6000).default(""),
  budget: z.coerce.number().int().positive().max(1e10).optional(),
});

const briefAnalyst = {
  code: "brief-analyst",
  version: "1.0.0",
  name: "Brief analyst",
  owner: "FreelySlah",
  category: "Project planning",
  summary: "Reads a project brief and returns a structured plan: what is to be delivered, the skills and roles it needs, how the budget could be split, the questions still open and the risks.",
  inputs: [
    { name: "title", label: "Project title", type: "text", required: true, max: 200 },
    { name: "description", label: "What you want, in your own words", type: "longtext", required: false, max: 6000 },
    { name: "budget", label: "Budget (DZD)", type: "number", required: false },
  ],
  outputs: ["Summary", "Deliverables", "Skills", "Roles with a budget split", "Open questions", "Risks"],
  languages: ["en", "fr", "ar", "darija"],
  permissions: ["read:input"],
  projectPermissions: ["read:project"],
  cannot: NO_ACCESS,
  expectedTime: "Usually under 30 seconds",
  cost: { model: "included", amountDZD: 0, note: "Included while agents are in preview." },
  humanReview: "required",
  integrations: [],
  limitations: [
    "It plans; it does not price the market. Budget splits are suggestions.",
    "It never invents amounts or dates you did not give: it asks instead.",
    "Without an AI model it recognises needs from a fixed vocabulary, so unusual projects get fewer details.",
  ],
  evaluation: null,
  timeoutMs: Math.max(5000, (env.AI_TIMEOUT_MS || 20000) + 5000),
  engine: briefEngine,
  input: briefInput,
  fromProject: (p) => ({ title: p.title, description: String(p.description || "").slice(0, 6000), budget: p.budget || undefined }),
  run: async (input, { signal } = {}) => {
    const a = await analyzeRequirements(input, { signal });
    return {
      engine: a.source === "ai" ? `ai:${a.provider || "model"}` : "rules",
      output: {
        language: a.language,
        summary: a.summary,
        deliverables: a.deliverables,
        skills: a.skills,
        category: a.category,
        roles: a.roles.map((r) => ({ title: r.title, skills: r.skills, budgetShare: r.budgetShare, budget: r.budget })),
        constraints: a.constraints,
        questions: a.questions.map((q) => ({ id: q.id, question: q.question, why: q.why })),
        risks: a.risks,
      },
    };
  },
};

// ---------- 2. Delivery checker ----------
// Deterministic: compares a delivery note with the list of requirements, word by word. It tells the
// client which requirements the delivery mentions, which it mentions partly and which it never
// mentions, so they know where to look. It does not judge quality, and says so.
const STOP = new Set(
  "the and for with that this from into your our are was were will have has had not but all any can its out use per via les des une pour avec dans sur par aux est sont pas que qui plus tout tous elle ils nous vous leur ses son mes mon من في على إلى عن مع هذا هذه التي الذي أن كان كانت".split(" ")
);
export const normalise = (s) =>
  String(s || "")
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "") // Latin accents
    .replace(/[ً-ْـ]/g, "") // Arabic diacritics and tatweel
    .replace(/[إأآ]/g, "ا")
    .replace(/ة/g, "ه")
    .replace(/ى/g, "ي");
const words = (s) => [...new Set(normalise(s).split(/[^\p{L}\p{N}]+/u).filter((w) => w.length >= 3 && !STOP.has(w)))];
const stem = (w) => (w.length > 5 ? w.slice(0, 5) : w);

const checkerInput = z.object({
  requirements: z
    .string()
    .trim()
    .min(3, "List at least one requirement")
    .max(4000)
    .refine((s) => s.split(/\n+/).filter((l) => l.trim()).length <= 40, "List at most 40 requirements"),
  delivery: z.string().trim().min(3, "Paste the delivery note").max(8000),
});

const deliveryChecker = {
  code: "delivery-checker",
  version: "1.0.0",
  name: "Delivery checker",
  owner: "FreelySlah",
  category: "Quality assurance",
  summary: "Compares a delivery note with your list of requirements and shows which ones it covers, which it covers partly, and which it never mentions.",
  inputs: [
    { name: "requirements", label: "Requirements, one per line", type: "longtext", required: true, max: 4000 },
    { name: "delivery", label: "The delivery note or description you received", type: "longtext", required: true, max: 8000 },
  ],
  outputs: ["Each requirement marked addressed, partly addressed or not mentioned", "The words that matched and those missing"],
  languages: ["en", "fr", "ar"],
  permissions: ["read:input"],
  projectPermissions: null,
  cannot: NO_ACCESS,
  expectedTime: "A second",
  cost: { model: "included", amountDZD: 0, note: "Included while agents are in preview." },
  humanReview: "required",
  integrations: [],
  limitations: [
    "It matches words, not meaning: a requirement described in other words can show as not mentioned.",
    "It checks what the note says, not the work itself. Open the files before you accept a delivery.",
  ],
  evaluation: null,
  timeoutMs: 5000,
  engine: () => ({ kind: "rules", label: "Rules engine (word matching, no AI model)" }),
  input: checkerInput,
  fromProject: null,
  run: async ({ requirements, delivery }) => {
    const have = new Set(words(delivery).map(stem));
    const items = requirements
      .split(/\n+/)
      .map((l) => l.replace(/^[\s\-*•\d.)]+/, "").trim())
      .filter(Boolean)
      .map((requirement) => {
        const ws = words(requirement);
        const matched = ws.filter((w) => have.has(stem(w)));
        const share = ws.length ? matched.length / ws.length : 0;
        return {
          requirement: requirement.slice(0, 300),
          status: share >= 0.6 ? "addressed" : share >= 0.3 ? "partly" : "not_mentioned",
          matched,
          missing: ws.filter((w) => !matched.includes(w)),
        };
      });
    const count = (s) => items.filter((i) => i.status === s).length;
    return {
      engine: "rules",
      output: { items, totals: { addressed: count("addressed"), partly: count("partly"), not_mentioned: count("not_mentioned") } },
    };
  },
};

// ---------- 3. Data analyst ----------
const DATA_MAX = 200000;
const analystInput = z.object({
  data: z
    .string()
    .trim()
    .min(3, "Add the table to analyse")
    .max(DATA_MAX, "This table is too long. Send at most 200,000 characters.")
    .refine((s) => s.split(/\r\n?|\n/).filter((l) => l.trim()).length >= 2, "The table needs a first line with the column names and at least one row"),
  groupBy: z.string().trim().max(80).optional(),
  measure: z.string().trim().max(80).optional(),
});

const dataAnalyst = {
  code: "data-analyst",
  version: "1.1.0",
  name: "Data analyst",
  owner: "FreelySlah",
  category: "Data and reports",
  summary: "Reads a table such as a sales list, checks it for mistakes, then adds it up: totals, averages, the biggest groups and how the numbers change over time.",
  inputs: [
    { name: "data", label: "The table: paste it, or choose an Excel or CSV file", type: "longtext", required: true, max: DATA_MAX, accept: "table" },
    { name: "groupBy", label: "Column to group by", type: "text", required: false, max: 80 },
    { name: "measure", label: "Column to add up", type: "text", required: false, max: 80 },
  ],
  outputs: ["Totals, averages and extremes for each column", "Mistakes found, with their row numbers", "Totals by group and over time", "A report you can print or open in Excel"],
  languages: ["en", "fr", "ar"],
  permissions: ["read:input"],
  projectPermissions: null,
  cannot: NO_ACCESS,
  expectedTime: "A few seconds",
  cost: { model: "included", amountDZD: 0, note: "Included while agents are in preview." },
  humanReview: "required",
  integrations: [],
  limitations: [
    `It reads one table of at most ${MAX_ROWS.toLocaleString("en-US")} rows, with the column names on the first line.`,
    "It calculates and points out; it does not explain why a number went up or down.",
    "It counts phone numbers and emails but does not repeat them, unless you group by that column.",
    "When a number or a date can be read two ways, it says which way it chose. Check that before you use the totals.",
  ],
  // what a team role may ask for and still be held by this agent (seats.js)
  roleSkills: {
    en: ["Data analysis", "Sales analysis", "Reporting", "Sales reporting", "Sales report", "Data checking", "Descriptive statistics"],
    fr: ["Analyse de données", "Analyse des données", "Analyse des ventes", "Rapport des ventes", "Rapports", "Contrôle des données", "Statistiques descriptives"],
    ar: ["تحليل البيانات", "تحليل المبيعات", "تقارير", "تقرير المبيعات", "التحقق من البيانات"],
  },
  evaluation: "All 72 figures were right on 8 tables made for this test, in French, English and Arabic number formats.",
  timeoutMs: 60000,
  engine: () => ({ kind: "rules", label: "Plain calculation (no AI model)" }),
  input: analystInput,
  fromProject: null,
  run: async (input, { signal } = {}) => ({ engine: "rules", output: await compute("table", input, { signal }) }),
};

// ---------- 4. Document reader ----------
const DOCUMENT_MAX = 100000;
const readerInput = z.object({
  text: z.string().trim().min(20, "Add the document to read (at least 20 characters)").max(DOCUMENT_MAX, "This document is too long. Send at most 100,000 characters."),
});

const documentReader = {
  code: "document-reader",
  version: "1.0.0",
  name: "Document reader",
  owner: "FreelySlah",
  category: "Documents",
  summary: "Reads a specification or a contract and lists what it asks for, the dates, the amounts and what is still undecided, each with the line it comes from.",
  inputs: [{ name: "text", label: "The document: paste it, or choose a Word or text file", type: "longtext", required: true, max: DOCUMENT_MAX, accept: "document" }],
  outputs: ["Every requirement, marked must, must not, should or listed", "Dates and amounts, with their line", "Points still undecided", "What the document does not say"],
  languages: ["en", "fr", "ar"],
  permissions: ["read:input"],
  projectPermissions: ["read:project"],
  cannot: NO_ACCESS,
  expectedTime: "A few seconds",
  cost: { model: "included", amountDZD: 0, note: "Included while agents are in preview." },
  humanReview: "required",
  integrations: [],
  limitations: [
    "It finds requirements by their wording (must, should, a list under a title such as Deliverables). One written another way can be missed.",
    "It copies the document's own sentences. It does not judge them and gives no legal advice.",
    "It reads text only: not scanned pages, drawings or pictures.",
  ],
  roleSkills: {
    en: ["Document analysis", "Document review", "Requirements extraction", "Requirements list", "Specification review"],
    fr: ["Analyse de documents", "Lecture de documents", "Extraction des exigences", "Liste des exigences", "Analyse du cahier des charges"],
    ar: ["تحليل الوثائق", "قراءة الوثائق", "استخراج المتطلبات", "قائمة المتطلبات"],
  },
  evaluation: "On 8 documents we wrote and never used to adjust it, it found 41 of 53 requirements and invented none. It lists the sentences it could not classify, so you can see what it missed. All 16 dates and amounts were right.",
  timeoutMs: 60000,
  engine: () => ({ kind: "rules", label: "Rules engine (text patterns, no AI model)" }),
  input: readerInput,
  fromProject: (p) => ({ text: `${p.title}\n\n${p.description || ""}`.slice(0, DOCUMENT_MAX) }),
  run: async (input, { signal } = {}) => ({ engine: "rules", output: await compute("document", input, { signal }) }),
};

export const AGENTS = [briefAnalyst, documentReader, dataAnalyst, deliveryChecker];
export const getAgent = (code) => AGENTS.find((a) => a.code === code) || null;

/** The public description of an agent: everything but its code. */
export const describe = (a) => ({
  code: a.code,
  version: a.version,
  name: a.name,
  owner: a.owner,
  category: a.category,
  summary: a.summary,
  inputs: a.inputs,
  outputs: a.outputs,
  languages: a.languages,
  permissions: a.permissions,
  projectPermissions: a.projectPermissions,
  cannot: a.cannot,
  expectedTime: a.expectedTime,
  cost: a.cost,
  humanReview: a.humanReview,
  integrations: a.integrations,
  limitations: a.limitations,
  evaluation: a.evaluation,
  roleSkills: (a.evaluation && a.roleSkills) || null, // by language
  engine: a.engine(),
  acceptsProject: Boolean(a.fromProject),
});
