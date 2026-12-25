// Agents as members of a team. A client may give an open role to an agent when the agent covers
// every skill the role asks for; the other roles stay for people. The agent still acts only
// through runs the client prepares, approves and reviews (runner.js): holding a role gives it no access.
//
// Only agents with a published evaluation declare `roleSkills`, and the skills are matched exactly
// (accents and case aside). A role that also asks for something else is left to people.
import env from "../../config/env.js";
import { AGENTS, getAgent, normalise } from "./registry.js";

/** Working days planned for an agent's role: its run takes seconds, the client's preparation and review do not. */
export const AGENT_DAYS = 1;

const clean = (s) => normalise(s).replace(/[^\p{L}\p{N}]+/gu, " ").trim();
const covered = new Map(AGENTS.filter((a) => a.roleSkills && a.evaluation).map((a) => [a.code, new Set(Object.values(a.roleSkills).flat().map(clean))]));

/** The agent that covers every one of these skills, or null. */
export const agentForSkills = (skills = []) => {
  if (!env.AGENTS_ENABLED) return null;
  const wanted = skills.map(clean).filter(Boolean);
  if (!wanted.length) return null;
  for (const [code, set] of covered) if (wanted.every((w) => set.has(w))) return getAgent(code);
  return null;
};

/** Nobody holds the role: no freelancer and no agent. */
export const roleIsOpen = (r) => !r.freelancerId && !r.agent;

/** An agent holds the role and the client has not accepted a result for it yet. */
export const agentAtWork = (r) => Boolean(r?.agent) && !r.freelancerId && !r.agent.doneAt;

/** What anyone may see of the agent on a role. */
export const seatView = (seat) => {
  if (!seat) return null;
  const agent = getAgent(seat.code);
  return { code: seat.code, name: agent?.name || seat.code, assignedAt: seat.assignedAt, doneAt: seat.doneAt || null, runId: seat.runId || null };
};
