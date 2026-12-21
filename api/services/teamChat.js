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

/** Creates or refreshes the team chat. Only team projects or projects with a supervisor get a new
 *  one, but an existing chat always follows the current members: whoever left loses access to it
 *  (messages and files are authorised against the conversation's participants). */
export const syncTeamChat = async (projectOrId) => {
  const project = typeof projectOrId === "object" ? projectOrId : await Project.findById(projectOrId);
  if (!project) return null;
  const participants = [...new Set(teamMembers(project))];
  if ((!project.isTeam && !project.supervisor?.userId) || participants.length < 2) {
    await Conversation.updateOne({ id: teamChatId(project._id) }, { $set: { participants } });
    return null;
  }
  return Conversation.findOneAndUpdate(
    { id: teamChatId(project._id) },
    {
      $set: { participants, isGroup: true, title: `Team · ${project.title}`.slice(0, 200), projectId: String(project._id) },
      $setOnInsert: { lastMessage: "Team chat created", lastMessageAt: new Date() },
    },
    { upsert: true, returnDocument: "after" }
  );
};
