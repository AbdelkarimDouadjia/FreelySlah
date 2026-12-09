// Requirements analysis without any AI provider: turns a brief into needs, roles, constraints,
// clarification questions and risks. The AI path (index.js) uses the same facts and the same
// post-processing, so both paths return the same shape and the same guarantees.
import { CATEGORIES, WILAYAS } from "../../config/catalog.js";
import { canonicalSkill, detectLanguage, findAmounts, findConcepts, findDeadline, findWilaya, mentions, normalize } from "./lexicon.js";
import { localeOf, question, QUESTION_IDS, risk, roleTitle, summary } from "./questions.js";

export const MAX_QUESTIONS = 5;
const MAX_ROLES = 6;
const LOW_BUDGET_PER_ROLE = 15000; // DZD; a rough floor for a useful freelance job, not market data
const ARABIC_LOCALES = new Set(["ar", "darija"]);
/** "150 000 DZD"; in Arabic script "150 000 دج", isolated left-to-right so it isn't reordered inside RTL text. */
const dzd = (n, locale = "en") => {
  const digits = Math.round(n).toLocaleString("fr-FR").replace(/[\u202f\u00a0]/g, " ");
  return ARABIC_LOCALES.has(locale) ? `\u2066${digits} دج\u2069` : `${digits} DZD`;
};

