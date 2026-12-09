// Group chat that brings the client, the hired team members and the supervisor of a project together.
import Conversation from "../models/conversation.model.js";
import Project from "../models/project.model.js";

export const teamChatId = (projectId) => `project_${projectId}`;

export const teamMembers = (project) =>
  [
    String(project.userId),
    project.supervisor?.userId,
    project.hiredFreelancerId,
    ...(project.roles || []).map((r) => r.freelancerId),
  ].filter(Boolean);

/** Creates or refreshes the team chat. Only for team projects or projects with a supervisor. */
export const syncTeamChat = async (projectOrId) => {
  const project = typeof projectOrId === "object" ? projectOrId : await Project.findById(projectOrId);
  if (!project || (!project.isTeam && !project.supervisor?.userId)) return null;
  const participants = [...new Set(teamMembers(project))];
  if (participants.length < 2) return null;
  return Conversation.findOneAndUpdate(
    { id: teamChatId(project._id) },
    {
      $set: { participants, isGroup: true, title: `Team · ${project.title}`.slice(0, 200), projectId: String(project._id) },
      $setOnInsert: { lastMessage: "Team chat created", lastMessageAt: new Date() },
    },
    { upsert: true, returnDocument: "after" }
  );
};
