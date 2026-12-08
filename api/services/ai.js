// AI recommendations for clients posting a project: the skills needed, a team breakdown and a budget split.
// Uses Claude when ANTHROPIC_API_KEY is set; otherwise (or if the call fails) a keyword-based planner.
import Anthropic from "@anthropic-ai/sdk";
import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import { z } from "zod";
import env from "../config/env.js";
import { CATEGORIES } from "../config/catalog.js";

const PlanSchema = z.object({
  category: z.string().describe("One of the platform categories"),
  subCategory: z.string().describe("A subcategory of that category, or empty"),
  skills: z.array(z.string()).describe("5 to 10 concrete skills the project needs, most important first"),
  scopeLevel: z.enum(["entry", "intermediate", "expert"]),
  teamRecommended: z.boolean().describe("True when the work clearly needs several different specialists"),
  roles: z
    .array(
      z.object({
        title: z.string(),
        skills: z.array(z.string()),
        budgetShare: z.number().describe("Percent of the total budget, the shares add up to 100"),
        description: z.string(),
      })
    )
    .describe("Team roles when teamRecommended is true, otherwise a single role"),
  supervisorRecommended: z.boolean().describe("True when coordinating the work needs an experienced supervisor"),
  tips: z.array(z.string()).describe("Up to 3 short tips to improve the project description"),
});

let client;
const getClient = () => {
  if (!env.ANTHROPIC_API_KEY) return null;
  client ??= new Anthropic({ apiKey: env.ANTHROPIC_API_KEY, timeout: 45_000, maxRetries: 1 });
  return client;
};

const SYSTEM = `You help clients of FreelySlah, an Algerian freelance marketplace (prices in DZD), plan the project they are posting.
Given the project title, description and budget, recommend the skills to look for, whether one freelancer is enough or a team of complementary specialists is better, and how to split the budget between roles.
Platform categories and subcategories: ${JSON.stringify(CATEGORIES)}.
Use concrete, searchable skill names (e.g. "React", "Logo Design", "Plumbing"), keep role titles short, and write in the language of the project description.`;

const withClaude = async ({ title, description, budget }) => {
  const anthropic = getClient();
  if (!anthropic) return null;
  const response = await anthropic.beta.messages.parse({
    model: env.ANTHROPIC_MODEL,
    max_tokens: 16000,
    // Retries on another model if a safety classifier declines the request
    betas: ["server-side-fallback-2026-07-01"],
    fallbacks: "default",
    output_config: { effort: "low", format: betaZodOutputFormat(PlanSchema) },
    system: SYSTEM,
    messages: [
      {
        role: "user",
        content: `Title: ${title}\nBudget: ${budget ? `${budget} DZD` : "not set"}\nDescription:\n${description || "(none)"}`,
      },
    ],
  });
  if (response.stop_reason === "refusal" || !response.parsed_output) return null;
  return { ...response.parsed_output, source: "ai" };
};

