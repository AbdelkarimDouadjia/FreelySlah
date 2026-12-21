// Second acceptance scenario: a team put together before anyone bids, planned in time, hired on
// the agreed schedule, and paid.
//
//   A dental practice in Blida wants a showcase site with online booking in 30 days, for at most
//   120 000 DA: a UI designer first, then a web developer who starts once the design is done.
//   Designer and developer declare their availability. The client posts the project with a start
//   date, a deadline and the dependency, opens "Find a team", sees both suggested, and each says
//   they're interested with a price and a plan. She proposes the team; both accept version 1. The
//   designer then raises her price: the team goes back to "proposed" as version 2, an answer to
//   version 1 is refused, the developer accepts again and the client confirms the new terms. Each
//   member turns their place into a formal proposal. A cheaper designer who can't start before
//   two weeks also applies: his team would be cheaper but would finish after the deadline, and the
//   team builder never offers it. The client uses the feasible team; the developer's slot starts
//   when the design ends, so he must agree to it before he can be hired. Another client tries to
//   book the designer for the same weeks at the same moment: one booking wins, the other is
//   refused. The designer's order reserves exactly her agreed slot; the developer is hired on two
//   milestones inside his. The work runs in the workspace (design approved before integration),
//   every delivery is accepted, each seller is credited exactly their price minus the commission,
//   and the books reconcile.
//
// Driven through the browser: availability (designer, developer), the project form with dates,
// two roles and the dependency, "Find a team" (suggested, interested, proposing the team,
// confirming the new terms), the freelancers' interest forms and team answers, sending the
// proposals, the team builder (options and "Use this team"), the developer's schedule agreement,
// the developer's milestone hire and first payment, the second milestone's payment, deliveries
// and acceptances of the developer's orders, and the admin reconciliation page.
//
// Prepared through the API (disclosed): accounts and profiles (registration, email verification,
// skills), the late designer's availability and proposal, the designer's price change, the other
// client's project and the designer's proposal there, the simultaneous bookings (they must be
// simultaneous, so they can't be clicks), the designer's hire payment, workspace tasks, the
// designer's delivery and its acceptance, and the negative checks (HTTP status codes).
//
//   BASE_URL=http://localhost:5173 ADMIN_EMAIL=... ADMIN_PASSWORD=... node e2e/teamflow.mjs
import { createRequire } from "node:module";
import { answerDialogs } from "./dialogs.mjs";

const { chromium } = createRequire(import.meta.url)("playwright");
const BASE = (process.env.BASE_URL || "http://localhost:5173").replace(/\/$/, "");
const API = (process.env.API_URL || `${BASE}/api`).replace(/\/$/, "");
const ADMIN = { email: process.env.ADMIN_EMAIL, password: process.env.ADMIN_PASSWORD };
const FEE_PERCENT = Number(process.env.PLATFORM_FEE_PERCENT || 10);
const R = Date.now().toString(36);
const PASSWORD = `Tz8!${R}-qWvLm#`;
const BUDGET = 120000;
const TITLE = `Site vitrine et prise de rendez-vous pour un cabinet dentaire ${R}`;
const DESCRIPTION =
  "Notre cabinet dentaire à Blida veut un site vitrine avec prise de rendez-vous en ligne. D'abord les maquettes (UI) puis l'intégration web. Livraison en 30 jours, budget maximum 120 000 DA.";
const ROLE_DESIGN = `Designer UI ${R}`;
const ROLE_DEV = `Développeur web ${R}`;

const day = (offset) => new Date(Date.now() + offset * 86400000).toISOString().slice(0, 10);
const START = 1; // the project starts tomorrow
const DEADLINE = 30;

const person = (fname, lname, extra = {}) => ({ fname, lname: `${lname} ${R.toUpperCase()}`, email: `${fname.toLowerCase()}.${R}@e2e.test`, ...extra });
const CLIENT = person("Amina", "Saadi");
const OTHER = person("Hichem", "Brahimi");
const DESIGN = person("Lina", "Kaci", { title: `Designer UI/UX, maquettes Figma ${R}`, skills: ["Figma", "UI Design"], price: 40000, price2: 44000, plan: { start: START, days: 10, hours: 20 } });
const DEV = person("Riad", "Ferhat", { title: `Développeur web React et Node.js ${R}`, skills: ["React", "Node.js"], price: 60000, plan: { start: START, days: 12, hours: 20 } });
const LATE = person("Omar", "Zitouni", { title: `Designer UI Figma ${R}`, skills: ["Figma", "UI Design"], price: 30000, plan: { start: 16, days: 10, hours: 20 } });
const name = (p) => `${p.fname} ${p.lname}`;
const M1 = 30000;
const M2 = DEV.price - M1;

