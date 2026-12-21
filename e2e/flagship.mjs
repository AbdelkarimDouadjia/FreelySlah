// Flagship acceptance scenario: the collaborative marketplace from the first idea to the books.
//
//   A clothing shop in Blida wants its online store within 30 days, for at most 150 000 DA. The
//   owner registers, describes the project in French, answers the analysis' questions and posts a
//   three-role team (e-commerce developer, graphic designer, photographer) with a supervisor. She
//   invites a recommended freelancer, hires an independent supervisor (who declares any conflict
//   of interest), compares several proposals in the team builder, accepts its budget reallocation,
//   hires the team with test payments (the developer on two milestones), and the team works in the
//   shared workspace: dependent tasks, a shared brief, a supervisor report, a revision request,
//   deliveries and releases. She accepts the project, reviews the supervisor and a freelancer, each
//   seller is credited exactly their price minus the commission, and the admin books reconcile.
//
// Negative checks along the way: insufficient budget, infeasible team, unauthorised approvals,
// missed deadlines, duplicate operations and a failed payment.
//
// Every run creates its own accounts and project (suffix R), so runs don't share stock, budgets or
// moderation state and don't depend on other suites. At the end the fixture freelancers leave
// seller mode, so they stop appearing in later runs' recommendations.
//
// Driven through the browser: client registration and email verification, the project form with
// the analysis and its questions, recommendations and invitation, the supervisor profile, the
// supervisor directory and invitation, the supervisor's and the developer's applications, the
// supervisor's recommendation, the team builder (infeasible, then complete with reallocation), the
// developer's milestone hire and payment, the workspace (tasks with dependencies, document upload,
// revision request, approval, status report and acknowledgement, final acceptance), the developer's
// milestone delivery and its acceptance, the failed then successful payment of the second milestone,
// the reviews, and the admin payout reconciliation page.
//
// Prepared through the API (disclosed): the five freelancer accounts (registration, email
// verification and profile skills), the other freelancers' proposals, the supervisor's, designer's
// and photographer's hires and test payments, a few task submissions and deliveries, and the
// negative checks, which assert HTTP status codes.
//
//   BASE_URL=http://localhost:5173 ADMIN_EMAIL=... ADMIN_PASSWORD=... node e2e/flagship.mjs
import { createRequire } from "node:module";
import { answerDialogs } from "./dialogs.mjs";

const { chromium } = createRequire(import.meta.url)("playwright");
const BASE = (process.env.BASE_URL || "http://localhost:5173").replace(/\/$/, "");
const API = (process.env.API_URL || `${BASE}/api`).replace(/\/$/, "");
const ADMIN = { email: process.env.ADMIN_EMAIL, password: process.env.ADMIN_PASSWORD };
const FEE_PERCENT = Number(process.env.PLATFORM_FEE_PERCENT || 10);
const R = Date.now().toString(36);
const PASSWORD = `Tz8!${R}-qWvLm#`;
const BUDGET = 150000;
const SUPERVISOR_PERCENT = 10;
const TITLE = `Boutique en ligne pour mon magasin de vêtements ${R}`;
const DESCRIPTION =
  "Je veux lancer la boutique en ligne de mon magasin de vêtements à Blida en 30 jours. Il faut le site e-commerce avec paiement à la livraison, un logo et une identité visuelle, et les photos des produits. Budget maximum 150 000 DA.";

const person = (fname, lname, extra = {}) => ({ fname, lname: `${lname} ${R.toUpperCase()}`, email: `${fname.toLowerCase()}.${R}@e2e.test`, ...extra });
const CLIENT = person("Samira", "Ouali");
const DEV = person("Yacine", "Belkacem", {
  title: "Développeur e-commerce React et Node.js",
  skills: ["E-commerce", "Payment Integration", "React", "Node.js"],
  price: 55000,
});
const DEV2 = person("Walid", "Haddad", { title: "Développeur web", skills: ["E-commerce", "React"], price: 70000 });
const DESIGNER = person("Sara", "Meziane", { title: "Designer graphique, logos et identité visuelle", skills: ["Logo Design", "Branding", "Adobe Illustrator"], price: 40000 });
const PHOTO = person("Karim", "Bouzid", { title: "Photographe produits", skills: ["Photography", "Adobe Lightroom"], price: 30000 });
const SUP = person("Nadia", "Rahmani", { title: "Cheffe de projet web", skills: ["Project Management"] });
const name = (p) => `${p.fname} ${p.lname}`;
const M1 = 25000;
const M2 = DEV.price - M1;

const results = [];
const errors = [];
let browser;
let failed = false;
/** Steps build on each other: after the first failure the rest are skipped (cleanup still runs). */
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
      await Promise.all(pages.map((p, i) => p.screenshot({ path: `${process.env.SHOT_DIR}/flagship-${results.length}-${i}.png` }).catch(() => {})));
    }
  }
};
const expect = (cond, msg) => {
  if (!cond) throw new Error(msg);
};
const day = (offset) => new Date(Date.now() + offset * 86400000).toISOString().slice(0, 10);

