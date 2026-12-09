// Matches projects with freelancers, in both directions.
// Production uses the hybrid ranking (services/ranking.js): concept-expanded BM25 over profile text,
// plus category, reputation and proximity. `scoreProfile` is the original hand-weighted score, kept as
// the evaluation baseline (api/eval/run-matching.js).
import User, { USER_CARD_FIELDS } from "../models/user.model.js";
import Gig from "../models/gig.model.js";
import Project from "../models/project.model.js";
import { notify } from "./notify.js";
import { bm25, buildIndex, hybridDetails, projectText } from "./ranking.js";
import { findConcepts } from "./ai/lexicon.js";
import env from "../config/env.js";

const norm = (s) => String(s || "").trim().toLowerCase();
const uniq = (arr) => [...new Set(arr.map(norm).filter(Boolean))];

/** Every skill a project asks for (project skills + team role skills). */
export const projectSkills = (project, roleId) => {
  const roles = (project.roles || []).filter((r) => !roleId || String(r._id) === String(roleId));
  const fromRoles = roles.flatMap((r) => r.skills || []);
  return uniq(roleId ? fromRoles : [...(project.skills || []), ...fromRoles]);
};

const sameArea = (a, b) => {
  const x = norm(a);
  const y = norm(b);
  return x && y && x !== "algeria" && (x === y || x.includes(y) || y.includes(x));
};

export const scoreProfile = (project, profile, wanted) => {
  const reasons = [];
  let score = 0;
  const matchedSkills = wanted.filter((w) => profile.skills.some((s) => s === w || s.includes(w) || w.includes(s)) || (w.length > 3 && profile.text.includes(w)));
  if (matchedSkills.length) {
    score += matchedSkills.length * 3 + (wanted.length ? (matchedSkills.length / wanted.length) * 4 : 0);
    reasons.push(`${matchedSkills.length} matching skill${matchedSkills.length > 1 ? "s" : ""}`);
  }
  if (project.category && profile.categories.includes(norm(project.category))) {
    score += 4;
    reasons.push(`offers ${project.category} services`);
    if (project.subCategory && profile.subCategories.includes(norm(project.subCategory))) score += 2;
  }
  const u = profile.user;
  const rating = u.ratingCount ? u.ratingSum / u.ratingCount : 0;
  if (rating) {
    score += rating * 0.6 + Math.min(u.ratingCount, 20) * 0.05;
    reasons.push(`rated ${rating.toFixed(1)}★`);
  }
  if (project.location && (sameArea(project.location, u.state) || sameArea(project.location, u.city))) {
    score += 2;
    reasons.push(`based in ${u.state || u.city}`);
  }
  if (u.isIdVerified) score += 0.5;
  return { score: Math.round(score * 10) / 10, matchedSkills, reasons, relevant: matchedSkills.length > 0 || reasons.some((r) => r.startsWith("offers")) };
};

// ---------- production ranking (see docs/AI_EVALUATION.md for why the hybrid replaced the baseline) ----------

const CANDIDATE_LIMIT = 3000;
const CACHE_MS = env.isTest ? 0 : 60_000;
let cache = { at: 0, docs: [], users: new Map(), index: null };

/** Drop the cached index, so a profile that just changed is ranked on its new content. */
export const forgetSellerCache = () => {
  cache = { at: 0, docs: [], users: new Map(), index: null };
};

/** Every active seller as a ranking document, with a concept-expanded BM25 index (cached briefly). */
const sellerDocs = async () => {
  if (cache.index && Date.now() - cache.at < CACHE_MS) return cache;
  const users = await User.find({ isSeller: true, isSuspended: { $ne: true } })
    .sort({ updatedAt: -1 })
    .limit(CANDIDATE_LIMIT)
    .select(`${USER_CARD_FIELDS} state desc profileTitle userProfile.userSkills isIdVerified`)
    .lean();
  const gigs = await Gig.find({ userId: { $in: users.map((u) => String(u._id)) }, isActive: true })
    .select("userId category subCategory serviceSearchTags title")
    .lean();
  const gigsBy = new Map();
  for (const g of gigs) gigsBy.set(g.userId, [...(gigsBy.get(g.userId) || []), g]);
  const docs = users.map((u) => {
    const own = gigsBy.get(String(u._id)) || [];
    return {
      id: String(u._id),
      title: [u.profileTitle, u.userOccupation].filter(Boolean).join(" · "),
      bio: u.desc || "",
      skills: (u.userProfile || []).flatMap((p) => (p.userSkills || []).map((x) => x.skill)).filter(Boolean),
      gigs: own.map((g) => ({ title: g.title, category: g.category, subCategory: g.subCategory, tags: g.serviceSearchTags || [] })),
      wilaya: u.state || u.city || "",
      ratingSum: u.ratingSum || 0,
      ratingCount: u.ratingCount || 0,
      verified: Boolean(u.isIdVerified),
    };
  });
  cache = { at: Date.now(), docs, users: new Map(users.map((u) => [String(u._id), u])), index: buildIndex(docs, { concepts: true }) };
  return cache;
};

