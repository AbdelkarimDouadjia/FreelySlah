// Platform agents. Each one is code reviewed and versioned here, not uploaded by users, so an agent
// can only do what its `run` function does: no shell, no network beyond the configured AI provider,
// no database access. `run` receives the validated input and a signal that stops it (pass it to anything
// awaited), and returns a structured output. Hiring, paying, messaging and publishing are not available to any agent.
import { z } from "zod";
import env from "../../config/env.js";
import { analyzeRequirements } from "../ai/index.js";
import { activeProvider } from "../ai/providers.js";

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
const normalise = (s) =>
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

export const AGENTS = [briefAnalyst, deliveryChecker];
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
  engine: a.engine(),
  acceptsProject: Boolean(a.fromProject),
});
