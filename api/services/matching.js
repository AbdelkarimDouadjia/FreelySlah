// Matches projects with freelancers.
// A freelancer's skill set comes from their profile skills, their gig tags, categories and title.
// The score favours skill overlap, then category experience, reputation and proximity (same wilaya).
import User, { USER_CARD_FIELDS } from "../models/user.model.js";
import Gig from "../models/gig.model.js";
import Project from "../models/project.model.js";
import { escapeRegex } from "../utils/helpers.js";
import { notify } from "./notify.js";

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

/** Loads the matching signals of the given freelancers (or of candidate freelancers when ids is null). */
const loadProfiles = async (userIds) => {
  const users = await User.find({ _id: { $in: userIds }, isSeller: true, isSuspended: { $ne: true } })
    .select(`${USER_CARD_FIELDS} state profileTitle userProfile.userSkills isIdVerified hourlyRateFrom hourlyRateTo`)
    .lean();
  const gigs = await Gig.find({ userId: { $in: users.map((u) => String(u._id)) }, isActive: true })
    .select("userId category subCategory serviceSearchTags title")
    .lean();
  const gigsBy = new Map();
  for (const g of gigs) gigsBy.set(g.userId, [...(gigsBy.get(g.userId) || []), g]);
  return users.map((u) => {
    const own = gigsBy.get(String(u._id)) || [];
    const skills = uniq([
      ...(u.userProfile || []).flatMap((p) => (p.userSkills || []).map((s) => s.skill)),
      ...own.flatMap((g) => g.serviceSearchTags || []),
    ]);
    return {
      user: u,
      skills,
      categories: uniq(own.map((g) => g.category)),
      subCategories: uniq(own.map((g) => g.subCategory)),
      text: norm([u.profileTitle, u.userOccupation, ...own.map((g) => g.title)].join(" ")),
    };
  });
};

const scoreProfile = (project, profile, wanted) => {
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

/**
 * Best freelancers for a project (optionally for one team role), highest score first.
 * Candidates: freelancers with a matching skill, or with gigs in the project's category.
 */
export const findMatches = async (project, { roleId, limit = 20, excludeIds = [] } = {}) => {
  const wanted = projectSkills(project, roleId);
  const skillRx = wanted.map((w) => new RegExp(`^${escapeRegex(w)}$`, "i"));
  const [bySkill, byTag, byCategory] = await Promise.all([
    skillRx.length
      ? User.find({ isSeller: true, "userProfile.userSkills.skill": { $in: skillRx } }).select("_id").limit(300).lean()
      : [],
    skillRx.length ? Gig.find({ isActive: true, serviceSearchTags: { $in: skillRx } }).select("userId").limit(300).lean() : [],
    project.category ? Gig.find({ isActive: true, category: project.category }).select("userId").limit(300).lean() : [],
  ]);
  const exclude = new Set([String(project.userId), ...excludeIds.map(String)]);
  const ids = [...new Set([...bySkill.map((u) => String(u._id)), ...byTag.map((g) => g.userId), ...byCategory.map((g) => g.userId)])].filter(
    (id) => !exclude.has(id)
  );
  if (!ids.length) return [];
  const profiles = await loadProfiles(ids);
  return profiles
    .map((p) => ({ freelancer: p.user, ...scoreProfile(project, p, wanted) }))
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

/** Open projects that fit a freelancer, best first ("Best matches" feed). */
export const recommendProjects = async (userId, { limit = 20 } = {}) => {
  const [profile] = await loadProfiles([userId]);
  if (!profile) return [];
  const skillRx = profile.skills.map((s) => new RegExp(`^${escapeRegex(s)}$`, "i"));
  const or = [{ matchedFreelancers: String(userId) }, { invited: String(userId) }];
  if (skillRx.length) or.push({ skills: { $in: skillRx } }, { "roles.skills": { $in: skillRx } });
  if (profile.categories.length) or.push({ category: { $in: profile.categories.map((c) => new RegExp(`^${escapeRegex(c)}$`, "i")) } });
  const projects = await Project.find({ status: { $in: ["open", "in_progress"] }, userId: { $ne: userId }, $or: or })
    .sort({ createdAt: -1 })
    .limit(200);
  return projects
    .filter((p) => p.status === "open" || (p.isTeam && p.roles.some((r) => !r.freelancerId)))
    .map((p) => {
      const s = scoreProfile(p, profile, projectSkills(p));
      const invited = p.invited.includes(String(userId));
      return { project: p, score: s.score + (invited ? 10 : 0), matchedSkills: s.matchedSkills, reasons: invited ? ["the client invited you", ...s.reasons] : s.reasons };
    })
    .sort((a, b) => b.score - a.score || b.project.createdAt - a.project.createdAt)
    .slice(0, limit);
};
