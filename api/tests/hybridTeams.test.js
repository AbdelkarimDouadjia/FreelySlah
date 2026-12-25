// Teams of people and agents: which roles an agent may hold, the plan shown next to the people-only
// ones, giving a role to an agent and taking it back, and what an accepted result changes.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import mongoose from "mongoose";
import { setupDb, teardownDb, newUser } from "./helpers.js";
import { AGENTS } from "../services/agents/registry.js";
import { agentForSkills } from "../services/agents/seats.js";
import { drain } from "../services/agents/runner.js";
import { prerequisiteStatus } from "../services/availability.js";
import Notification from "../models/notification.model.js";
import Project from "../models/project.model.js";
import Proposal from "../models/proposal.model.js";
import User from "../models/user.model.js";

before(setupDb);
after(teardownDb);

const SALES = "Region;Amount\nOran;1000\nAlger;2500\nOran;500\n";
const ymd = (days) => new Date(Date.now() + days * 86400000).toISOString().slice(0, 10);

const team = async (client, { deadline = null, roles } = {}) => {
  const r = await client.agent.post("/api/projects").send({
    title: "Sales dashboard for a chain of shops",
    description: "Clean the sales list, report on it and build a page that shows the numbers.",
    category: "Programming & Tech",
    budgetType: "fixed",
    fixedPrice: 100000,
    isTeam: true,
    deadline,
    roles: roles || [
      { title: "Data collection", skills: ["Excel"], budget: 30000 },
      { title: "Sales report", skills: ["Data analysis", "Reporting"], budget: 20000, dependsOn: ["0"] },
      { title: "Web page", skills: ["React"], budget: 50000, dependsOn: ["1"] },
    ],
  });
  assert.equal(r.status, 201, JSON.stringify(r.body));
  return r.body;
};
const propose = async (who, project, role, price, plan = { startDate: ymd(0), durationDays: 5, weeklyHours: 20 }) => {
  const r = await who.agent.post("/api/proposals").send({ projectId: project._id, roleId: role._id, coverLetter: "I can do this part of the work well.", hourlyPrice: price, plan });
  assert.equal(r.status, 201, JSON.stringify(r.body));
  return r.body;
};
const people = async (n) => {
  const out = await Promise.all(Array.from({ length: n }, () => newUser({ seller: true })));
  await User.updateMany({ _id: { $in: out.map((x) => x.user._id) } }, { "workPlan.weeklyHours": 30 });
  return out;
};
const options = async (who, project, params = "") => {
  const r = await who.agent.get(`/api/projects/${project._id}/team-options${params}`);
  assert.equal(r.status, 200, JSON.stringify(r.body));
  return r.body;
};
const apply = (who, project, picks) => who.agent.post(`/api/projects/${project._id}/team-options/apply`).send({ picks });
const pay = async (client, proposal) => {
  const r = await client.agent.post(`/api/proposals/${proposal._id}/accept`).send({ provider: "mock" });
  if (r.status !== 201) return r;
  const done = await client.agent.post(`/api/payments/${r.body.paymentId}/mock`).send({ outcome: "success" });
  assert.equal(done.status, 200, JSON.stringify(done.body));
  return r;
};
const runFor = async (client, project, role, code = "data-analyst", input = { data: SALES }) => {
  const made = await client.agent.post(`/api/agents/${code}/runs`).send({ input, forRole: { projectId: project._id, roleId: role._id } });
  if (made.status !== 201) return made;
  assert.equal((await client.agent.post(`/api/agents/runs/${made.body._id}/approve`)).status, 200);
  await drain();
  return client.agent.get(`/api/agents/runs/${made.body._id}`);
};

test("an agent covers a role only when it covers every skill, and only with a published evaluation", () => {
  assert.equal(agentForSkills(["Data analysis"]).code, "data-analyst");
  assert.equal(agentForSkills(["analyse de DONNEES", "Reporting"]).code, "data-analyst");
  assert.equal(agentForSkills(["تحليل البيانات"]).code, "data-analyst");
  assert.equal(agentForSkills(["Requirements extraction"]).code, "document-reader");
  assert.equal(agentForSkills(["Data analysis", "React"]), null);
  assert.equal(agentForSkills(["Data analysis", "Requirements extraction"]), null, "two agents don't share one role");
  assert.equal(agentForSkills(["Data"]), null);
  assert.equal(agentForSkills([]), null);
  for (const a of AGENTS) if (a.roleSkills) assert.ok(a.evaluation, `${a.code} can hold a role, so its evaluation is published`);
});