browser = await chromium.launch();
const newPage = async () => {
  const page = await (await browser.newContext({ locale: "en-GB" })).newPage();
  page.setDefaultTimeout(15000);
  page.on("pageerror", (e) => errors.push(`pageerror ${page.url()}: ${e.message}`));
  answerDialogs(page, () => "");
  return page;
};
const prompts = (page, answers) => {
  const queue = [...answers];
  page.removeAllListeners("dialog");
  answerDialogs(page, () => queue.length ? queue.shift() : "");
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
/** A request that must be refused; returns the status. */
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
/** The innermost element that contains both a text and a control. */
const cardWith = (page, text, control) => page.locator("div").filter({ has: page.getByText(text, { exact: true }) }).filter({ has: control }).last();
const payWithTestMethod = async (page, buttonName, outcome = "successful") => {
  await page.getByText("Test payment", { exact: true }).click();
  await page.getByRole("button", { name: buttonName }).click();
  await page.waitForURL(/\/payment\/mock/);
  await page.getByRole("button", { name: `Simulate ${outcome} payment` }).click();
};
const hireAndPay = async (page, proposalId, extra = {}) => {
  const hire = await api(page, "POST", `/proposals/${proposalId}/accept`, { provider: "mock", ...extra });
  await api(page, "POST", `/payments/${hire.paymentId}/mock`, { outcome: "success" });
  return hire;
};
const orderOf = async (page, projectId, sellerId) => {
  const res = await api(page, "GET", `/orders?role=buyer&projectId=${projectId}`);
  return (Array.isArray(res) ? res : res.items || res.orders).filter((o) => String(o.sellerId) === String(sellerId));
};
const login = async (page, { email }) => {
  await page.goto(`${BASE}/login`);
  await page.locator('input[name="email"]').fill(email);
  await page.locator('input[name="password"]').fill(PASSWORD);
  await page.locator('button[type="submit"]').click();
  await page.waitForURL((u) => !u.pathname.startsWith("/login"));
};

const client = await newPage();
const pages = {};
const ids = {};
const wallet0 = {};
let projectId = "";
const proposals = {};
const tasks = {};
const ws = (tab = "") => `${BASE}/project/${projectId}/workspace${tab ? `?tab=${tab}` : ""}`;

await step("setup (API): five freelancers register, verify their email and describe their skills", async () => {
  for (const p of [DEV, DEV2, DESIGNER, PHOTO, SUP]) {
    const page = await newPage();
    pages[p.fname] = page;
    const user = await api(page, "POST", "/auth/register", { fname: p.fname, lname: p.lname, email: p.email, password: PASSWORD });
    ids[p.fname] = user._id || (await api(page, "GET", "/auth/me"))._id;
    await api(page, "POST", "/auth/verify-email", { token: await mailToken(p.email) });
    await api(page, "PUT", `/users/${ids[p.fname]}`, {
      isSeller: true,
      freelancerType: "service",
      profileTitle: p.title,
      userOccupation: p.title,
      state: "Blida",
      desc: `${p.title}. Basé à Blida.`,
      userProfile: [{ userSkills: p.skills.map((skill) => ({ skill })) }],
    });
    wallet0[p.fname] = (await api(page, "GET", "/wallet")).balance;
    await page.goto(`${BASE}/`); // the browser context now carries the session cookie
  }
});

await step("1. the shop owner registers and verifies her email in the browser", async () => {
  await client.goto(`${BASE}/signup?as=hire`); // the hiring link skips the "what brings you here" step
  await client.locator("#fname").fill(CLIENT.fname);
  await client.locator("#lname").fill(CLIENT.lname);
  await client.locator("#email").fill(CLIENT.email);
  await client.locator("#password").fill(PASSWORD);
  await client.locator("#terms").check();
  await client.locator("form button[type=submit]").first().click();
  await client.waitForURL(/\/(welcome|$)/);
  await client.goto(`${BASE}/verify-email?token=${await mailToken(CLIENT.email)}`);
  await client.getByText(/verified/i).first().waitFor();
  ids.client = (await api(client, "GET", "/auth/me"))._id;
  expect((await api(client, "GET", "/auth/me")).emailVerified, "the email is verified");
});

await step("2–7. she describes the store in French; the analysis asks questions, extracts skills, splits three roles and a supervisor; she posts", async () => {
  await client.goto(`${BASE}/createproject`);
  await client.getByLabel("Project title").fill(TITLE);
  await client.getByLabel("Description").fill(DESCRIPTION);
  await client.getByLabel("Fixed price (DZD)").fill(String(BUDGET));
  await client.getByRole("button", { name: /Analyse my project/ }).click();
  // 4. clarification questions and answers
  await client.locator('input[name="answer-languages"]').fill("Français et arabe");
  await client.locator('input[name="answer-maintenance"]').fill("Non, nous avons déjà un hébergeur");
  await client.getByRole("button", { name: "Add my answers to the description" }).click();
  expect((await client.getByLabel("Description").inputValue()).includes("Français et arabe"), "answers added to the description");
  await client.getByRole("button", { name: "Update the analysis" }).click();
  // answered questions disappear once the updated analysis is back
  await client.locator('input[name="answer-languages"]').waitFor({ state: "detached" });
  // 5. skills extracted
  for (const s of ["E-commerce", "Logo Design", "Photography"]) await client.getByText(s, { exact: true }).first().waitFor();
  // 6. roles, with the supervisor fee kept aside
  await client.getByRole("button", { name: "Build this team" }).click();
  const roleTitles = await client.locator('input[placeholder="Role title"]').evaluateAll((els) => els.map((e) => e.value)).catch(() => []);
  const budgets = client.locator('input[placeholder="Budget DZD"]');
  expect((await budgets.count()) === 3, `three roles, got ${await budgets.count()} (${roleTitles.join(", ")})`);
  const sum = (await budgets.evaluateAll((els) => els.map((e) => Number(e.value)))).reduce((a, b) => a + b, 0);
  const forRoles = BUDGET - (BUDGET * SUPERVISOR_PERCENT) / 100;
  // shares are rounded down to 100 DA, so a few hundred dinars may stay unassigned
  expect(sum <= forRoles && sum > forRoles - 500, `roles share ${sum} of ${forRoles}`);
  // 7. publication
  await client.getByRole("button", { name: "Post project" }).click();
  await client.waitForURL(/\/manageprojects\/[a-f0-9]{24}$/);
  projectId = client.url().split("/").pop();
  const p = await api(client, "GET", `/projects/single/${projectId}`);
  const project = p.project || p;
  expect(project.isTeam && project.supervisor?.enabled && project.roles.length === 3, "team project with a supervisor seat");
  for (const r of project.roles) {
    if (/veloppeur/i.test(r.title)) ids.roleDev = r._id;
    else if (/esign/i.test(r.title)) ids.roleDesign = r._id;
    else if (/hoto/i.test(r.title)) ids.rolePhoto = r._id;
  }
  expect(ids.roleDev && ids.roleDesign && ids.rolePhoto, `role titles: ${project.roles.map((r) => r.title).join(", ")}`);
});

await step("negative: a team whose roles and supervisor fee exceed the budget is refused", async () => {
  await refused(client, "POST", "/projects", {
    title: `Budget trop court ${R}`,
    description: "Une boutique en ligne complète avec logo, photos et paiement à la livraison.",
    category: "Programming & Tech",
    budgetType: "fixed",
    fixedPrice: 60000,
    isTeam: true,
    supervisor: { enabled: true, feePercent: 10 },
    roles: [
      { title: "Développeur", budget: 40000 },
      { title: "Designer", budget: 20000 },
    ],
  }, [400]);
});

await step("8–9. the developer is among the recommended freelancers; she invites him and he applies", async () => {
  await client.getByRole("button", { name: "Recommended freelancers", exact: true }).click();
  const invite = cardWith(client, name(DEV), client.getByRole("button", { name: "Invite to apply" }));
  await invite.getByRole("button", { name: "Invite to apply" }).click();
  await cardWith(client, name(DEV), client.getByText("Invited ✓")).waitFor();

  const dev = pages.Yacine;
  await dev.goto(`${BASE}/project/${projectId}`);
  await dev.getByRole("button", { name: /^Apply as Développeur/ }).click();
  await dev.getByLabel("Cover letter").fill("Je développe des boutiques en ligne avec paiement à la livraison, livraison en trois semaines.");
  await dev.getByLabel("Your price (DA)").fill(String(DEV.price));
  const [sent] = await Promise.all([
    dev.waitForResponse((r) => r.url().endsWith("/api/proposals") && r.request().method() === "POST"),
    dev.getByRole("button", { name: "Send proposal" }).click(),
  ]);
  expect(sent.ok(), `proposal refused: ${sent.status()}`);
  proposals.dev = (await sent.json())._id;
});

await step("10–11. she picks a supervisor from the directory; the supervisor applies with a conflict-of-interest declaration", async () => {
  const sup = pages.Nadia;
  await sup.goto(`${BASE}/settings/supervisor`);
  await sup.locator('input[name="headline"]').fill(`Cheffe de projet e-commerce ${R}`);
  const cat = sup.locator("label", { has: sup.locator("> input.hidden"), hasText: /^Programming & Tech$/ });
  if (!(await cat.locator("input").isChecked())) await cat.click();
  await sup.locator('input[name="years"]').fill("9");
  await sup.getByRole("button", { name: /Publish my supervisor profile|^Save$/ }).click();
  await sup.getByText("Listed in the").waitFor();

  await client.goto(`${BASE}/supervisors?category=${encodeURIComponent("Programming & Tech")}`);
  await client.locator(`[data-testid="supervisor-card"][href="/supervisors/${ids.Nadia}"]`).click();
  await client.getByText(`Cheffe de projet e-commerce ${R}`).first().waitFor();
  await client.locator('select[name="invite-project"]').selectOption(projectId);
  await client.getByRole("button", { name: "Invite", exact: true }).click();
  await client.getByText("Invitation sent").waitFor();

  await sup.goto(`${BASE}/project/${projectId}`);
  await sup.getByRole("button", { name: "Apply as Supervisor" }).click();
  await sup.locator('textarea[name="declaration"]').waitFor();
  await sup.locator('textarea[name="coverLetter"]').fill("Je planifie, je relis chaque livraison et je vous envoie un rapport chaque semaine.");
  await sup.locator('textarea[name="declaration"]').fill("Aucun : je ne connais ni la cliente ni les freelances de ce projet.");
  await sup.getByRole("button", { name: "Send proposal" }).click();
  await sup.getByText("Proposal sent", { exact: false }).first().waitFor();
  const all = await api(client, "GET", `/proposals?projectId=${projectId}`);
  const mine = (all.proposals || all).find((x) => x.kind === "supervisor");
  expect(mine?.conflictDeclaration?.startsWith("Aucun"), "declaration stored and visible to the client");
  proposals.sup = mine._id;
});

await step("negative: the supervisor can't hire herself, a freelancer can't hire anyone", async () => {
  await refused(pages.Nadia, "POST", `/proposals/${proposals.sup}/accept`, { provider: "mock" }, [403, 404]);
  await refused(pages.Yacine, "POST", `/proposals/${proposals.dev}/accept`, { provider: "mock" }, [403, 404]);
});

await step("setup (API): the client hires the supervisor with a test payment", async () => {
  const hire = await hireAndPay(client, proposals.sup);
  ids.supOrder = hire.orderId;
  const o = await api(client, "GET", `/orders/${ids.supOrder}`);
  expect(o.price === (BUDGET * SUPERVISOR_PERCENT) / 100 && o.paymentStatus === "held", `supervisor order ${o.price} ${o.paymentStatus}`);
});

await step("12. more candidates apply (API): a second developer, the designer", async () => {
  proposals.dev2 = (await api(pages.Walid, "POST", "/proposals", { projectId, roleId: ids.roleDev, coverLetter: "Développeur web, boutiques Shopify et sur mesure.", hourlyPrice: DEV2.price }))._id;
  proposals.design = (await api(pages.Sara, "POST", "/proposals", { projectId, roleId: ids.roleDesign, coverLetter: "Logo, charte et déclinaisons pour réseaux sociaux.", hourlyPrice: DESIGNER.price }))._id;
});

await step("20a. the supervisor recommends the first developer; the client sees it", async () => {
  const sup = pages.Nadia;
  prompts(sup, ["Meilleur rapport qualité-prix, déjà livré des boutiques avec paiement à la livraison.", "Non"]);
  await sup.goto(`${BASE}/manageprojects/${projectId}`);
  await dismissToasts(sup);
  await cardWith(sup, name(DEV), sup.getByRole("button", { name: "Recommend", exact: true })).getByRole("button", { name: "Recommend", exact: true }).click();
  await sup.getByText("Recommendation sent").waitFor();
  await client.goto(`${BASE}/manageprojects/${projectId}`);
  await client.getByText("Recommended by the supervisor").first().waitFor();
});

await step("negative: infeasible team — no photographer yet; the team builder says what is missing", async () => {
  await client.getByRole("button", { name: "Team builder", exact: true }).click();
  const box = client.getByTestId("team-infeasible");
  await box.getByText("No complete team fits yet").waitFor();
  await box.getByText(/No proposal yet for:.*hoto/).waitFor();
});

await step("negative: insufficient budget — the developer's 55 000 DA doesn't fit his role's budget before reallocation", async () => {
  await refused(client, "POST", `/proposals/${proposals.dev}/accept`, { provider: "mock" }, [400, 409]);
});

await step("13–14. the photographer applies (API); the team builder offers a complete team and she approves its budget reallocation", async () => {
  proposals.photo = (await api(pages.Karim, "POST", "/proposals", { projectId, roleId: ids.rolePhoto, coverLetter: "Photos produits sur fond blanc et portés, retouchées.", hourlyPrice: PHOTO.price }))._id;
  await client.reload();
  await client.getByRole("button", { name: "Team builder", exact: true }).click();
  const best = client.getByTestId("team-option-best");
  for (const p of [DEV, DESIGNER, PHOTO]) await best.getByText(name(p), { exact: true }).waitFor();
  expect(!(await best.getByText(name(DEV2), { exact: true }).count()), "the 70 000 DA developer is not in the best team");
  await best.getByText(/Moves budget between roles/).waitFor();
  await dismissToasts(client);
  await best.getByRole("button", { name: "Use this team" }).click();
  await client.getByText(/Role budgets updated/).waitFor();
  const p = await api(client, "GET", `/projects/single/${projectId}`);
  const roles = (p.project || p).roles;
  const total = roles.reduce((s, r) => s + r.budget, 0);
  expect(roles.find((r) => r._id === ids.roleDev).budget >= DEV.price, "the developer's role now covers his price");
  expect(total + (BUDGET * SUPERVISOR_PERCENT) / 100 <= BUDGET, `the roles (${total}) plus the supervisor stay within ${BUDGET}`);
});

await step("negative: missed deadline — a milestone can't be due in the past", async () => {
  await refused(client, "POST", `/proposals/${proposals.dev}/accept`, {
    provider: "mock",
    milestones: [
      { title: "Maquette", amount: M1, dueDate: day(-5) },
      { title: "Mise en ligne", amount: M2, dueDate: day(20) },
    ],
  }, [400]);
});

await step("15. she hires the developer on two dated milestones and funds the first with a test payment", async () => {
  await client.reload();
  await dismissToasts(client);
  await cardWith(client, name(DEV), client.getByRole("button", { name: "Hire", exact: true })).getByRole("button", { name: "Hire", exact: true }).click();
  await client.getByTestId("hire-milestones").click();
  const titles = client.getByTestId("milestone-title");
  const amounts = client.getByTestId("milestone-amount");
  const dates = client.locator('input[type="date"]');
  await titles.nth(0).fill("Maquette, catalogue et panier");
  await amounts.nth(0).fill(String(M1));
  await dates.nth(0).fill(day(14));
  await titles.nth(1).fill("Paiement à la livraison et mise en ligne");
  await amounts.nth(1).fill(String(M2));
  await dates.nth(1).fill(day(28));
  await payWithTestMethod(client, /Pay .*25.000\sDA and hire/);
  await client.getByText("Payment successful!").waitFor();
  const [o] = await orderOf(client, projectId, ids.Yacine);
  expect(o && o.price === M1 && o.paymentStatus === "held", "first milestone held in escrow");
  ids.devOrder1 = o._id;
});

await step("15b. the designer and the photographer are hired (API, test payments); the 70 000 DA developer can't take the filled seat", async () => {
  ids.designOrder = (await hireAndPay(client, proposals.design)).orderId;
  ids.photoOrder = (await hireAndPay(client, proposals.photo)).orderId;
  await refused(client, "POST", `/proposals/${proposals.dev2}/accept`, { provider: "mock" }, [400, 409]);
});

await step("16–17. every member sees their assignment and the shared workspace", async () => {
  for (const [who, role] of [["Yacine", /Développeur/], ["Sara", /Designer/], ["Karim", /Photographe/], ["Nadia", /Supervisor/i]]) {
    const page = pages[who];
    await page.goto(ws());
    await page.getByText(TITLE).first().waitFor();
    const w = await api(page, "GET", `/workspace/${projectId}`);
    expect(w.members.length === 5, `${who} sees ${w.members.length} members`);
    const me = w.members.find((m) => m._id === ids[who]);
    expect(me && (role.test(me.roleTitle || "") || role.test(me.workspaceRole || "")), `${who}'s assignment: ${JSON.stringify(me && { r: me.roleTitle, w: me.workspaceRole })}`);
  }
  await refused(pages.Walid, "GET", `/workspace/${projectId}`, undefined, [403, 404]);
});

await step("18. the supervisor plans dependent tasks: the store waits for the logo and the photos", async () => {
  const sup = pages.Nadia;
  const plan = [
    ["Logo et charte graphique", name(DESIGNER), []],
    ["Boutique en ligne avec paiement à la livraison", name(DEV), ["Logo et charte graphique"]],
  ];
  for (const [title, who, after] of plan) {
    await sup.goto(ws());
    await sup.getByTestId("new-task").click();
    await sup.locator('input[name="title"]').fill(title);
    const assignee = sup.locator('select[name="assignee"]');
    await assignee.selectOption(await assignee.locator("option", { hasText: who }).getAttribute("value"));
    for (const a of after) await sup.getByLabel(a).check();
    await dismissToasts(sup);
    await sup.getByRole("button", { name: "Create task" }).click();
    await sup.getByText("Task created").last().waitFor();
  }
  const w = await api(sup, "GET", `/workspace/${projectId}`);
  for (const t of w.tasks) tasks[t.title] = t._id;
  // missed deadline: the photos task is created already late (API) and shows as overdue
  const photos = await api(sup, "POST", `/workspace/${projectId}/tasks`, {
    title: "Photos des 40 produits",
    assigneeId: ids.Karim,
    dueDate: day(-1),
  });
  tasks.photos = photos._id || photos.task?._id;
  await api(sup, "PATCH", `/workspace/${projectId}/tasks/${tasks["Boutique en ligne avec paiement à la livraison"]}`, {
    dependsOn: [tasks["Logo et charte graphique"], tasks.photos],
  });
  await sup.goto(ws());
  await sup.getByText(/1 overdue/).waitFor();
  await pages.Yacine.goto(ws());
  await pages.Yacine.getByTestId("column-todo").getByText("Boutique en ligne avec paiement à la livraison").click();
  await pages.Yacine.getByText(/Waiting for: .*Logo et charte graphique/).waitFor();
  await pages.Yacine.getByRole("dialog").getByRole("button", { name: "Close", exact: true }).click();
});

await step("19. the client shares the brief as a private document; team members can open it, outsiders can't", async () => {
  await client.goto(ws("documents"));
  await client.getByPlaceholder("Document title").fill("Cahier des charges de la boutique");
  await client.locator('input[type="file"]').first().setInputFiles({
    name: "cahier-des-charges.pdf",
    mimeType: "application/pdf",
    buffer: Buffer.from(`%PDF-1.4\n% Boutique ${R}\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF\n`),
  });
  await dismissToasts(client);
  await client.getByRole("button", { name: "Add", exact: true }).click();
  await client.getByText("Document added").waitFor();
  const w = await api(client, "GET", `/workspace/${projectId}`);
  const url = w.documents[0].versions.at(-1).file.url;
  const path = new URL(url).pathname;
  const read = async (page) => (await page.request.fetch(`${BASE}${path}`)).status();
  expect((await read(pages.Sara)) === 200, "a team member opens the brief");
  expect([403, 404].includes(await read(pages.Walid)), "a freelancer outside the team can't");
});

await step("20b. the supervisor sends a status report flagging the late photos; the client acknowledges it", async () => {
  const sup = pages.Nadia;
  await sup.goto(ws("reports"));
  await sup.getByRole("button", { name: "Write a status report" }).click();
  await sup.locator('select[name="health"]').selectOption("at_risk");
  await sup.locator('textarea[name="summary"]').fill("Le logo avance bien ; les photos ont un jour de retard.");
  await sup.locator('textarea[name="blockers"]').fill("Les vêtements de la nouvelle collection arrivent jeudi.");
  await sup.getByRole("button", { name: "Send report" }).click();
  await sup.locator('[data-testid="report"]').first().getByText("At risk").waitFor();
  prompts(client, ["Merci, je dépose les vêtements jeudi matin."]);
  await client.goto(ws("reports"));
  await dismissToasts(client);
  await client.locator('[data-testid="report"]').first().getByRole("button", { name: "Acknowledge" }).click();
  await client.getByText("Read by the client").waitFor();
});

await step("21–22. the designer submits the logo; the client asks for a revision, then approves the second version", async () => {
  const sara = pages.Sara;
  const logo = "Logo et charte graphique";
  await sara.goto(ws());
  await sara.getByTestId("column-todo").getByText(logo).click();
  await sara.locator('textarea[name="submission"]').fill("Trois propositions de logo et la palette de couleurs.");
  await dismissToasts(sara);
  await sara.getByRole("button", { name: "Submit for review" }).click();
  await sara.getByTestId("column-review").getByText(logo).waitFor();

  await refused(pages.Karim, "POST", `/workspace/${projectId}/tasks/${tasks[logo]}/review`, { decision: "approve", note: "ok" }, [403]);

  await client.goto(ws());
  await client.getByTestId("column-review").getByText(logo).click();
  await client.locator('textarea[name="review"]').fill("La deuxième proposition, mais en vert plus foncé, s'il vous plaît.");
  await dismissToasts(client);
  await client.getByRole("button", { name: "Ask for changes" }).click();
  await client.getByRole("dialog").getByRole("button", { name: "Close", exact: true }).click();
  await client.getByTestId("column-in_progress").getByText(logo).waitFor();

  await sara.reload();
  await sara.getByTestId("column-in_progress").getByText(logo).click();
  await sara.getByText("↺ Changes requested").waitFor();
  await sara.locator('textarea[name="submission"]').fill("Version finale en vert foncé, avec les fichiers sources.");
  await dismissToasts(sara);
  await sara.getByRole("button", { name: "Submit for review" }).click();

  await client.reload();
  await client.getByTestId("column-review").getByText(logo).click();
  await dismissToasts(client);
  await client.getByRole("button", { name: "Approve" }).click();
  await client.getByRole("dialog").getByRole("button", { name: "Close", exact: true }).click();
  await client.getByTestId("column-done").getByText(logo).waitFor();
});

await step("21b. the photos are submitted and approved (API); the store task can start", async () => {
  await api(pages.Karim, "POST", `/workspace/${projectId}/tasks/${tasks.photos}/submit`, { note: "40 produits, fond blanc et portés." });
  await api(client, "POST", `/workspace/${projectId}/tasks/${tasks.photos}/review`, { decision: "approve", note: "Parfait." });
  const store = "Boutique en ligne avec paiement à la livraison";
  const dev = pages.Yacine;
  await dev.goto(ws());
  await dev.getByTestId("column-todo").getByText(store).click();
  await dismissToasts(dev);
  await dev.getByRole("button", { name: "Start" }).click();
  await dev.getByRole("dialog").getByRole("button", { name: "Close", exact: true }).click();
  await dev.getByTestId("column-in_progress").getByText(store).waitFor();
});

await step("negative: acceptance is blocked while work is open, and only the client can accept", async () => {
  const body = await refused(client, "POST", `/workspace/${projectId}/accept`, {}, [400]);
  const codes = (body.details?.blockers || []).map((b) => b.code);
  expect(codes.includes("TASKS_OPEN") && codes.includes("WORK_UNDELIVERED"), `blockers: ${codes.join(", ")}`);
  await client.goto(ws());
  await client.getByTestId("lifecycle-blockers").waitFor();
  expect(!(await client.getByRole("button", { name: "Accept the project" }).count()), "no accept button while blocked");
  await refused(pages.Nadia, "POST", `/workspace/${projectId}/accept`, {}, [400, 403]);
  await refused(pages.Sara, "POST", `/workspace/${projectId}/accept`, {}, [400, 403]);
});

await step("23–24. the developer delivers milestone 1; the supervisor can't release it; the client accepts and the money is released", async () => {
  const dev = pages.Yacine;
  await dev.goto(`${BASE}/orders/${ids.devOrder1}`);
  await dismissToasts(dev);
  await dev.getByRole("button", { name: "Deliver work" }).click();
  const box = dev.getByPlaceholder("Describe what you are delivering");
  await box.fill("Maquette validée, catalogue de 40 produits et panier fonctionnels.");
  await box.locator("..").getByRole("button", { name: "Send", exact: true }).click();
  await dev.getByText("Delivery sent").waitFor();

  await refused(pages.Nadia, "POST", `/orders/${ids.devOrder1}/complete`, undefined, [403, 404]);

  await client.goto(`${BASE}/orders/${ids.devOrder1}`);
  await dismissToasts(client);
  await client.getByRole("button", { name: "Accept delivery" }).click();
  await client.getByText("Order completed. Thank you!").waitFor();
  const o = await api(client, "GET", `/orders/${ids.devOrder1}`);
  expect(o.paymentStatus === "released" && o.sellerEarning === M1 - Math.round((M1 * FEE_PERCENT) / 100), `released ${o.paymentStatus} ${o.sellerEarning}`);
});

await step("negative: duplicate operations — completing twice or replaying a payment credits once", async () => {
  const before = (await api(pages.Yacine, "GET", "/wallet")).balance;
  const again = await call(client, "POST", `/orders/${ids.devOrder1}/complete`);
  expect(again.status >= 400 || again.body?.status === "completed", `second completion: ${again.status}`);
  const after = (await api(pages.Yacine, "GET", "/wallet")).balance;
  expect(after === before, `credited twice: ${before} → ${after}`);
  const o = await api(client, "GET", `/orders/${ids.designOrder}`);
  const replay = await call(client, "POST", `/payments/${o.paymentId}/mock`, { outcome: "success" });
  expect(replay.status >= 400 || replay.body?.status === "paid", `replayed payment: ${replay.status} ${replay.body?.status}`);
  const orders = await orderOf(client, projectId, ids.Sara);
  expect(orders.length === 1, `one order for the designer, got ${orders.length}`);
});

await step("negative + 15c. a failed payment leaves milestone 2 unfunded; the retry funds it", async () => {
  const m2 = () => client.getByTestId("milestone").filter({ hasText: "Paiement à la livraison et mise en ligne" });
  await client.goto(`${BASE}/project/${projectId}`);
  await dismissToasts(client);
  await m2().getByTestId("fund-milestone").click();
  await payWithTestMethod(client, new RegExp(`^Pay .*${M2 / 1000}.000\\sDA$`), "failed");
  await client.getByText("Payment failed", { exact: true }).waitFor();
  await client.goto(`${BASE}/project/${projectId}`);
  await m2().getByText("Not funded").waitFor();
  await dismissToasts(client);
  await m2().getByTestId("fund-milestone").click();
  await payWithTestMethod(client, new RegExp(`^Pay .*${M2 / 1000}.000\\sDA$`));
  await client.getByText("Payment successful!").waitFor();
  const orders = await orderOf(client, projectId, ids.Yacine);
  const funded = orders.filter((o) => o.paymentStatus !== "unpaid" && o.status !== "cancelled");
  expect(funded.length === 2 && funded.some((o) => o.price === M2 && o.paymentStatus === "held"), `funded: ${JSON.stringify(funded.map((o) => [o.price, o.paymentStatus]))}`);
  ids.devOrder2 = funded.find((o) => o.price === M2)._id;
});

await step("21c–24b. the store is submitted and approved; every remaining delivery is accepted (API)", async () => {
  const store = tasks["Boutique en ligne avec paiement à la livraison"];
  await api(pages.Yacine, "POST", `/workspace/${projectId}/tasks/${store}/submit`, { note: "Boutique en ligne, paiement à la livraison testé." });
  await api(client, "POST", `/workspace/${projectId}/tasks/${store}/review`, { decision: "approve", note: "Bravo." });
  for (const [who, order] of [["Yacine", ids.devOrder2], ["Sara", ids.designOrder], ["Karim", ids.photoOrder]]) {
    await api(pages[who], "POST", `/orders/${order}/deliver`, { message: "Livraison finale.", files: [] });
    await api(client, "POST", `/orders/${order}/complete`);
  }
});

await step("25. the client accepts the project in the workspace; the supervisor's order is listed as still open", async () => {
  prompts(client, ["Boutique en ligne livrée à temps, merci à toute l'équipe."]);
  await client.goto(ws());
  await client.getByTestId("lifecycle-work").getByText("Ready for your acceptance").waitFor();
  await dismissToasts(client);
  await client.getByRole("button", { name: "Accept the project" }).click();
  await client.getByText(/The client accepted this project on/).waitFor();
  await client.getByTestId("lifecycle-pending").getByText(/supervisor's order is still open/).waitFor();
  await refused(client, "POST", `/workspace/${projectId}/accept`, {}, [400, 409]);
  await refused(pages.Nadia, "POST", `/workspace/${projectId}/tasks`, { title: "Une tâche de plus" }, [403, 409]);
});

await step("26. the supervisor's order is released; the client reviews the supervisor and the designer", async () => {
  await api(pages.Nadia, "POST", `/orders/${ids.supOrder}/deliver`, { message: "Rapport final et transfert des accès.", files: [] }).catch(() => {});
  await api(client, "POST", `/orders/${ids.supOrder}/complete`);
  for (const [order, text] of [
    [ids.supOrder, `Suivi clair chaque semaine, conseils honnêtes (${R}).`],
    [ids.designOrder, `Logo superbe, révisions rapides (${R}).`],
  ]) {
    await client.goto(`${BASE}/orders/${order}`);
    await client.getByText("Rate your experience").waitFor();
    await client.locator("form textarea").last().fill(text);
    await client.getByRole("button", { name: "Publish review" }).click();
    await client.getByText("Thanks for your review").waitFor();
  }
  await client.goto(`${BASE}/supervisors/${ids.Nadia}`);
  await client.getByText(`Suivi clair chaque semaine, conseils honnêtes (${R}).`).waitFor();
  const p = await api(client, "GET", `/projects/single/${projectId}`);
  expect((p.project || p).status === "completed", `project ${(p.project || p).status}`);
});

await step(`27. each seller is credited exactly their price minus the ${FEE_PERCENT} % commission`, async () => {
  const expected = {
    Yacine: DEV.price,
    Sara: DESIGNER.price,
    Karim: PHOTO.price,
    Nadia: (BUDGET * SUPERVISOR_PERCENT) / 100,
  };
  for (const [who, price] of Object.entries(expected)) {
    const orders = (await orderOf(client, projectId, ids[who])).filter((o) => o.paymentStatus === "released");
    const paid = orders.reduce((s, o) => s + o.price, 0);
    const earned = orders.reduce((s, o) => s + o.sellerEarning, 0);
    const fees = orders.reduce((s, o) => s + o.platformFee, 0);
    expect(paid === price, `${who} paid ${paid}, expected ${price}`);
    expect(earned + fees === price, `${who} earning ${earned} + fee ${fees} ≠ ${price}`);
    expect(fees === orders.reduce((s, o) => s + Math.round((o.price * FEE_PERCENT) / 100), 0), `${who} fee ${fees}`);
    const balance = (await api(pages[who], "GET", "/wallet")).balance;
    expect(balance - wallet0[who] === earned, `${who} wallet +${balance - wallet0[who]}, expected +${earned}`);
  }
  expect((await api(pages.Walid, "GET", "/wallet")).balance === wallet0.Walid, "the developer who wasn't hired gets nothing");
});

if (ADMIN.email && ADMIN.password) {
  await step("28. the admin's financial reconciliation balances", async () => {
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
  results.push("  skip 28. admin reconciliation (set ADMIN_EMAIL and ADMIN_PASSWORD)");
}

await step("cleanup: the fixture freelancers leave seller mode and the supervisor directory", async () => {
  for (const who of ["Yacine", "Walid", "Sara", "Karim", "Nadia"]) await api(pages[who], "PUT", "/users/me/mode", { isSeller: false });
  await call(pages.Nadia, "PUT", "/supervisors/me", { enabled: false });
}, { always: true });

await browser.close();
console.log(`Flagship scenario against ${BASE}\n${results.join("\n")}`);
if (errors.length) {
  console.log(`\nBrowser errors (${errors.length}):\n  ${[...new Set(errors)].slice(0, 20).join("\n  ")}`);
  process.exitCode = 1;
}
