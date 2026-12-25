// Matches projects with freelancers, in both directions.
// Production uses the hybrid ranking (services/ranking.js): concept-expanded BM25 over profile text,
// plus category, reputation and proximity. `scoreProfile` is the original hand-weighted score, kept as
// the evaluation baseline (api/eval/run-matching.js).
import User, { USER_CARD_FIELDS } from "../models/user.model.js";
import Project from "../models/project.model.js";
import { notify } from "./notify.js";
import { roleIsOpen } from "./agents/seats.js";
import { bm25, buildIndex, hybridDetails, projectText } from "./ranking.js";
import { findConcepts } from "./ai/lexicon.js";
import { ELIGIBLE, ensureIndexed, forgetSync, refreshSellers, retrieveCandidates, sellerProfile, syncSellerIndex } from "./sellerIndex.js";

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
// Candidates come from the seller index (services/sellerIndex.js), not from an in-memory list.

/** Kept for callers and tests: the next matching call syncs the index first. */
export const forgetSellerCache = () => forgetSync();

const CARD = `${USER_CARD_FIELDS} state desc profileTitle userProfile.userSkills isIdVerified`;

/** Load the cards of these sellers if they are still eligible; refresh the index entries of the others. */
const eligibleCards = async (ids) => {
  const users = await User.find({ _id: { $in: ids }, ...ELIGIBLE }).select(CARD).lean();
  const byId = new Map(users.map((u) => [String(u._id), u]));
  const stale = ids.filter((id) => !byId.has(id));
  if (stale.length) await refreshSellers(stale);
  return byId;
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
export const findMatches = async (project, options = {}) => (await findMatchesDetailed(project, options)).matches;

/**
 * findMatches with how the candidates were retrieved: `exactTopK` is true when the result is provably
 * the top `limit` of a ranking over every eligible seller in the index (the pool was complete, or
 * every seller left out of a truncated pool scores below the last result), false when it may differ.
 */
export const findMatchesDetailed = async (project, { roleId, limit = 20, excludeIds = [], poolLimit, fill } = {}) => {
  await syncSellerIndex();
  const query = projectQuery(project, roleId);
  const { index, profiles, coverage } = await retrieveCandidates(query, { poolLimit, fill });
  const exclude = new Set([String(project.userId), ...excludeIds.map(String)]);
  const candidates = profiles.filter((d) => !exclude.has(d.id));
  const result = (matches, exactTopK) => ({ matches, coverage: { ...coverage, exactTopK } });
  const b = coverage.boundary;
  if (!candidates.length) return result([], coverage.complete || (b !== null && b.tenths <= 0));
  const wanted = uniq(query.skills);
  const details = hybridDetails(index, query, candidates);
  const ranked = candidates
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
      return { id: d.id, score: Math.round((x.score || 0) * 10) / 10, matchedSkills, reasons, relevant };
    })
    .filter((m) => m.relevant)
    .sort((a, b) => b.score - a.score || a.id.localeCompare(b.id));
  // Sellers left out of a truncated pool all come after `boundary` in ranking order: if the last
  // result comes before it, none of them could have been in the top `limit`. (A score of 0 is never
  // a match.)
  const kth = ranked.length >= limit ? ranked[limit - 1] : null;
  const before = (m) => Math.round(m.score * 10) > b.tenths || (Math.round(m.score * 10) === b.tenths && m.id < b.userId);
  const exactTopK = coverage.complete || (b !== null && (b.tenths <= 0 || (kth !== null && before(kth))));
  // Read-time eligibility: a seller suspended or deleted since their entry was written is skipped
  const out = [];
  for (let i = 0; i < ranked.length && out.length < limit; i += limit * 2) {
    const chunk = ranked.slice(i, i + limit * 2);
    const cards = await eligibleCards(chunk.map((m) => m.id));
    for (const { id, relevant: _r, ...m } of chunk) if (cards.has(id) && out.length < limit) out.push({ freelancer: cards.get(id), ...m });
  }
  return result(out, exactTopK);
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
  await Promise.all(matches.map(m => notify(m.freelancer._id, {
    type: "project",
    title: "A new project matches your skills",
    message: `"${project.title}"${m.matchedSkills.length ? ` needs ${m.matchedSkills.slice(0, 3).join(", ")}` : ""}. Send a proposal before others do.`,
    link: `/project/${project._id}`,
  })));
  return ids;
};

// Project creation returns immediately. Keep the writes drainable before closing Mongo.
const pendingMatches = new Set();
export function queueMatchNotifications(project) {
  const task = notifyMatches(project)
    .catch(error => console.warn("[matching]", error.message))
    .finally(() => pendingMatches.delete(task));
  pendingMatches.add(task);
}

export const drainMatchNotifications = () => Promise.all(pendingMatches);

/**
 * Open projects that fit a freelancer, best first ("Best matches" feed). The same components in the
 * other direction: BM25 with shared needs over the open projects, queried with the profile, plus
 * category and invitations. (This direction is not separately evaluated yet.)
 */
export const recommendProjects = async (userId, { limit = 20 } = {}) => {
  const me = await sellerProfile(userId);
  if (!me) return [];
  const projects = (
    await Project.find({ status: { $in: ["open", "in_progress"] }, userId: { $ne: String(userId) } })
      .sort({ createdAt: -1 })
      .limit(300)
  ).filter((p) => p.status === "open" || (p.isTeam && p.roles.some(roleIsOpen)));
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
        ...shared.slice(0, 2).map((c) => c.role.en.toLowerCase()).map((role) => (/^[aeio]/.test(role) ? `needs an ${role}` : `needs a ${role}`)),
        ...(inCategory ? [`in the category ${p.category}`] : []),
        ...(near ? [`in the wilaya of ${p.location}`] : []),
      ];
      return { project: p, score: Math.round(score * 10) / 10, matchedSkills, reasons, relevant };
    })
    .filter((r) => r.relevant)
    .sort((a, b) => b.score - a.score || b.project.createdAt - a.project.createdAt)
    .slice(0, limit)
    .map(({ relevant: _r, ...r }) => r);
};

/**
 * How well each applicant fits one role (team formation, services/teamOptions.js): 0–1 from the text
 * relevance of their profile to the role (scaled by the best profile on the platform) and the share of
 * the role's skills they list. Sharing a trade the lexicon recognises counts as at least a half fit.
 */
export const roleFit = async (project, roleId, sellerIds) => {
  await syncSellerIndex();
  await ensureIndexed(sellerIds);
  const ids = new Set(sellerIds.map(String));
  const query = projectQuery(project, roleId);
  // The text score is scaled by the best profile on the platform, so the whole pool is scored
  const { index, profiles } = await retrieveCandidates(query, { extraIds: [...ids] });
  const pool = profiles.filter((d) => ids.has(d.id));
  const wanted = uniq(query.skills);
  const details = hybridDetails(index, query, pool);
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