/** What to search for: the whole project, or one team role (its title and skills, not the other roles'). */
const projectQuery = (project, roleId) => {
  const role = roleId && (project.roles || []).find((r) => String(r._id) === String(roleId));
  if (role) return { title: `${role.title} ${project.title}`, description: "", skills: role.skills || [], category: "", subCategory: "", location: project.location };
  return { title: project.title, description: project.description, skills: projectSkills(project), category: project.category, subCategory: project.subCategory, location: project.location };
};

/**
 * Best freelancers for a project (optionally for one team role), highest score first.
 * Ranking: concept-expanded BM25 over the profile text (works across English, French, Arabic and
 * Darija) plus category, reputation and proximity. A match must share a skill, a need found by the
 * lexicon, or the project's category; text similarity alone isn't enough to notify anyone.
 */
export const findMatches = async (project, { roleId, limit = 20, excludeIds = [] } = {}) => {
  const { docs, users, index } = await sellerDocs();
  const exclude = new Set([String(project.userId), ...excludeIds.map(String)]);
  const candidates = docs.filter((d) => !exclude.has(d.id));
  if (!candidates.length) return [];
  const query = projectQuery(project, roleId);
  const wanted = uniq(query.skills);
  const details = hybridDetails(index, query, candidates);
  return candidates
    .map((d) => {
      const x = details.get(d.id);
      const have = uniq([...d.skills, ...d.gigs.flatMap((g) => g.tags)]);
      const matchedSkills = wanted.filter((w) => have.some((h) => h === w || (w.length > 3 && (h.includes(w) || w.includes(h)))));
      const relevant = x.score > 0 && (x.inCategory || x.concepts.length > 0 || matchedSkills.length > 0);
      const rating = d.ratingCount ? d.ratingSum / d.ratingCount : 0;
      const reasons = [
        ...(matchedSkills.length ? [`${matchedSkills.length} matching skill${matchedSkills.length > 1 ? "s" : ""}`] : []),
        ...(x.concepts || []).slice(0, 2).map((c) => `works as ${c.role.en.toLowerCase()}`),
        ...(x.inCategory ? [`offers ${query.category} services`] : []),
        ...(rating ? [`rated ${rating.toFixed(1)}★`] : []),
        ...(x.near ? [`based in ${d.wilaya}`] : []),
      ];
      return { freelancer: users.get(d.id), score: Math.round((x.score || 0) * 10) / 10, matchedSkills, reasons, relevant };
    })
    .filter((m) => m.relevant)
    .sort((a, b) => b.score - a.score)
    .slice(0, limit)
    .map(({ relevant: _r, ...m }) => m);
};

/**
 * Presents a freshly published project to the most relevant freelancers (the core promise of the platform):
 * they get a notification and the project shows in their "Best matches".
 */
export const notifyMatches = async (project, { limit = 25 } = {}) => {
  const matches = await findMatches(project, { limit, excludeIds: project.matchedFreelancers || [] });
  if (!matches.length) return [];
  const ids = matches.map((m) => String(m.freelancer._id));
  await Project.updateOne({ _id: project._id }, { $addToSet: { matchedFreelancers: { $each: ids } } });
  for (const m of matches) {
    notify(m.freelancer._id, {
      type: "project",
      title: "A new project matches your skills",
      message: `"${project.title}"${m.matchedSkills.length ? ` needs ${m.matchedSkills.slice(0, 3).join(", ")}` : ""}. Send a proposal before others do.`,
      link: `/project/${project._id}`,
    });
  }
  return ids;
};

/**
 * Open projects that fit a freelancer, best first ("Best matches" feed). The same components in the
 * other direction: BM25 with shared needs over the open projects, queried with the profile, plus
 * category and invitations. (This direction is not separately evaluated yet.)
 */
