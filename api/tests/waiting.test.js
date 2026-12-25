// What waits on a person: every kind once, for the right person only, gone when it is done.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import mongoose from "mongoose";
import { setupDb, teardownDb, newUser } from "./helpers.js";
import Booking from "../models/booking.model.js";
import Conversation from "../models/conversation.model.js";
import Order from "../models/order.model.js";
import Project from "../models/project.model.js";
import Proposal from "../models/proposal.model.js";
import Quote from "../models/quote.model.js";
import User from "../models/user.model.js";
import { ScopeChange, Task } from "../models/workspace.model.js";
import { TeamDraft } from "../models/teamDiscovery.model.js";
import { waitingFor } from "../services/waiting.js";

before(setupDb);
after(teardownDb);

const day = (n) => new Date(Date.now() + n * 86400000);
const list = async (who) => Object.fromEntries((await waitingFor(who.user._id)).map((x) => [x.code, x]));
const id = () => String(new mongoose.Types.ObjectId());

test("each kind reaches the person who can act, with a link to the place", async () => {
  const client = await newUser();
  const pro = await newUser({ seller: true });
  const c = String(client.user._id);
  const s = String(pro.user._id);
  assert.deepEqual(await waitingFor(c), []);

  const order = (extra) => Order.collection.insertOne({ buyerId: c, sellerId: s, price: 1000, ...extra });
  await order({ status: "delivered" });
  await order({ status: "active", dueDate: day(-1) });
  await order({ status: "active", dueDate: day(2) });
  await order({ status: "active", dueDate: day(20) });
  await order({ status: "completed", dueDate: day(-9) });

  const roles = [
    { title: "Design", skills: ["Logo"], budget: 100 },
    { title: "Report", skills: ["Data analysis"], budget: 0, agent: { code: "data-analyst", assignedAt: new Date(), budgetBefore: 10 } },
    { title: "Page", skills: ["React"], budget: 100, freelancerId: s },
  ];
  const project = await Project.create({ userId: c, title: "Shop launch", description: "A shop launch with a design and a page.", category: "Programming & Tech", isTeam: true, status: "in_progress", budget: 1000, budgetType: "fixed", fixedPrice: 1000, roles });
  const pid = String(project._id);
  const role = (i) => String(project.roles[i]._id);
  const apply = (extra) => Proposal.collection.insertOne({ projectId: pid, sellerId: id(), kind: "work", status: "pending", ...extra });
  await apply({ roleId: role(0) });
  await apply({ roleId: role(1) }); // the agent holds that role
  await apply({ roleId: role(2) }); // a person holds that one
  await Proposal.collection.insertOne({ projectId: id(), sellerId: s, kind: "work", status: "pending", schedule: { status: "proposed" } });
  await Task.collection.insertMany([
    { projectId: pid, title: "a", status: "review", assigneeId: s },
    { projectId: pid, title: "b", status: "in_progress", assigneeId: s },
    { projectId: pid, title: "c", status: "done", assigneeId: s },
    { projectId: id(), title: "a task of a project that is gone", status: "todo", assigneeId: s },
  ]);
  await ScopeChange.collection.insertOne({ projectId: pid, status: "proposed" });
  await TeamDraft.collection.insertOne({ projectId: id(), active: true, members: [{ freelancerId: s, response: "pending" }] });
  const booking = (extra) => Booking.collection.insertOne({ sellerId: s, buyerId: c, start: day(3), ...extra });
  await booking({ status: "requested", expiresAt: day(1) });
  await booking({ status: "requested", expiresAt: day(-1) }); // nobody answered in time
  await booking({ status: "confirmed", pendingChange: { by: "seller", start: day(4) } });
  await Quote.collection.insertOne({ thread: id(), buyerId: c, sellerId: s, status: "sent", validUntil: day(5) });
  await Quote.collection.insertOne({ thread: id(), buyerId: c, sellerId: s, status: "sent", validUntil: day(-5) });
  await Conversation.collection.insertOne({ participants: [c, s], hiddenFor: [], unread: { [c]: 2, [s]: 0 } });
  await User.updateOne({ _id: s }, { balance: 5400 });

  const mine = await list(client);
  assert.deepEqual(
    Object.fromEntries(Object.entries(mine).map(([k, x]) => [k, x.count])),
    { delivery: 1, booking_change: 1, quote: 1, agent_role: 1, proposals: 1, task_review: 1, scope: 1, messages: 2 }
  );
  assert.equal(mine.agent_role.to, `/agents/data-analyst?project=${pid}&role=${role(1)}`);
  assert.equal(mine.task_review.to, `/project/${pid}/workspace?tab=board&filter=review`);

  const theirs = await list(pro);
  assert.deepEqual(
    Object.fromEntries(Object.entries(theirs).map(([k, x]) => [k, x.count])),
    { late: 1, booking_request: 1, schedule: 1, team_place: 1, due_soon: 1, tasks: 1, balance: 1 }
  );
  assert.equal(theirs.balance.amount, 5400);
  assert.equal((await waitingFor(s))[0].code, "late", "the urgent one comes first");
  assert.deepEqual(await waitingFor(id()), [], "nobody else sees any of it");

  // once the project is accepted, its tasks and its agent's role wait on nobody
  await Project.updateOne({ _id: pid }, { "acceptance.at": new Date() });
  assert.equal((await list(pro)).tasks, undefined);
  assert.equal((await list(client)).agent_role, undefined);
});