const YES = /^(oui|yes|y|ok|bien sur|d'accord|نعم|اي|ايه|ih|iyeh|wah|ey)(?=$|[\s,.;:!،])/u;
const NO = /^(non|no|nope|pas besoin|aucun|لا|lala|la)(?=$|[\s,.;:!،])/u;

/**
 * The project form appends answered questions to the description as "question\n→ answer". The
 * question is our own words, not the client's: it only says something about the project when the
 * answer is yes ("Do you need hosting? → Yes"). After a no, neither line describes a need, and for
 * any other answer only the answer does.
 */
export const briefText = (description = "") => {
  const lines = String(description).split("\n");
  const out = [];
  for (let i = 0; i < lines.length; i++) {
    const next = lines[i + 1]?.trim() || "";
    if (next.startsWith("→")) {
      const answer = next.slice(1).trim();
      const a = normalize(answer);
      if (YES.test(a)) out.push(lines[i], answer);
      else if (!NO.test(a)) out.push(answer);
      i += 1;
      continue;
    }
    out.push(lines[i]);
  }
  return out.join("\n");
};

/** Facts read from the brief and the client's answers; deterministic, shared by every provider. */
export const readFacts = ({ title = "", description = "", budget = null, answers = [], uiLanguage = null }) => {
  const answered = new Map(answers.filter((a) => a?.id && String(a.answer || "").trim()).map((a) => [a.id, String(a.answer).trim()]));
  const answerText = [...answered.values()].join("\n");
  const text = `${title}\n${briefText(description)}\n${answerText}`;
  const lang = detectLanguage(`${title} ${description}`, uiLanguage);
  const concepts = findConcepts(text);

  // Budget: the form's field, else an answer, else an unambiguous amount in the text
  const fromAnswers = findAmounts([answered.get("budget_unit"), answered.get("budget")].filter(Boolean).join(" "));
  const inText = findAmounts(`${title} ${description}`);
  const firstSure = inText.find((a) => !a.ambiguous);
  const ambiguous = inText.find((a) => a.ambiguous);
  const budgetValue = Number(budget) > 0 ? Number(budget) : fromAnswers[0]?.amount || firstSure?.amount || null;

  const n = normalize(text);
  return {
    text,
    lang,
    locale: localeOf(lang),
    concepts,
    answered,
    budget: budgetValue,
    ambiguousBudget: !budgetValue && ambiguous ? ambiguous : null,
    deadline: findDeadline(text),
    location: findWilaya(text),
    onSite: concepts.some((c) => c.onSite),
    words: normalize(description).split(/\s+/).filter(Boolean).length,
    has: Object.fromEntries(Object.entries(mentions).map(([k, re]) => [k, re.test(n)])),
  };
};

/** Which questions apply, in priority order, without the answered ones. */
export const rulesQuestions = (f) => {
  const ids = new Set(f.concepts.map((c) => c.id));
  const software = f.concepts.some((c) => c.software);
  const digitalOutput = ["web", "ecommerce", "mobile", "brand", "social", "uiux"].some((id) => ids.has(id));
  const applies = {
    need: f.concepts.length === 0,
    budget_unit: Boolean(f.ambiguousBudget),
    deliverables: f.words < 25 && !(f.concepts.length && f.concepts.every((c) => c.onSite)),
    budget: !f.budget && !f.ambiguousBudget,
    deadline: !f.deadline,
    location: f.onSite && !f.location,
    platform: ids.has("mobile") && !ids.has("web") && !ids.has("ecommerce") && !f.has.platform,
    payments: ids.has("ecommerce") && !f.has.payment,
    size: f.concepts.some((c) => c.sized) && !f.has.size,
    content: digitalOutput && !f.has.content,
    languages: ["web", "ecommerce", "mobile", "writing", "social"].some((id) => ids.has(id)) && !f.has.languages,
    maintenance: software && !f.has.maintenance,
  };
  return QUESTION_IDS.filter((id) => applies[id] && !f.answered.has(id)).map((id) => {
    if (id !== "budget_unit") return question(id, f.locale);
    const a = dzd(f.ambiguousBudget.amount, f.locale);
    const b = dzd(f.ambiguousBudget.alternative, f.locale);
    return question(id, f.locale, { raw: f.ambiguousBudget.raw || a, a, b, options: [a, b] });
  });
};

export const rulesRisks = (f, roleCount) => {
  const out = [];
  if (roleCount >= 3) out.push(risk("many_roles", f.locale));
  if (f.budget && roleCount >= 2 && f.budget / roleCount < LOW_BUDGET_PER_ROLE) out.push(risk("low_budget", f.locale, { n: roleCount, perRole: dzd(f.budget / roleCount, f.locale) }));
  if (roleCount >= 2 && /urgent|asap|au plus vite|مستعجل|عاجل|zerba|dghya/.test(normalize(f.text))) out.push(risk("urgent_team", f.locale));
  if (/cib|edahabia|eddahabia|الذهبيه|carte|card/.test(normalize(f.answered.get("payments") || ""))) out.push(risk("card_payments", f.locale));
  return out;
};

/** The deterministic analysis. */
export const analyzeWithRules = (input) => {
  const f = readFacts(input);
  const picked = f.concepts.slice(0, 4);
  const share = picked.length ? Math.floor(100 / picked.length) : 100;
  const roles = picked.map((c, i) => ({
    title: roleTitle(c, f.locale),
    skills: c.skills,
    budgetShare: i === 0 ? 100 - share * (picked.length - 1) : share,
    description: "",
  }));
  return {
    facts: f,
    draft: {
      summary: summary(f.locale, roles.map((r) => r.title), input.title || ""),
      deliverables: [],
      skills: [...new Set(picked.flatMap((c) => c.skills))],
      category: picked[0]?.category || "",
      subCategory: picked[0]?.sub || "",
      scopeLevel: f.text.length > 600 || picked.length >= 2 ? "intermediate" : "entry",
      teamRecommended: picked.length >= 2,
      roles,
      supervisorRecommended: picked.length >= 3,
      onSite: f.onSite,
      location: f.location || "",
      deadline: f.deadline || "",
      questions: rulesQuestions(f),
      risks: rulesRisks(f, roles.length).map((r) => r.text),
    },
  };
};

/**
 * Validates and completes any draft (from the rules or a provider) into the brief the API returns.
 * Guarantees: catalog category, canonical skills, at most 6 roles whose shares add up to 100 and
 * whose amounts never exceed the budget, at most 5 questions, none of them already answered.
 */
export const finalize = (draft, f, { source, provider = null, budget }) => {
  const category = CATEGORIES[draft.category] ? draft.category : "";
  const subCategory = category && CATEGORIES[category].includes(draft.subCategory) ? draft.subCategory : "";
  const skills = [...new Set((draft.skills || []).map(canonicalSkill).filter(Boolean))].slice(0, 10);

  let roles = (draft.roles || []).filter((r) => r?.title).slice(0, MAX_ROLES);
  const total = roles.reduce((s, r) => s + Math.max(0, Number(r.budgetShare) || 0), 0);
  roles = roles.map((r) => ({
    title: String(r.title).slice(0, 80),
    skills: [...new Set((r.skills || []).map(canonicalSkill))].slice(0, 8),
    description: String(r.description || "").slice(0, 300),
    budgetShare: total ? Math.max(0, Number(r.budgetShare) || 0) / total : 1 / roles.length,
  }));
  // Whole percents that add up to exactly 100; amounts rounded down to 100 DZD so they never exceed the budget
  let pct = roles.map((r) => Math.floor(r.budgetShare * 100));
  if (roles.length) pct[0] += 100 - pct.reduce((s, p) => s + p, 0);
  roles = roles.map((r, i) => ({ ...r, budgetShare: pct[i], budget: budget ? Math.floor((budget * pct[i]) / 100 / 100) * 100 : null }));

  // Questions: drop answered ones, keep stable ids unique, rules' budget ambiguity first
  const seen = new Set(f.answered.keys());
  const questions = [];
  const push = (q) => {
    const id = String(q.id || `q${questions.length + 1}`).slice(0, 40);
    if (seen.has(id) || !String(q.question || "").trim()) return;
    seen.add(id);
    questions.push({ id, question: String(q.question).slice(0, 400), why: String(q.why || "").slice(0, 300), options: (q.options || []).map(String).slice(0, 6) });
  };
  const rulesQs = rulesQuestions(f);
  rulesQs.filter((q) => q.id === "budget_unit").forEach(push);
  (draft.questions || []).forEach(push);
  // A provider must not skip the questions the facts make necessary
  rulesQs.filter((q) => ["budget", "location", "need"].includes(q.id)).forEach(push);

  const location = WILAYAS.includes(draft.location) ? draft.location : f.location;
  const checklist = [
    { id: "need", ok: skills.length > 0 },
    { id: "deliverables", ok: f.words >= 25 || f.answered.has("deliverables") || (draft.deliverables || []).length > 0 },
    { id: "budget", ok: Boolean(budget) },
    { id: "deadline", ok: Boolean(draft.deadline || f.deadline || f.answered.has("deadline")) },
    ...(draft.onSite || f.onSite ? [{ id: "location", ok: Boolean(location || f.answered.has("location")) }] : []),
  ];

  return {
    language: f.lang.language,
    script: f.lang.script,
    summary: String(draft.summary || "").slice(0, 600),
    deliverables: (draft.deliverables || []).map(String).slice(0, 10),
    skills,
    category,
    subCategory,
    scopeLevel: ["entry", "intermediate", "expert"].includes(draft.scopeLevel) ? draft.scopeLevel : "intermediate",
    teamRecommended: Boolean(draft.teamRecommended) && roles.length > 1,
    roles,
    supervisorRecommended: Boolean(draft.supervisorRecommended),
    constraints: {
      budget: budget || null,
      budgetOptions: f.ambiguousBudget ? [f.ambiguousBudget.amount, f.ambiguousBudget.alternative] : null,
      deadline: draft.deadline || f.deadline || f.answered.get("deadline") || null,
      location: location || null,
      onSite: Boolean(draft.onSite || f.onSite),
    },
    questions: questions.slice(0, MAX_QUESTIONS),
    risks: (draft.risks || []).map(String).filter(Boolean).slice(0, 5),
    checklist,
    // Back-compatible field for the older planner UI
    tips: questions.slice(0, 3).map((q) => q.question),
    source,
    provider,
  };
};