test("long chains of agents' roles are worked out once per role, not once per path", async () => {
  // 3 roles a layer, each waiting for the whole layer before: 3^12 paths
  const id = (l, i) => `${l}-${i}`;
  const roles = Array.from({ length: 13 }, (_, l) => [0, 1, 2].map((i) => ({ _id: id(l, i), title: id(l, i), dependsOn: l ? [0, 1, 2].map((k) => id(l - 1, k)) : [], agent: { code: "data-analyst" } }))).flat();
  const now = new Date("2027-01-04T10:00:00Z");
  const started = Date.now();
  const status = await prerequisiteStatus({ _id: new mongoose.Types.ObjectId(), roles }, [id(12, 0)], { now });
  assert.ok(Date.now() - started < 3000);
  assert.deepEqual([...status.keys()], [id(12, 0)]);
  assert.equal(status.get(id(12, 0)).end.toISOString().slice(0, 10), "2027-01-17"); // 13 days, one a layer
});

test("the plan with an agent sits next to the people-only plans and is dated through the agent's day", async () => {
  const client = await newUser();
  const [collector, analyst, dev] = await people(3);
  const project = await team(client, { deadline: ymd(40) });
  const [collect, report, web] = project.roles;
  await propose(collector, project, collect, 30000);
  const human = await propose(analyst, project, report, 20000);
  await propose(dev, project, web, 45000);

  const body = await options(client, project);
  const best = body.options.find((o) => o.kind === "best");
  const hybrid = body.options.find((o) => o.kind === "hybrid");
  assert.equal(best.people, 3);
  assert.ok(best.picks.some((p) => p.candidateId === human._id), "the people-only plan never swaps a person for an agent");
  assert.equal(hybrid.people, 2);
  assert.equal(hybrid.total, 75000);
  const seat = hybrid.picks.find((p) => p.roleId === report._id);
  assert.equal(seat.agent, "data-analyst");
  assert.equal(seat.freelancerId, null);
  assert.equal(seat.price, 0);
  const at = (id) => hybrid.picks.find((p) => p.roleId === id);
  assert.equal(seat.start, at(collect._id).finish);
  assert.equal(at(web._id).start, seat.start + 1);
  // quality counts the people only: the agent has no invented score
  assert.equal(hybrid.quality, at(collect._id).quality + at(web._id).quality);
  assert.deepEqual(body.agents.map((a) => [a.roleId, a.code, a.offered, a.applicants]), [[report._id, "data-analyst", true, 1]]);

  const kept = await options(client, project, `?people=${report._id}`);
  assert.equal(kept.options.some((o) => o.kind === "hybrid"), false);
  assert.equal(kept.agents[0].offered, false);
});

test("a role nobody applied for can still be covered, and a team keeps at least one person", async () => {
  const client = await newUser();
  const [collector, dev] = await people(2);
  const project = await team(client);
  const [collect, report, web] = project.roles;
  await propose(collector, project, collect, 30000);
  await propose(dev, project, web, 45000);
  const body = await options(client, project);
  assert.equal(body.infeasible.missing[0].roleId, report._id);
  assert.equal(body.infeasible.remedies[0].kind, "use_agent");
  const hybrid = body.options.find((o) => o.kind === "hybrid");
  assert.equal(hybrid.picks.length, 3);

  const both = await team(client, { roles: [{ title: "Report", skills: ["Data analysis"], budget: 20000 }, { title: "Requirements", skills: ["Requirements extraction"], budget: 20000 }] });
  await propose(dev, both, both.roles[0], 15000);
  const o = await options(client, both);
  assert.deepEqual(o.agents.filter((a) => a.offered).map((a) => a.roleId), [both.roles[1]._id], "the role with an applicant stays with people");
  const all = await apply(client, both, [{ roleId: both.roles[0]._id, agent: "data-analyst" }, { roleId: both.roles[1]._id, agent: "document-reader" }]);
  assert.equal(all.status, 400);
  assert.equal(all.body.details.code, "PEOPLE_NEEDED");
});

