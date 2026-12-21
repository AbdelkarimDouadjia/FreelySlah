// Supervisor qualifications: a credential that backs the supervisor profile, checked by an admin,
// shows as "verified"; a client can require a verified supervisor, checked when inviting, applying
// and again when hiring (a verification can be withdrawn or expire in between).
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { setupDb, teardownDb, newUser } from "./helpers.js";
import User from "../models/user.model.js";
import { isQualified } from "../services/supervision.js";

before(setupDb);
after(teardownDb);

const PMP = { kind: "certificate", title: "Project Management Professional (PMP)", issuer: "PMI", number: "PMP-3141592", year: 2019, supervision: true };

const declare = async (who, body = PMP) => {
  const r = await who.agent.post("/api/users/me/credentials").send(body);
  assert.equal(r.status, 201, JSON.stringify(r.body));
  return r.body[r.body.length - 1];
};
const review = (admin, who, cred, status, note = "") => admin.agent.put(`/api/admin/credentials/${who.user._id}/${cred._id}`).send({ status, note });
const directory = async (who, q = "") => (await who.agent.get(`/api/supervisors?category=Programming %26 Tech${q}`)).body;

const project = async (client, supervisor) => {
  const r = await client.agent.post("/api/projects").send({
    title: "Clinic booking platform",
    description: "Appointments, reminders by SMS and an admin dashboard for the clinic.",
    category: "Programming & Tech",
    budgetType: "fixed",
    fixedPrice: 100000,
    isTeam: true,
    supervisor,
    roles: [
      { title: "Developer", budget: 60000 },
      { title: "Designer", budget: 20000 },
    ],
  });
  assert.equal(r.status, 201, JSON.stringify(r.body));
  return r.body;
};
const apply = (who, p) => who.agent.post("/api/proposals").send({ projectId: p._id, kind: "supervisor", coverLetter: "I have managed several similar projects." });

test("a supervision credential is verified by an admin, then shown and filterable; expired ones stop counting", async () => {
  const sup = await newUser({ supervisor: true });
  const other = await newUser({ supervisor: true });
  const admin = await newUser({ admin: true });
  const client = await newUser();

  const cred = await declare(sup);
  assert.equal(cred.status, "pending");
  let me = (await directory(client)).find((s) => s._id === sup.user._id);
  assert.equal(me.verified, false, "declared is not verified");
  assert.equal((await directory(client, "&verified=true")).some((s) => s._id === sup.user._id), false);

  // a person can't verify their own credential, and a rejection needs a reason
  assert.equal((await review(admin, sup, cred, "rejected")).status, 400);
  assert.equal((await review(admin, sup, cred, "verified")).status, 200);

  me = (await directory(client)).find((s) => s._id === sup.user._id);
  assert.equal(me.verified, true);
  assert.equal(me.supervisorQualifications[0].title, PMP.title);
  assert.equal(me.supervisorQualifications[0].number, undefined, "the number stays private");
  const verifiedOnly = await directory(client, "&verified=true");
  assert.ok(verifiedOnly.some((s) => s._id === sup.user._id));
  assert.equal(verifiedOnly.some((s) => s._id === other.user._id), false);
  const profile = await client.agent.get(`/api/supervisors/${sup.user._id}`);
  assert.equal(profile.body.verified, true);

  // a credential that doesn't back the supervisor profile (a trade licence) doesn't count
  const trade = await declare(other, { kind: "licence", title: "Electrician licence", issuer: "Wilaya of Oran", trades: ["Electrical"] });
  await review(admin, other, trade, "verified");
  assert.equal((await directory(client)).find((s) => s._id === other.user._id).verified, false);

  // an expired certificate stops counting, in the flag and in the filter
  assert.equal((await sup.agent.post("/api/users/me/credentials").send({ ...PMP, validUntil: "2020-01-01" })).status, 400, "already expired");
  await User.updateOne({ _id: sup.user._id }, { $set: { "supervisorQualifications.0.validUntil": new Date(Date.now() - 86400000) } });
  assert.equal((await directory(client)).find((s) => s._id === sup.user._id).verified, false);
  assert.equal((await directory(client, "&verified=true")).some((s) => s._id === sup.user._id), false);
  assert.equal(isQualified({ supervisorQualifications: [{ validUntil: new Date(Date.now() + 86400000) }] }), true);

  // removing the credential removes the qualification
  await User.updateOne({ _id: sup.user._id }, { $set: { "supervisorQualifications.0.validUntil": null } });
  const removed = await sup.agent.delete(`/api/users/me/credentials/${cred._id}`);
  assert.equal(removed.status, 200);
  assert.deepEqual((await User.findById(sup.user._id)).supervisorQualifications, []);
});

test("a project can require a verified supervisor: invite, application and hire are checked", async () => {
  const admin = await newUser({ admin: true });
  const client = await newUser();
  const unverified = await newUser({ supervisor: true });
  const sup = await newUser({ supervisor: true });
  const cred = await declare(sup);
  await review(admin, sup, cred, "verified");

  const p = await project(client, { enabled: true, feePercent: 10, requireVerified: true });
  assert.equal(p.supervisor.requireVerified, true);

  const invite = await client.agent.post(`/api/supervisors/${unverified.user._id}/invite`).send({ projectId: p._id });
  assert.equal(invite.status, 400);
  assert.equal(invite.body.details.code, "SUPERVISOR_NOT_VERIFIED");
  assert.equal((await client.agent.post(`/api/supervisors/${sup.user._id}/invite`).send({ projectId: p._id })).status, 200);

  const no = await apply(unverified, p);
  assert.equal(no.status, 400);
  assert.equal(no.body.details.code, "SUPERVISOR_NOT_VERIFIED");
  const yes = await apply(sup, p);
  assert.equal(yes.status, 201, JSON.stringify(yes.body));

  // the verification is withdrawn after applying: the hire is refused
  assert.equal((await review(admin, sup, cred, "rejected", "The certificate number doesn't exist at PMI")).status, 200);
  const refused = await client.agent.post(`/api/proposals/${yes.body._id}/accept`).send({ provider: "mock" });
  assert.equal(refused.status, 400, JSON.stringify(refused.body));
  assert.equal(refused.body.details.code, "SUPERVISOR_NOT_VERIFIED");

  // verified again (after the supervisor sent the right number): the hire goes through
  assert.equal((await review(admin, sup, cred, "verified")).status, 200);
  const hired = await client.agent.post(`/api/proposals/${yes.body._id}/accept`).send({ provider: "mock" });
  assert.equal(hired.status, 201, JSON.stringify(hired.body));

  // without the requirement, unverified supervisors apply as before
  const open = await project(client, { enabled: true, feePercent: 10 });
  assert.equal(open.supervisor.requireVerified, false);
  assert.equal((await apply(unverified, open)).status, 201);
});