// ---- Keyword planner (no API key needed) ----
const KEYWORDS = [
  { rx: /\b(site|website|web ?app|e-?commerce|landing|wordpress|online store|boutique en ligne)\b/i, role: "Web developer", skills: ["React", "Node.js", "MongoDB"], category: "Programming & Tech", sub: "Web Development" },
  { rx: /\b(mobile|android|ios|application|app)\b/i, role: "Mobile developer", skills: ["React Native", "Flutter", "Firebase"], category: "Programming & Tech", sub: "Mobile Apps" },
  { rx: /\b(design|ui|ux|maquette|figma|interface)\b/i, role: "UI/UX designer", skills: ["Figma", "UI Design", "Prototyping"], category: "Graphics & Design", sub: "UI/UX Design" },
  { rx: /\b(logo|brand|branding|identit|charte)\b/i, role: "Brand designer", skills: ["Logo Design", "Branding", "Illustrator"], category: "Graphics & Design", sub: "Brand Identity" },
  { rx: /\b(seo|marketing|ads|facebook|instagram|social|publicit)\b/i, role: "Digital marketer", skills: ["SEO", "Social Media Marketing", "Paid Ads"], category: "Digital Marketing", sub: "Social Media Marketing" },
  { rx: /\b(content|article|blog|copy|r[ée]daction|writing)\b/i, role: "Content writer", skills: ["Copywriting", "Content Writing", "SEO"], category: "Writing & Translation", sub: "Content Writing" },
  { rx: /\b(translat|traduction|arabic|french|english)\b/i, role: "Translator", skills: ["Translation", "Proofreading"], category: "Writing & Translation", sub: "Translation" },
  { rx: /\b(video|montage|motion|animation|youtube)\b/i, role: "Video editor", skills: ["Video Editing", "Premiere Pro", "After Effects"], category: "Video & Animation", sub: "Video Editing" },
  { rx: /\b(photo|shooting)\b/i, role: "Photographer", skills: ["Photography", "Lightroom"], category: "Lifestyle", sub: "Photography" },
  { rx: /\b(data|ai|machine learning|dashboard|analytics)\b/i, role: "Data specialist", skills: ["Python", "Data Analysis", "Machine Learning"], category: "Programming & Tech", sub: "Data & AI" },
  { rx: /\b(server|deploy|devops|cloud|hosting)\b/i, role: "DevOps engineer", skills: ["Docker", "Linux", "CI/CD"], category: "Programming & Tech", sub: "DevOps & Cloud" },
  { rx: /\b(build|construction|b[aâ]timent|ma[çc]on|renovat|r[ée]novation)\b/i, role: "Builder", skills: ["Building", "Masonry"], category: "Construction & Crafts", sub: "Building" },
  { rx: /\b(plomb|plumb)\w*/i, role: "Plumber", skills: ["Plumbing"], category: "Construction & Crafts", sub: "Plumbing" },
  { rx: /\b(electric|[ée]lectric)\w*/i, role: "Electrician", skills: ["Electrical"], category: "Construction & Crafts", sub: "Electrical" },
  { rx: /\b(tailor|couture|sewing|v[êe]tement)\w*/i, role: "Tailor", skills: ["Tailoring", "Sewing"], category: "Construction & Crafts", sub: "Tailoring" },
  { rx: /\b(cours|tutor|lesson|teach|exam)\w*/i, role: "Tutor", skills: ["Tutoring", "Exam Preparation"], category: "Education & Tutoring", sub: "Exam Preparation" },
  { rx: /\b(account|comptab|business plan|legal|juridique)\w*/i, role: "Business consultant", skills: ["Business Plans", "Accounting"], category: "Business", sub: "Business Plans" },
];

const withKeywords = ({ title, description }) => {
  const text = `${title} ${description}`;
  const hits = KEYWORDS.filter((k) => k.rx.test(text));
  const picked = hits.length ? hits.slice(0, 4) : [];
  const skills = [...new Set(picked.flatMap((k) => k.skills))].slice(0, 10);
  const team = picked.length >= 2;
  const share = picked.length ? Math.floor(100 / picked.length) : 100;
  return {
    category: picked[0]?.category || "",
    subCategory: picked[0]?.sub || "",
    skills,
    scopeLevel: text.length > 600 || team ? "intermediate" : "entry",
    teamRecommended: team,
    roles: picked.map((k, i) => ({
      title: k.role,
      skills: k.skills,
      budgetShare: i === 0 ? 100 - share * (picked.length - 1) : share,
      description: "",
    })),
    supervisorRecommended: picked.length >= 3,
    tips: [
      ...(description.length < 150 ? ["Describe the expected result, deadlines and what you will provide (content, access, examples)."] : []),
      ...(skills.length ? [] : ["Mention the tools or trades you need so the right freelancers find your project."]),
    ],
    source: "keywords",
  };
};

/** Recommends skills, a team breakdown and a budget split for a project draft. */
export const planProject = async ({ title = "", description = "", budget = null }) => {
  const input = { title: String(title).slice(0, 200), description: String(description).slice(0, 6000), budget };
  let plan = null;
  try {
    plan = await withClaude(input);
  } catch (err) {
    console.warn("[ai] Claude request failed, using keyword planner:", err?.status || "", err?.message);
  }
  plan ??= withKeywords(input);
  // Keep the category inside the catalog and turn budget shares into amounts
  if (!CATEGORIES[plan.category]) plan.category = "";
  if (plan.category && !CATEGORIES[plan.category].includes(plan.subCategory)) plan.subCategory = "";
  const total = plan.roles.reduce((s, r) => s + (r.budgetShare || 0), 0) || 100;
  plan.roles = plan.roles.slice(0, 6).map((r) => ({
    ...r,
    budgetShare: Math.round(((r.budgetShare || 0) / total) * 100),
    budget: budget ? Math.round((budget * (r.budgetShare || 0)) / total / 100) * 100 : null,
  }));
  return plan;
};

export const aiEnabled = () => Boolean(env.ANTHROPIC_API_KEY);