const results = [];
const errors = [];
let browser;
let failed = false;
const step = async (label, fn, { always = false } = {}) => {
  if (failed && !always) {
    results.push(`  skip ${label}`);
    return;
  }
  const t0 = Date.now();
  try {
    await fn();
    results.push(`  ok   ${label} (${Date.now() - t0} ms)`);
  } catch (e) {
    results.push(`  FAIL ${label}: ${e.message.split("\n")[0]}`);
    process.exitCode = 1;
    failed = true;
    if (process.env.SHOT_DIR) {
      const pages = browser.contexts().flatMap((c) => c.pages());
      await Promise.all(pages.map((p, i) => p.screenshot({ path: `${process.env.SHOT_DIR}/teamflow-${results.length}-${i}.png` }).catch(() => {})));
    }
  }
};
const expect = (cond, msg) => {
  if (!cond) throw new Error(msg);
};

browser = await chromium.launch();
const newPage = async () => {
  const page = await (await browser.newContext({ locale: "en-GB" })).newPage();
  page.setDefaultTimeout(15000);
  page.on("pageerror", (e) => errors.push(`pageerror ${page.url()}: ${e.message}`));
  answerDialogs(page, () => "");
  return page;
};
const call = async (page, method, path, data) => {
  const r = await page.request.fetch(`${API}${path}`, { method, data });
  const text = await r.text();
  let body;
  try {
    body = JSON.parse(text);
  } catch {
    body = text;
  }
  return { status: r.status(), body };
};
const api = async (page, method, path, data) => {
  const { status, body } = await call(page, method, path, data);
  if (status >= 400) throw new Error(`${method} ${path}: ${status} ${JSON.stringify(body).slice(0, 300)}`);
  return body;
};
const refused = async (page, method, path, data, statuses = [400, 403, 404, 409]) => {
  const { status, body } = await call(page, method, path, data);
  expect(statuses.includes(status), `${method} ${path} should be refused, got ${status} ${JSON.stringify(body).slice(0, 200)}`);
  return body;
};
const mailToken = async (email) => {
  for (let i = 0; i < 40; i++) {
    const res = await fetch(`${API}/dev/mail?to=${encodeURIComponent(email)}`);
    const token = (await res.json()).map((m) => m.text.match(/token=([a-f0-9]{64})/)?.[1]).find(Boolean);
    if (token) return token;
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error(`no verification email for ${email}`);
};
const dismissToasts = async (page) => {
  for (const b of await page.locator(".Toastify__close-button").all()) await b.click({ timeout: 2000 }).catch(() => {});
};
const payWithTestMethod = async (page, buttonName, outcome = "successful") => {
  await page.getByText("Test payment", { exact: true }).click();
  await page.getByRole("button", { name: buttonName }).click();
  await page.waitForURL(/\/payment\/mock/);
  await page.getByRole("button", { name: `Simulate ${outcome} payment` }).click();
};
const ordersOf = async (page, projectId, sellerId) => {
  const res = await api(page, "GET", `/orders?role=buyer&projectId=${projectId}`);
  return (Array.isArray(res) ? res : res.items || res.orders).filter((o) => String(o.sellerId) === String(sellerId));
};
const sameDay = (a, b) => new Date(a).toISOString().slice(0, 10) === new Date(b).toISOString().slice(0, 10);

const pages = {};
const ids = {};
const wallet0 = {};
let projectId = "";
let otherProjectId = "";
const proposals = {};
const slots = {};

await step("setup (API): the client, another client and three freelancers register, verify their email and describe their skills", async () => {
  for (const p of [CLIENT, OTHER, DESIGN, DEV, LATE]) {
    const page = await newPage();
    pages[p.fname] = page;
    const user = await api(page, "POST", "/auth/register", { fname: p.fname, lname: p.lname, email: p.email, password: PASSWORD });
    ids[p.fname] = user._id || (await api(page, "GET", "/auth/me"))._id;
    await api(page, "POST", "/auth/verify-email", { token: await mailToken(p.email) });
    if (p.skills) {
      await api(page, "PUT", `/users/${ids[p.fname]}`, {
        isSeller: true,
        freelancerType: "service",
        profileTitle: p.title,
        userOccupation: p.title,
        state: "Blida",
        desc: `${p.title}. Basé(e) à Blida, sites pour cabinets médicaux et commerces.`,
        userProfile: [{ userSkills: p.skills.map((skill) => ({ skill })) }],
      });
      wallet0[p.fname] = (await api(page, "GET", "/wallet")).balance;
    }
    await page.goto(`${BASE}/`); // the browser context now carries the session cookie
  }
});

await step("1. the designer and the developer declare their availability in Settings (the late designer through the API)", async () => {
  for (const [who, hours, jobs] of [["Lina", 25, 1], ["Riad", 30, 2]]) {
    const page = pages[who];
    await page.goto(`${BASE}/settings/availability`);
    await page.locator('input[name="weeklyHours"]').fill(String(hours));
    await page.locator('input[name="maxConcurrentJobs"]').fill(String(jobs));
    await page.getByRole("button", { name: "Save", exact: true }).click();
    await page.getByText("Availability saved").waitFor();
    const me = await api(page, "GET", "/auth/me");
    expect(me.workPlan?.weeklyHours === hours && me.workPlan?.maxConcurrentJobs === jobs, `${who}'s plan saved: ${JSON.stringify(me.workPlan)}`);
  }
  await api(pages.Omar, "PUT", `/users/${ids.Omar}`, { workPlan: { weeklyHours: 20, earliestStart: day(LATE.plan.start), maxConcurrentJobs: 1, absences: [] } });
});

await step("2. the client posts the project with a start date, a deadline and two roles, the developer starting after the designer", async () => {
  const c = pages.Amina;
  await c.goto(`${BASE}/createproject`);
  await c.getByLabel("Project title").fill(TITLE);
  await c.getByLabel("Description").fill(DESCRIPTION);
  await c.getByLabel("Fixed price (DZD)").fill(String(BUDGET));
  // the placeholder disappears once a skill is in, so keep the element itself
  const skillBox = await c.getByPlaceholder("Type a skill and press Enter").elementHandle();
  for (const s of [...DESIGN.skills, ...DEV.skills]) {
    await skillBox.fill(s);
    await skillBox.press("Enter");
  }
  await c.locator('input[name="startDate"]').fill(day(START));
  await c.locator('input[name="deadline"]').fill(day(DEADLINE));
  await c.getByText("Build a team of freelancers").click();
  const titles = c.getByPlaceholder(/^Role \d, e\.g\. Web developer$/);
  const skills = c.getByPlaceholder("Skills, comma separated");
  const budgets = c.getByPlaceholder("Budget DZD");
  await titles.nth(0).fill(ROLE_DESIGN);
  await skills.nth(0).fill(DESIGN.skills.join(", "));
  await budgets.nth(0).fill("45000");
  await titles.nth(1).fill(ROLE_DEV);
  await skills.nth(1).fill(DEV.skills.join(", "));
  await budgets.nth(1).fill("70000");
  await c.getByLabel(ROLE_DESIGN, { exact: true }).check(); // on the developer's row: "Starts after: Designer UI"
  await c.getByRole("button", { name: "Post project" }).click();
  await c.waitForURL(/\/manageprojects\/[a-f0-9]{24}$/);
  projectId = c.url().split("/").pop();
  const p = await api(c, "GET", `/projects/single/${projectId}`);
  const project = p.project || p;
  ids.roleDesign = project.roles.find((r) => r.title === ROLE_DESIGN)?._id;
  ids.roleDev = project.roles.find((r) => r.title === ROLE_DEV)?._id;
  expect(ids.roleDesign && ids.roleDev, `roles: ${project.roles.map((r) => r.title).join(", ")}`);
  expect(project.roles.find((r) => r._id === ids.roleDev).dependsOn.includes(ids.roleDesign), "the developer waits for the designer");
  expect(sameDay(project.deadline, day(DEADLINE)) && sameDay(project.startDate, day(START)), `dates ${project.startDate} → ${project.deadline}`);
});

await step("3. “Find a team”: the platform suggests the designer and the developer for their roles, before anyone applied", async () => {
  const c = pages.Amina;
  await c.goto(`${BASE}/manageprojects/${projectId}?tab=discovery`);
  await c.getByTestId("team-discovery").waitFor();
  for (const p of [DESIGN, DEV]) await c.getByTestId("discovery-suggested").filter({ hasText: name(p) }).first().waitFor();
  const d = await api(c, "GET", `/projects/${projectId}/discovery`);
  expect(d.candidates.some((x) => x.freelancerId === ids.Lina && x.roleId === ids.roleDesign && x.status === "suggested"), "designer suggested for the design role");
});

await step("4. both say they're interested, with a price and a plan; the client sees them as interested", async () => {
  for (const [who, p, role] of [["Lina", DESIGN, ROLE_DESIGN], ["Riad", DEV, ROLE_DEV]]) {
    const page = pages[who];
    await page.goto(`${BASE}/project/${projectId}`);
    const box = page.getByTestId("freelancer-discovery");
    await box.locator('select[name="interestRole"]').selectOption({ label: role });
    await box.locator('input[name="interestPrice"]').fill(String(p.price));
    await box.locator('textarea[name="interestNote"]').fill(`${p.title} : plusieurs sites de cabinets médicaux livrés à Blida.`);
    await box.locator('input[type="date"]').fill(day(p.plan.start));
    await box.locator('input[type="number"]').nth(1).fill(String(p.plan.days));
    await box.locator('input[type="number"]').nth(2).fill(String(p.plan.hours));
    await box.getByRole("button", { name: "I'm interested" }).click();
    await page.getByText("The client sees you are interested.").waitFor();
  }
  const c = pages.Amina;
  await c.reload();
  for (const p of [DESIGN, DEV]) await c.getByTestId("discovery-interested").filter({ hasText: name(p) }).first().waitFor();
});

await step("negative: a team with a freelancer who never said they're interested is refused", async () => {
  await refused(pages.Amina, "POST", `/projects/${projectId}/teams`, { members: [{ roleId: ids.roleDesign, freelancerId: ids.Omar }, { roleId: ids.roleDev, freelancerId: ids.Riad }] }, [400, 409]);
});

await step("5–6. the client proposes the team of the interested; both members accept version 1 and the team is confirmed", async () => {
  const c = pages.Amina;
  await dismissToasts(c);
  await c.getByTestId("discovery-team").getByRole("button", { name: "Propose this team" }).click();
  await c.getByTestId("team-draft-proposed").waitFor();
  for (const who of ["Lina", "Riad"]) {
    const page = pages[who];
    await page.goto(`${BASE}/project/${projectId}`);
    await page.getByTestId("my-team-proposed").getByRole("button", { name: "Accept the team" }).click();
    await page.getByText("You accepted the team.").waitFor();
  }
  await c.reload();
  await c.getByTestId("team-draft-confirmed").waitFor();
  const d = await api(c, "GET", `/projects/${projectId}/discovery`);
  const team = d.drafts.find((x) => x.status === "confirmed");
  expect(team && team.version === 1, `confirmed version ${team?.version}`);
  ids.team = team._id;
});

await step("7. the designer raises her price (API): version 2 needs everyone again; an answer to version 1 is refused; the developer and the client confirm version 2", async () => {
  await api(pages.Lina, "POST", `/projects/${projectId}/interest`, {
    roleId: ids.roleDesign,
    price: DESIGN.price2,
    note: `${DESIGN.title} : maquettes complètes, version mobile comprise.`,
    plan: { startDate: day(DESIGN.plan.start), durationDays: DESIGN.plan.days, weeklyHours: DESIGN.plan.hours },
  });
  const body = await refused(pages.Riad, "POST", `/projects/teams/${ids.team}/respond`, { accept: true, version: 1 }, [409]);
  expect(/TEAM_CHANGED/.test(JSON.stringify(body)), `refusal names the change: ${JSON.stringify(body).slice(0, 200)}`);
  // nobody can turn a place into a proposal while version 2 waits
  await refused(pages.Riad, "POST", `/projects/teams/${ids.team}/proposal`, undefined, [400, 409]);
  const dev = pages.Riad;
  await dev.goto(`${BASE}/project/${projectId}`);
  await dev.getByTestId("my-team-proposed").getByText(/version 2/).waitFor();
  await dev.getByTestId("my-team-proposed").getByRole("button", { name: "Accept the team" }).click();
  await dev.getByText("You accepted the team.").waitFor();
  const c = pages.Amina;
  await c.goto(`${BASE}/manageprojects/${projectId}?tab=discovery`);
  await c.getByTestId("team-terms-changed").waitFor();
  await dismissToasts(c);
  await c.getByRole("button", { name: "Confirm the new terms" }).click();
  await c.getByTestId("team-draft-confirmed").waitFor();
  const d = await api(c, "GET", `/projects/${projectId}/discovery`);
  const team = d.drafts.find((x) => x._id === ids.team);
  expect(team.status === "confirmed" && team.version === 2, `team ${team.status} v${team.version}`);
  expect(team.members.find((m) => m.freelancerId === ids.Lina).price === DESIGN.price2, "version 2 carries the new price");
});

await step("8. each member turns their place into a formal proposal, at the agreed terms", async () => {
  for (const who of ["Lina", "Riad"]) {
    const page = pages[who];
    await page.goto(`${BASE}/project/${projectId}`);
    await dismissToasts(page);
    await page.getByTestId("my-team-confirmed").getByRole("button", { name: "Send my proposal" }).click();
    await page.getByText("Proposal sent. The client can now hire you.").waitFor();
  }
  const all = await api(pages.Amina, "GET", `/proposals?projectId=${projectId}`);
  const list = Array.isArray(all) ? all : all.items || all.proposals;
  proposals.design = list.find((x) => x.sellerId === ids.Lina);
  proposals.dev = list.find((x) => x.sellerId === ids.Riad);
  expect(proposals.design?.totalPrice === DESIGN.price2 || proposals.design?.hourlyPrice === DESIGN.price2, `designer's proposal at ${DESIGN.price2}: ${JSON.stringify(proposals.design).slice(0, 200)}`);
  expect(proposals.dev, "developer's proposal");
});

await step("9. a cheaper designer who can only start in two weeks applies (API); his team fits the money but not the deadline, and the team builder never offers it", async () => {
  proposals.late = await api(pages.Omar, "POST", "/proposals", {
    projectId,
    roleId: ids.roleDesign,
    coverLetter: "Designer UI, maquettes Figma pour sites de santé. Disponible dans deux semaines.",
    hourlyPrice: LATE.price,
    startDate: day(LATE.plan.start),
    durationDays: LATE.plan.days,
    weeklyHours: LATE.plan.hours,
  });
  expect(LATE.price + DEV.price <= 115000 && LATE.price + DEV.price < DESIGN.price2 + DEV.price, "the late team is cheaper and within the roles' money");
  const c = pages.Amina;
  await c.goto(`${BASE}/manageprojects/${projectId}?tab=teams`);
  await c.getByTestId("team-builder").waitFor();
  await c.locator('[data-testid^="team-option-"]').first().waitFor();
  const text = await c.getByTestId("team-builder").innerText();
  expect(text.includes(name(DESIGN)) && text.includes(name(DEV)), "the feasible team is offered");
  const opts = await api(c, "GET", `/projects/${projectId}/team-options`);
  const picked = opts.options.flatMap((o) => o.picks.map((x) => x.candidateId));
  expect(!picked.includes(proposals.late._id), "no option uses the late designer");
  for (const o of opts.options) expect(!o.finishDate || o.finishDate.slice(0, 10) <= day(DEADLINE), `option ${o.kind} finishes ${o.finishDate}`);
});

await step("10–11. she uses the feasible team; the designer's slot is her offer (agreed), the developer's starts when the design ends (proposed)", async () => {
  const c = pages.Amina;
  await dismissToasts(c);
  await c.locator('[data-testid^="team-option-"]').filter({ hasText: name(DESIGN) }).first().getByRole("button", { name: "Use this team" }).click();
  const read = async (id) => (await api(c, "GET", `/proposals/single/${id}`)).schedule || (await api(c, "GET", `/proposals/single/${id}`)).proposal?.schedule;
  for (let i = 0; i < 30 && !(slots.design = await read(proposals.design._id))?.rev; i++) await new Promise((r) => setTimeout(r, 300));
  slots.dev = await read(proposals.dev._id);
  expect(slots.design.status === "agreed", `designer's slot ${slots.design.status}`);
  expect(slots.dev.status === "proposed" && slots.dev.changes.includes("later_start"), `developer's slot ${slots.dev.status} ${slots.dev.changes}`);
  expect(new Date(slots.dev.start) >= new Date(slots.design.end), `developer starts ${slots.dev.start}, design ends ${slots.design.end}`);
  expect(new Date(slots.dev.end) <= new Date(`${day(DEADLINE + 1)}T00:00:00Z`), `developer ends ${slots.dev.end}, deadline ${day(DEADLINE)}`);
});

await step("negative: the developer can't be hired before agreeing to the new dates", async () => {
  const body = await refused(pages.Amina, "POST", `/proposals/${proposals.dev._id}/accept`, { provider: "mock" }, [409]);
  expect(/SCHEDULE_NOT_AGREED/.test(JSON.stringify(body)), JSON.stringify(body).slice(0, 200));
});

await step("11b. the developer agrees to the schedule chosen by the client", async () => {
  const dev = pages.Riad;
  await dev.goto(`${BASE}/project/${projectId}`);
  await dismissToasts(dev);
  await dev.getByTestId("schedule-agreement").getByRole("button", { name: "Agree to this schedule" }).click();
  await dev.getByText("You agreed to the schedule.").waitFor();
  const p = await api(pages.Amina, "GET", `/proposals/single/${proposals.dev._id}`);
  expect((p.schedule || p.proposal?.schedule).status === "agreed", "developer's slot agreed");
});

await step("12. another client books the designer for the same weeks at the same moment (API): one booking wins, the other is refused", async () => {
  const o = pages.Hichem;
  otherProjectId = (await api(o, "POST", "/projects", { title: `Maquettes pour une pharmacie ${R}`, description: "Maquettes Figma d'un site de pharmacie avec catalogue et commande en ligne.", category: "Graphics & Design", budgetType: "fixed", fixedPrice: 40000, startDate: day(START), deadline: day(DEADLINE) }))._id;
  proposals.other = await api(pages.Lina, "POST", "/proposals", { projectId: otherProjectId, coverLetter: "Maquettes Figma de votre site de pharmacie, version mobile comprise.", hourlyPrice: 38000, startDate: day(START), durationDays: 10, weeklyHours: 20 });
  const [mine, theirs] = await Promise.all([
    call(pages.Amina, "POST", `/proposals/${proposals.design._id}/accept`, { provider: "mock" }),
    call(o, "POST", `/proposals/${proposals.other._id}/accept`, { provider: "mock" }),
  ]);
  const won = [mine, theirs].filter((r) => r.status < 300);
  const lost = [mine, theirs].filter((r) => r.status >= 400);
  expect(won.length === 1 && lost.length === 1, `statuses ${mine.status} / ${theirs.status}`);
  expect(lost[0].status === 409 && /CAPACITY_(FULL|MAX_JOBS)/.test(JSON.stringify(lost[0].body)), `refusal: ${JSON.stringify(lost[0].body).slice(0, 200)}`);
  if (theirs.status < 300) {
    // the other client won the race: they withdraw (unpaid order cancelled) and our client hires her
    results.push("       (the other client won the race this time; their unpaid order is cancelled)");
    await api(o, "POST", `/orders/${theirs.body.orderId || theirs.body.order?._id || theirs.body._id}/cancel`, {});
    ids.designHire = await api(pages.Amina, "POST", `/proposals/${proposals.design._id}/accept`, { provider: "mock" });
  } else ids.designHire = mine.body;
  await api(pages.Amina, "POST", `/payments/${ids.designHire.paymentId}/mock`, { outcome: "success" });
  await refused(o, "POST", `/proposals/${proposals.other._id}/accept`, { provider: "mock" }, [409]);
});

await step("11c. the designer's order reserves exactly her agreed slot", async () => {
  const [order] = (await ordersOf(pages.Amina, projectId, ids.Lina)).filter((x) => x.status !== "cancelled");
  expect(order?.paymentStatus === "held", `designer's order ${order?.paymentStatus}`);
  expect(sameDay(order.plan.start, slots.design.start) && sameDay(order.plan.end, slots.design.end) && order.plan.weeklyHours === slots.design.weeklyHours, `plan ${JSON.stringify(order.plan)} vs slot ${JSON.stringify(slots.design)}`);
  ids.designOrder = order._id;
});

await step("13–14. the developer is hired on two milestones inside his slot (browser); his reservation starts after the design ends", async () => {
  const c = pages.Amina;
  await c.goto(`${BASE}/manageprojects/${projectId}`);
  await dismissToasts(c);
  const card = c.locator("div").filter({ has: c.getByText(name(DEV), { exact: true }) }).filter({ has: c.getByRole("button", { name: "Hire", exact: true }) }).last();
  await card.getByRole("button", { name: "Hire", exact: true }).click();
  await c.getByTestId("hire-milestones").click();
  const titles = c.getByTestId("milestone-title");
  const amounts = c.getByTestId("milestone-amount");
  const dates = c.locator('input[type="date"]');
  const mid = Math.round((new Date(slots.dev.start).getTime() + new Date(slots.dev.end).getTime()) / 2 / 86400000) - Math.floor(Date.now() / 86400000);
  await titles.nth(0).fill("Pages et prise de rendez-vous");
  await amounts.nth(0).fill(String(M1));
  await dates.nth(0).fill(day(mid));
  await titles.nth(1).fill("Mise en ligne");
  await amounts.nth(1).fill(String(M2));
  await dates.nth(1).fill(day(DEADLINE));
  await payWithTestMethod(c, /Pay .*30.000\sDA and hire/);
  await c.getByText("Payment successful!").waitFor();
  const [o] = await ordersOf(c, projectId, ids.Riad);
  expect(o && o.price === M1 && o.paymentStatus === "held", "first milestone held in escrow");
  // with milestones the reservation is held by the contract, for the whole slot
  const contract = await api(c, "GET", `/contracts/${o.contractId}`);
  const plan = (contract.contract || contract).plan;
  expect(sameDay(plan.start, slots.dev.start) && sameDay(plan.end, slots.dev.end), `developer's plan ${JSON.stringify(plan)} vs slot ${slots.dev.start} – ${slots.dev.end}`);
  expect(new Date(plan.start) >= new Date(slots.design.end), "the dependency delays the developer");
  ids.devOrder1 = o._id;
});

await step("negative: the late designer can't take the filled seat; a second team can't be proposed", async () => {
  await refused(pages.Amina, "POST", `/proposals/${proposals.late._id}/accept`, { provider: "mock" }, [400, 409]);
  await refused(pages.Amina, "POST", `/projects/${projectId}/teams`, { members: [{ roleId: ids.roleDesign, freelancerId: ids.Lina }] }, [400, 409]);
});

await step("14b. the workspace follows the plan: the integration task waits for the approved design (API tasks)", async () => {
  const c = pages.Amina;
  const design = await api(c, "POST", `/workspace/${projectId}/tasks`, { title: "Maquettes des pages", assigneeId: ids.Lina, dueDate: new Date(slots.design.end).toISOString().slice(0, 10) });
  ids.taskDesign = design._id || design.task?._id;
  const integ = await api(c, "POST", `/workspace/${projectId}/tasks`, { title: "Intégration et prise de rendez-vous", assigneeId: ids.Riad, dependsOn: [ids.taskDesign], dueDate: day(DEADLINE) });
  ids.taskDev = integ._id || integ.task?._id;
  await refused(pages.Riad, "POST", `/workspace/${projectId}/tasks/${ids.taskDev}/submit`, { note: "Trop tôt." }, [400, 409]);
  await api(pages.Lina, "POST", `/workspace/${projectId}/tasks/${ids.taskDesign}/submit`, { note: "Maquettes desktop et mobile." });
  await api(c, "POST", `/workspace/${projectId}/tasks/${ids.taskDesign}/review`, { decision: "approve", note: "Validé." });
  await api(pages.Riad, "POST", `/workspace/${projectId}/tasks/${ids.taskDev}/submit`, { note: "Site en ligne, rendez-vous testés." });
  await api(c, "POST", `/workspace/${projectId}/tasks/${ids.taskDev}/review`, { decision: "approve", note: "Parfait." });
  await pages.Riad.goto(`${BASE}/project/${projectId}/workspace`);
  await pages.Riad.getByText("Intégration et prise de rendez-vous").first().waitFor();
});

await step("15. deliveries: the designer's (API); the developer delivers milestone 1 and the client accepts it in the browser", async () => {
  await api(pages.Lina, "POST", `/orders/${ids.designOrder}/deliver`, { message: "Maquettes finales (Figma).", files: [] });
  await api(pages.Amina, "POST", `/orders/${ids.designOrder}/complete`);
  const dev = pages.Riad;
  await dev.goto(`${BASE}/orders/${ids.devOrder1}`);
  await dismissToasts(dev);
  await dev.getByRole("button", { name: "Deliver work" }).click();
  const box = dev.getByPlaceholder("Describe what you are delivering");
  await box.fill("Pages du cabinet et prise de rendez-vous en ligne.");
  await box.locator("..").getByRole("button", { name: "Send", exact: true }).click();
  await dev.getByText("Delivery sent").waitFor();
  const c = pages.Amina;
  await c.goto(`${BASE}/orders/${ids.devOrder1}`);
  await dismissToasts(c);
  await c.getByRole("button", { name: "Accept delivery" }).click();
  await c.getByText("Order completed. Thank you!").waitFor();
});

await step("15b. the client funds milestone 2 in the browser; it is delivered and accepted (API)", async () => {
  const c = pages.Amina;
  await c.goto(`${BASE}/project/${projectId}`);
  await dismissToasts(c);
  await c.getByTestId("milestone").filter({ hasText: "Mise en ligne" }).getByTestId("fund-milestone").click();
  await payWithTestMethod(c, new RegExp(`^Pay .*${M2 / 1000}.000\\sDA$`));
  await c.getByText("Payment successful!").waitFor();
  const funded = (await ordersOf(c, projectId, ids.Riad)).filter((o) => o.price === M2 && o.paymentStatus === "held");
  expect(funded.length === 1, "milestone 2 held");
  await api(pages.Riad, "POST", `/orders/${funded[0]._id}/deliver`, { message: "Mise en ligne.", files: [] });
  await api(c, "POST", `/orders/${funded[0]._id}/complete`);
});

await step(`15c. each seller is credited exactly their price minus the ${FEE_PERCENT} % commission; the others nothing`, async () => {
  const expected = { Lina: DESIGN.price2, Riad: DEV.price };
  for (const [who, price] of Object.entries(expected)) {
    const orders = (await ordersOf(pages.Amina, projectId, ids[who])).filter((o) => o.paymentStatus === "released");
    const paid = orders.reduce((s, o) => s + o.price, 0);
    const earned = orders.reduce((s, o) => s + o.sellerEarning, 0);
    const fees = orders.reduce((s, o) => s + o.platformFee, 0);
    expect(paid === price, `${who} paid ${paid}, expected ${price}`);
    expect(earned + fees === price && fees === orders.reduce((s, o) => s + Math.round((o.price * FEE_PERCENT) / 100), 0), `${who} earning ${earned} + fee ${fees}`);
    const balance = (await api(pages[who], "GET", "/wallet")).balance;
    expect(balance - wallet0[who] === earned, `${who} wallet +${balance - wallet0[who]}, expected +${earned}`);
  }
  expect((await api(pages.Omar, "GET", "/wallet")).balance === wallet0.Omar, "the late designer gets nothing");
});

if (ADMIN.email && ADMIN.password) {
  await step("15d. the admin's financial reconciliation balances", async () => {
    const admin = await newPage();
    await admin.goto(`${BASE}/login`);
    await admin.locator('input[name="email"]').fill(ADMIN.email);
    await admin.locator('input[name="password"]').fill(ADMIN.password);
    await admin.locator('button[type="submit"]').click();
    await admin.waitForURL((u) => !u.pathname.startsWith("/login"));
    await admin.goto(`${BASE}/admin?tab=reconciliation`);
    await admin.getByText("Everything reconciles").waitFor();
  });
} else {
  results.push("  skip 15d. admin reconciliation (set ADMIN_EMAIL and ADMIN_PASSWORD)");
}

await step("cleanup: the fixture freelancers leave seller mode", async () => {
  for (const who of ["Lina", "Riad", "Omar"]) if (pages[who]) await call(pages[who], "PUT", "/users/me/mode", { isSeller: false });
}, { always: true });

await browser.close();
console.log(`Team scenario against ${BASE}\n${results.join("\n")}`);
if (errors.length) {
  console.log(`\nBrowser errors (${errors.length}):\n  ${[...new Set(errors)].slice(0, 20).join("\n  ")}`);
  process.exitCode = 1;
}