test("giving a role to an agent, taking it back, and what nobody may do", async () => {
  const client = await newUser();
  const other = await newUser();
  const [analyst, late] = await people(2);
  const project = await team(client);
  const [collect, report] = project.roles;
  const waiting = await propose(analyst, project, report, 18000);

  assert.equal((await apply(other, project, [{ roleId: report._id, agent: "data-analyst" }])).status, 403);
  const wrong = await apply(client, project, [{ roleId: collect._id, agent: "data-analyst" }]);
  assert.equal(wrong.body.details.code, "AGENT_NOT_ABLE");
  assert.equal((await apply(client, project, [{ roleId: report._id, agent: "document-reader" }])).status, 400);

  const given = await apply(client, project, [{ roleId: report._id, agent: "data-analyst" }]);
  assert.equal(given.status, 200, JSON.stringify(given.body));
  assert.deepEqual(given.body.changes, [{ roleId: report._id, title: "Sales report", from: 20000, to: 0 }]);
  const page = (await client.agent.get(`/api/projects/single/${project._id}`)).body;
  assert.equal(page.roles[1].agent.name, "Data analyst");
  assert.equal(page.roles[1].agent.budgetBefore, undefined);

  // the seat is taken: no new proposals, no hire, but the person who applied is not turned away yet
  assert.equal((await late.agent.post("/api/proposals").send({ projectId: project._id, roleId: report._id, coverLetter: "I can do this part of the work well.", hourlyPrice: 9000 })).status, 400);
  assert.equal((await client.agent.post(`/api/proposals/${waiting._id}/accept`).send({ provider: "mock" })).status, 400);
  assert.equal((await Proposal.findById(waiting._id)).status, "pending");

  // editing the project keeps the agent on its role, and its budget share stays at zero
  const edit = await client.agent.put(`/api/projects/${project._id}`).send({ roles: page.roles.map((r) => ({ _id: r._id, title: r.title, skills: r._id === report._id ? ["React"] : r.skills, budget: r.budget || 5, dependsOn: r.dependsOn })) });
  assert.equal(edit.status, 200, JSON.stringify(edit.body));
  assert.equal(edit.body.roles[1].agent.code, "data-analyst");
  assert.deepEqual([edit.body.roles[1].budget, edit.body.roles[1].skills], [0, ["Data analysis", "Reporting"]]);
  const drop = await client.agent.put(`/api/projects/${project._id}`).send({ roles: page.roles.filter((r) => r._id !== report._id) });
  assert.equal(drop.status, 400);

  assert.equal((await other.agent.delete(`/api/projects/${project._id}/roles/${report._id}/agent`)).status, 403);
  const back = await client.agent.delete(`/api/projects/${project._id}/roles/${report._id}/agent`);
  assert.equal(back.status, 200, JSON.stringify(back.body));
  assert.equal(back.body.roles[1].agent, null);
  assert.equal(back.body.roles[1].budget, 20000);
  assert.equal((await client.agent.delete(`/api/projects/${project._id}/roles/${report._id}/agent`)).status, 409);
  assert.equal((await client.agent.post(`/api/proposals/${waiting._id}/accept`).send({ provider: "mock" })).status, 201);
});