export const recommendProjects = async (userId, { limit = 20 } = {}) => {
  const { docs } = await sellerDocs();
  const me = docs.find((d) => d.id === String(userId)) || (await sellerDocsFor(userId));
  if (!me) return [];
  const projects = (
    await Project.find({ status: { $in: ["open", "in_progress"] }, userId: { $ne: String(userId) } })
      .sort({ createdAt: -1 })
      .limit(300)
  ).filter((p) => p.status === "open" || (p.isTeam && p.roles.some((r) => !r.freelancerId)));
  if (!projects.length) return [];
  const asDocs = projects.map((p) => ({
    id: String(p._id),
    title: p.title,
    bio: `${p.description} ${(p.roles || []).map((r) => r.title).join(" ")}`,
    skills: projectSkills(p),
    gigs: [],
  }));
  const index = buildIndex(asDocs, { concepts: true });
  const profileQuery = { title: me.title, description: `${me.bio} ${me.gigs.map((g) => g.title).join(" ")}`, skills: [...me.skills, ...me.gigs.flatMap((g) => g.tags)] };
  const text = bm25(index, profileQuery);
  const max = Math.max(...text.values(), 1e-9);
  const myConcepts = new Set(findConcepts(projectText(profileQuery)).map((c) => c.id));
  const myCats = uniq(me.gigs.map((g) => g.category));
  const mySkills = uniq(profileQuery.skills);
  return projects
    .map((p) => {
      const t = (text.get(String(p._id)) || 0) / max;
      const shared = findConcepts(`${p.title} ${p.description} ${(p.roles || []).map((r) => r.title).join(" ")}`).filter((c) => myConcepts.has(c.id));
      const matchedSkills = projectSkills(p).filter((w) => mySkills.includes(w));
      const inCategory = p.category && myCats.includes(norm(p.category));
      const invited = p.invited.includes(String(userId));
      const near = me.wilaya && p.location && sameArea(p.location, me.wilaya);
      const relevant = invited || inCategory || shared.length > 0 || matchedSkills.length > 0;
      const score = 6 * t + (inCategory ? 4 : 0) + (invited ? 10 : 0) + (near ? 1 : 0);
      const reasons = [
        ...(invited ? ["the client invited you"] : []),
        ...(matchedSkills.length ? [`${matchedSkills.length} matching skill${matchedSkills.length > 1 ? "s" : ""}`] : []),
        ...shared.slice(0, 2).map((c) => `needs a ${c.role.en.toLowerCase()}`),
        ...(inCategory ? [`in ${p.category}`] : []),
        ...(near ? [`in ${p.location}`] : []),
      ];
      return { project: p, score: Math.round(score * 10) / 10, matchedSkills, reasons, relevant };
    })
    .filter((r) => r.relevant)
    .sort((a, b) => b.score - a.score || b.project.createdAt - a.project.createdAt)
    .slice(0, limit)
    .map(({ relevant: _r, ...r }) => r);
};

/** A seller missing from the cached candidates (just created, or beyond the candidate limit). */
const sellerDocsFor = async (userId) => {
  cache.at = 0;
  const { docs } = await sellerDocs();
  return docs.find((d) => d.id === String(userId)) || null;
};

/**
 * How well each applicant fits one role (team formation, services/teamOptions.js): 0–1 from the text
 * relevance of their profile to the role (scaled by the best profile on the platform) and the share of
 * the role's skills they list. Sharing a trade the lexicon recognises counts as at least a half fit.
 */
export const roleFit = async (project, roleId, sellerIds) => {
  const { docs, index } = await sellerDocs();
  const ids = new Set(sellerIds.map(String));
  let pool = docs.filter((d) => ids.has(d.id));
  if (pool.length < ids.size) {
    // An applicant missing from the cache (new account): rebuild once
    cache.at = 0;
    pool = (await sellerDocs()).docs.filter((d) => ids.has(d.id));
  }
  const query = projectQuery(project, roleId);
  const wanted = uniq(query.skills);
  const details = hybridDetails(cache.index || index, query, pool);
  const out = new Map();
  for (const d of pool) {
    const x = details.get(d.id) || {};
    const have = uniq([...d.skills, ...d.gigs.flatMap((g) => g.tags)]);
    const matchedSkills = wanted.filter((w) => have.some((h) => h === w || (w.length > 3 && (h.includes(w) || w.includes(h)))));
    const t = x.text || 0;
    let fit = wanted.length ? 0.5 * t + 0.5 * (matchedSkills.length / wanted.length) : t;
    if ((x.concepts || []).length) fit = Math.max(fit, 0.5);
    out.set(d.id, { fit: Math.min(1, fit), matchedSkills, trades: (x.concepts || []).map((c) => c.role.en.toLowerCase()) });
  }
  return out;
};
