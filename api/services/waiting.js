// What waits on one person, across the whole site: the same list feeds both home pages and the
// assistant, so "nothing waits on you" is only said when it is true. Codes and counts, never
// contents: the pages translate them, and each item opens the place where it can be done.
import Booking from "../models/booking.model.js";
import Conversation from "../models/conversation.model.js";
import Order from "../models/order.model.js";
import Project from "../models/project.model.js";
import Proposal from "../models/proposal.model.js";
import Quote from "../models/quote.model.js";
import User from "../models/user.model.js";
import { TeamDraft } from "../models/teamDiscovery.model.js";
import { ScopeChange, Task } from "../models/workspace.model.js";
import { agentAtWork } from "./agents/seats.js";

const DAY = 86400000;
const running = ["open", "in_progress"];

/** Opens the one project concerned, or the list when there are several. */
const place = (ids, one, many) => (new Set(ids.map(String)).size === 1 ? one(String(ids[0])) : many);

/** [{ code, count, to, side: "client" | "seller" | null, urgent?, amount? }], most urgent first. */
export const waitingFor = async (userId, now = new Date()) => {
  const me = String(userId);
  const [orders, mine, supervised, answers, places, bookings, quotes, tasks, chats, user] = await Promise.all([
    Order.find({ $or: [{ buyerId: me }, { sellerId: me }], status: { $in: ["active", "delivered", "disputed"] } }).select("buyerId sellerId status dueDate").lean(),
    Project.find({ userId: me, status: { $in: running } }).select("roles status acceptance").lean(),
    Project.find({ "supervisor.userId": me, status: "in_progress" }).select("_id").lean(),
    Proposal.find({ sellerId: me, status: "pending", "schedule.status": "proposed" }).select("projectId").lean(),
    TeamDraft.find({ active: true, members: { $elemMatch: { freelancerId: me, response: "pending" } } }).select("projectId").lean(),
    Booking.find({
      $or: [
        { sellerId: me, status: "requested", start: { $gt: now } },
        { sellerId: me, status: { $in: ["requested", "confirmed"] }, "pendingChange.by": "buyer", "pendingChange.start": { $gt: now } },
        { buyerId: me, status: { $in: ["requested", "confirmed"] }, "pendingChange.by": "seller", "pendingChange.start": { $gt: now } },
      ],
    }).select("sellerId status expiresAt").lean(),
    Quote.find({ $or: [{ buyerId: me, status: "sent" }, { sellerId: me, status: "countered" }], validUntil: { $gt: now } }).select("buyerId").lean(),
    Task.find({ assigneeId: me, status: { $in: ["todo", "in_progress"] } }).select("projectId").lean(),
    Conversation.find({ participants: me, hiddenFor: { $ne: me } }).select("unread").lean(),
    User.findById(me).select("balance isSeller").lean(),
  ]);
  const own = mine.map((p) => String(p._id));
  const reviewed = [...own, ...supervised.map((p) => String(p._id))];
  const [proposals, reviews, scope, liveTasks] = await Promise.all([
    own.length ? Proposal.find({ projectId: { $in: own }, kind: "work", status: "pending" }).select("projectId roleId").lean() : [],
    reviewed.length ? Task.find({ projectId: { $in: reviewed }, status: "review" }).select("projectId assigneeId").lean() : [],
    own.length ? ScopeChange.find({ projectId: { $in: own }, status: "proposed" }).select("projectId").lean() : [],
    // a task of a project that ended waits on nobody
    tasks.length ? Project.find({ _id: { $in: tasks.map((x) => x.projectId) }, status: "in_progress", "acceptance.at": null }).select("_id").lean() : [],
  ]);

  const items = [];
  const add = (code, count, to, extra = {}) => count > 0 && items.push({ code, count, to, side: null, ...extra });
  const workspace = (view) => (id) => `/project/${id}/workspace${view}`;
  const by = (role, status) => orders.filter((o) => o[role] === me && o.status === status);

  add("dispute_buyer", by("buyerId", "disputed").length, "/orders?role=buyer&status=disputed", { side: "client", urgent: true });
  add("dispute_seller", by("sellerId", "disputed").length, "/orders?role=seller&status=disputed", { side: "seller", urgent: true });
  const due = by("sellerId", "active").filter((o) => o.dueDate);
  add("late", due.filter((o) => o.dueDate < now).length, "/orders?role=seller&status=active", { side: "seller", urgent: true });
  add("delivery", by("buyerId", "delivered").length, "/orders?role=buyer&status=delivered", { side: "client", urgent: true });

  const requests = bookings.filter((b) => b.sellerId === me && b.status === "requested" && (!b.expiresAt || b.expiresAt > now));
  add("booking_request", requests.length, "/appointments", { side: "seller" });
  add("booking_change", bookings.filter((b) => !requests.includes(b) && !(b.sellerId === me && b.status === "requested")).length, "/appointments");
  add("schedule", answers.length, place(answers.map((x) => x.projectId), (id) => `/project/${id}`, "/proposals"), { side: "seller" });
  add("team_place", places.length, place(places.map((x) => x.projectId), (id) => `/project/${id}`, "/notifications"), { side: "seller" });
  add("quote", quotes.length, "/appointments?tab=quotes");

  const agents = mine.filter((p) => !p.acceptance?.at).flatMap((p) => (p.roles || []).filter(agentAtWork).map((r) => ({ p, r })));
  add("agent_role", agents.length, agents.length === 1 ? `/agents/${agents[0].r.agent.code}?project=${agents[0].p._id}&role=${agents[0].r._id}` : place(agents.map((x) => x.p._id), (id) => `/manageprojects/${id}`, "/manageprojects"), { side: "client" });
  // proposals for a role somebody already holds don't wait for a decision
  const roles = new Map(mine.flatMap((p) => (p.roles || []).map((r) => [String(r._id), r])));
  const toCompare = proposals.filter((x) => !x.roleId || (roles.has(String(x.roleId)) && !roles.get(String(x.roleId)).freelancerId && !roles.get(String(x.roleId)).agent));
  add("proposals", toCompare.length, place(toCompare.map((x) => x.projectId), (id) => `/manageprojects/${id}`, "/manageprojects"), { side: "client" });
  const reviewable = reviews.filter((x) => x.assigneeId !== me);
  add("task_review", reviewable.length, place(reviewable.map((x) => x.projectId), workspace("?tab=board&filter=review"), "/manageprojects"));
  add("scope", scope.length, place(scope.map((x) => x.projectId), workspace("?tab=scope"), "/manageprojects"), { side: "client" });

  add("due_soon", due.filter((o) => o.dueDate >= now && o.dueDate - now < 3 * DAY).length, "/orders?role=seller&status=active", { side: "seller" });
  const live = new Set(liveTasks.map((p) => String(p._id)));
  const myTasks = tasks.filter((x) => live.has(String(x.projectId)));
  add("tasks", myTasks.length, place(myTasks.map((x) => x.projectId), workspace(`?tab=board&owner=${me}`), "/orders?role=seller&status=active"), { side: "seller" });
  add("messages", chats.reduce((n, c) => n + (c.unread?.[me] || 0), 0), "/message");
  if (user?.isSeller && user.balance > 0) add("balance", 1, "/wallet", { side: "seller", amount: user.balance });

  return items.sort((a, b) => Number(Boolean(b.urgent)) - Number(Boolean(a.urgent)));
};