test("the agent works only through the client's run; the accepted result finishes the role and reaches the team", async () => {
  const client = await newUser();
  const stranger = await newUser();
  const [collector, analyst, dev] = await people(3);
  const project = await team(client);
  const [collect, report, web] = project.roles;
  const pCollect = await propose(collector, project, collect, 30000);
  const pReport = await propose(analyst, project, report, 20000);
  const pWeb = await propose(dev, project, web, 45000);

  const early = await runFor(client, project, report);
  assert.equal(early.status, 409, "the agent doesn't hold the role yet");
  const hybrid = (await options(client, project)).options.find((o) => o.kind === "hybrid");
  const picks = hybrid.picks.map((p) => (p.agent ? { roleId: p.roleId, agent: p.agent } : { proposalId: p.candidateId }));
  const applied = await apply(client, project, picks);
  assert.equal(applied.status, 200, JSON.stringify(applied.body));
  assert.equal(applied.body.agents[0].agent, "data-analyst");

  // the plan keeps its dates after the agent took its seat: the page waits for the report, which waits for the data
  const left = await options(client, project);
  assert.deepEqual(left.roles.map((r) => r.id), [collect._id, web._id]);
  const again = left.options.find((o) => o.kind === "best");
  const finish = again.picks.find((p) => p.roleId === collect._id).finish;
  assert.equal(again.picks.find((p) => p.roleId === web._id).start, finish + 1);
  assert.equal(again.picks.some((p) => p.agent), false);

  assert.equal((await pay(client, pCollect)).status, 201);
  assert.equal((await client.agent.get(`/api/workspace/${project._id}`)).body.lifecycle.blockers.find((b) => b.code === "AGENT_WORK_OPEN").roles[0], "Sales report");
  assert.equal((await runFor(stranger, project, report)).status, 404);
  assert.equal((await runFor(client, project, report, "document-reader", { text: "The page must show the total of every month." })).status, 409);

  const first = await runFor(client, project, report);
  assert.equal(first.body.status, "awaiting_review");
  assert.equal((await client.agent.post(`/api/agents/runs/${first.body._id}/review`).send({ decision: "reject" })).status, 200);
  assert.equal((await Project.findById(project._id)).roles[1].agent.doneAt, null, "a rejected result changes nothing on the project");

  const run = await runFor(client, project, report);
  const url = `/api/agents/runs/${run.body._id}`;
  assert.equal((await collector.agent.get(url)).status, 404, "nobody else sees a result the client has not accepted");
  assert.equal((await client.agent.post(`${url}/review`).send({ decision: "accept", note: "private note" })).status, 200);
  const role = (await Project.findById(project._id)).roles[1];
  assert.equal(role.agent.runId, run.body._id);
  assert.ok(role.agent.doneAt);
  assert.equal((await Proposal.findById(pReport._id)).status, "rejected");
  assert.equal((await Proposal.findById(pWeb._id)).status, "pending", "only applicants for this role are told");

  const seen = await collector.agent.get(url);
  assert.equal(seen.status, 200);
  assert.equal(seen.body.shared, true);
  assert.ok(seen.body.output);
  for (const k of ["input", "review", "events", "maxSpendDZD"]) assert.equal(seen.body[k], undefined, `${k} stays with the client`);
  assert.equal((await dev.agent.get(url)).status, 404, "an applicant is not on the team");
  assert.equal((await stranger.agent.get(url)).status, 404);
  assert.equal(await Notification.countDocuments({ userId: collector.user._id, title: "An agent's result is ready" }), 1);
  const ws = (await client.agent.get(`/api/workspace/${project._id}`)).body;
  assert.equal(ws.lifecycle.blockers.some((b) => b.code === "AGENT_WORK_OPEN"), false);

  // deleting the run removes the link; the role stays done
  assert.equal((await client.agent.delete(url)).status, 204);
  const kept = (await Project.findById(project._id)).roles[1].agent;
  assert.equal(kept.runId, null);
  assert.ok(kept.doneAt);
});

test("a hire that waits for an agent's role is refused until the result is accepted or the start moves", async () => {
  const client = await newUser();
  const [collector, dev] = await people(2);
  const project = await team(client, {
    roles: [
      { title: "Collection", skills: ["Excel"], budget: 20000 },
      { title: "Sales report", skills: ["Data analysis"], budget: 20000 },
      { title: "Web page", skills: ["React"], budget: 50000, dependsOn: ["1"] },
    ],
  });
  const [, report, web] = project.roles;
  await propose(collector, project, project.roles[0], 20000);
  const p = await propose(dev, project, web, 45000);
  assert.equal((await apply(client, project, [{ roleId: report._id, agent: "data-analyst" }])).status, 200);
  const blocked = await client.agent.post(`/api/proposals/${p._id}/accept`).send({ provider: "mock" });
  assert.equal(blocked.status, 409, JSON.stringify(blocked.body));
  assert.match(blocked.body.message, /Run the agent and accept its result first/);
  const run = await runFor(client, project, report);
  assert.equal((await client.agent.post(`/api/agents/runs/${run.body._id}/review`).send({ decision: "accept" })).status, 200);
  assert.equal((await client.agent.post(`/api/proposals/${p._id}/accept`).send({ provider: "mock" })).status, 201);
});
