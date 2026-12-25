// A team role is held by a freelancer or by an AI agent, or it is open.
export const roleOpen = (r) => !r.freelancerId && !r.agent;

/** An agent holds the role and the client has not accepted a result for it yet. */
export const agentToRun = (r) => Boolean(r.agent) && !r.agent.doneAt;

/** Where the client runs the agent for that role. */
export const agentRunPath = (projectId, role) => `/agents/${role.agent.code}?project=${projectId}&role=${role._id}`;
