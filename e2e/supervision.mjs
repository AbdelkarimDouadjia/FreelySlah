// End-to-end test of the intermediary (supervisor) marketplace: a freelancer publishes a supervisor
// profile, the client finds and invites them from the directory, they apply with a
// conflict-of-interest declaration, recommend a freelancer, advise on a delivery (without moving
// money), send a status report the client acknowledges, and the client reviews the supervision.
// With an admin account, the supervisor's certificate is first checked by an admin, and the
// project accepts only a supervisor with a verified qualification.
// Needs seeded demo data and ENABLE_MOCK_PAYMENTS=true.
//   BASE_URL=http://localhost:5173 node e2e/supervision.mjs
import { createRequire } from "node:module";
import { answerDialogs } from "./dialogs.mjs";

const { chromium } = createRequire(import.meta.url)("playwright");
const BASE = (process.env.BASE_URL || "http://localhost:5173").replace(/\/$/, "");
const API = (process.env.API_URL || `${BASE}/api`).replace(/\/$/, "");
const CLIENT = { email: "client@demo.freelyslah.com", password: "password123" };
const DEV = { email: "amina@demo.freelyslah.com", password: "password123" };
const SUP = { email: "omar@demo.freelyslah.com", password: "password123" };
// the qualification check needs an admin (as in CI); without one those steps are skipped
const ADMIN = { email: process.env.ADMIN_EMAIL, password: process.env.ADMIN_PASSWORD };
const HAS_ADMIN = Boolean(ADMIN.email && ADMIN.password);
const TITLE = `Delivery app for a bakery ${Date.now().toString(36)}`;

const results = [];
const errors = [];
const step = async (name, fn) => {
  try {
    await fn();
    results.push(`  ok   ${name}`);
  } catch (e) {
    results.push(`  FAIL ${name}: ${e.message.split("\n")[0]}`);
    process.exitCode = 1;
    if (process.env.SHOT_DIR) {
      const pages = browser.contexts().flatMap((c) => c.pages());
      await Promise.all(pages.map((p, i) => p.screenshot({ path: `${process.env.SHOT_DIR}/supervision-${results.length}-${i}.png` }).catch(() => {})));
    }
  }
};

const browser = await chromium.launch();
const newPage = async () => {
  const page = await (await browser.newContext()).newPage();
  page.setDefaultTimeout(15000);
  page.on("pageerror", (e) => errors.push(`pageerror ${page.url()}: ${e.message}`));
  page.on("console", (m) => {
    if (m.type() === "error" && !/Failed to load resource/.test(m.text())) errors.push(`console ${page.url()}: ${m.text()}`);
  });
  return page;
};
const login = async (page, { email, password }) => {
  await page.goto(`${BASE}/login`);
  await page.locator('input[name="email"]').fill(email);
  await page.locator('input[name="password"]').fill(password);
  await page.locator('button[type="submit"]').click();
  await page.waitForURL((u) => !u.pathname.startsWith("/login"));
};
const api = async (page, method, path, data) => {
  const r = await page.request.fetch(`${API}${path}`, { method, data });
  if (!r.ok()) throw new Error(`${method} ${path}: ${r.status()} ${await r.text()}`);
  return r.json();
};
const prompts = (page, answers) => {
  const queue = [...answers];
  page.removeAllListeners("dialog");
  answerDialogs(page, () => queue.length ? queue.shift() : "");
};
const dismissToasts = async (page) => {
  for (const b of await page.locator(".Toastify__close-button").all()) await b.click({ timeout: 2000 }).catch(() => {});
};
const hireAndPay = async (proposalId) => {
  const hire = await api(client, "POST", `/proposals/${proposalId}/accept`, { provider: "mock" });
  await api(client, "POST", `/payments/${hire.paymentId}/mock`, { outcome: "success" });
  return hire.orderId;
};

const client = await newPage();
const dev = await newPage();
const sup = await newPage();
let projectId = "";
let supId = "";
let supOrder = "";
let workOrder = "";

await step("a freelancer publishes a supervisor profile", async () => {
  await login(sup, SUP);
  supId = (await api(sup, "GET", "/auth/me"))._id;
  await sup.goto(`${BASE}/settings/supervisor`);
  await sup.locator('input[name="headline"]').fill("Delivery manager for web and mobile builds");
  const cat = sup.locator("label", { has: sup.locator("> input.hidden"), hasText: /^Programming & Tech$/ });
  if (!(await cat.locator("input").isChecked())) await cat.click();
  await sup.locator('input[name="years"]').fill("7");
  await sup.getByRole("button", { name: /Publish my supervisor profile|^Save$/ }).click();
  await sup.getByText("Listed in the").waitFor();
});

const CERT = `Project Management Professional ${Date.now().toString(36)}`;
if (HAS_ADMIN) {
  await step("an admin checks the supervisor's certificate: it shows as a verified qualification", async () => {
    await sup.goto(`${BASE}/settings/credentials`);
    await sup.getByTestId("credentials").waitFor();
    await sup.locator('input[name="title"]').fill(CERT);
    await sup.locator('input[name="issuer"]').fill("PMI");
    await sup.locator('input[name="number"]').fill("PMP-E2E-7");
    await sup.getByRole("checkbox", { name: /It backs my supervisor profile/ }).check();
    await sup.getByRole("button", { name: "Send for review" }).click();
    await sup.getByText("Backs my supervisor profile").waitFor();

    const admin = await newPage();
    answerDialogs(admin, () => "E2E: certificate number checked with the issuer");
    await login(admin, ADMIN);
    await admin.goto(`${BASE}/admin?tab=credentials`);
    const row = admin.locator("tr", { hasText: CERT });
    await row.getByText("Supervisor qualification").waitFor();
    await row.getByTestId("verify-credential").click();
    await row.waitFor({ state: "detached" });

    const viewer = await newPage();
    await login(viewer, CLIENT);
    await viewer.goto(`${BASE}/supervisors?category=${encodeURIComponent("Programming & Tech")}`);
    await viewer.getByRole("checkbox", { name: "Verified qualification only" }).check();
    const card = viewer.locator(`[data-testid="supervisor-card"][href="/supervisors/${supId}"]`);
    await card.getByTestId("verified-qualification").waitFor();
    await card.click();
    await viewer.getByTestId("qualifications").getByText(CERT).waitFor();
    if (await viewer.getByText("PMP-E2E-7").count()) throw new Error("the certificate number is private");
    await viewer.context().close();
    await admin.context().close();
  });
} else {
  results.push("  skip qualification check (set ADMIN_EMAIL and ADMIN_PASSWORD)");
}

await step("the client finds the supervisor in the directory and invites them", async () => {
  await login(client, CLIENT);
  await login(dev, DEV);
  const project = await api(client, "POST", "/projects", {
    title: TITLE,
    description: "A small app for a bakery: online orders, delivery slots and cash on delivery.",
    category: "Programming & Tech",
    budgetType: "fixed",
    fixedPrice: 100000,
    isTeam: true,
    // only a verified supervisor may be invited and hired (when an admin could verify one)
    supervisor: { enabled: true, feePercent: 10, requireVerified: HAS_ADMIN },
    roles: [
      { title: "Developer", budget: 60000 },
      { title: "Designer", budget: 30000 },
    ],
  });
  projectId = project._id;
  await client.goto(`${BASE}/supervisors?category=${encodeURIComponent("Programming & Tech")}`);
  await client.locator(`[data-testid="supervisor-card"][href="/supervisors/${supId}"]`).click();
  await client.getByText("Delivery manager for web and mobile builds").first().waitFor();
  const select = client.locator('select[name="invite-project"]');
  await select.selectOption(projectId);
  await client.getByRole("button", { name: "Invite", exact: true }).click();
  await client.getByText("Invitation sent").waitFor();
});

await step("the supervisor applies with a conflict-of-interest declaration", async () => {
  await sup.goto(`${BASE}/project/${projectId}`);
  await sup.getByText("Submit a proposal").waitFor();
  await sup.getByRole("button", { name: "Apply as Supervisor" }).click();
  await sup.locator('textarea[name="declaration"]').waitFor();
  await sup.locator('textarea[name="coverLetter"]').fill("I will plan the sprints, review each delivery and report to you every week.");
  await sup.locator('textarea[name="declaration"]').fill("None: I have not worked with this client before.");
  await sup.getByRole("button", { name: "Send proposal" }).click();
  await sup.getByText("Proposal sent", { exact: false }).first().waitFor();
  const { proposals } = await api(client, "GET", `/proposals?projectId=${projectId}`).then((r) => ({ proposals: r.proposals || r }));
  const mine = proposals.find((p) => p.kind === "supervisor");
  if (mine?.conflictDeclaration !== "None: I have not worked with this client before.") throw new Error("declaration not stored");
  supOrder = await hireAndPay(mine._id);
});

await step("the supervisor recommends a freelancer; the client sees it", async () => {
  const p = await api(client, "GET", `/projects/single/${projectId}`);
  const roleId = (p.project || p).roles[0]._id;
  await api(dev, "POST", "/proposals", { projectId, roleId, coverLetter: "I build ordering apps with cash on delivery.", hourlyPrice: 60000 });
  // on a re-run they have worked together before: the supervisor is then asked to declare it
  prompts(sup, ["Strong portfolio and fair price.", "We worked together on an earlier bakery project."]);
  await sup.goto(`${BASE}/manageprojects/${projectId}`);
  await dismissToasts(sup);
  await sup.getByRole("button", { name: "Recommend", exact: true }).click();
  await sup.getByText("Recommendation sent").waitFor();
  await client.goto(`${BASE}/manageprojects/${projectId}`);
  await client.getByText("Recommended by the supervisor").waitFor();
  const all = await api(client, "GET", `/proposals?projectId=${projectId}`);
  const work = (all.proposals || all).find((x) => x.kind !== "supervisor");
  workOrder = await hireAndPay(work._id);
});

await step("the supervisor advises on a delivery but sees no payment details", async () => {
  await api(dev, "POST", `/orders/${workOrder}/deliver`, { message: "First version of the app is ready.", files: [] });
  await sup.goto(`${BASE}/orders/${workOrder}`);
  const card = sup.locator('[data-testid="supervisor-advice"]');
  await card.locator('textarea[name="advice"]').fill("I tested ordering and cash on delivery; both work. Accept.");
  await card.getByRole("button", { name: "Advise accepting the delivery" }).click();
  await card.getByText("I tested ordering").waitFor();
  if (await sup.getByText("Seller earning").count()) throw new Error("the supervisor sees the seller's earning");
  await client.goto(`${BASE}/orders/${workOrder}`);
  await client.locator('[data-testid="supervisor-advice"]').getByText("Advise accepting the delivery").waitFor();
  // advice moves no money: the order is still waiting for the client
  const o = await api(client, "GET", `/orders/${workOrder}`);
  if (o.status !== "delivered") throw new Error(`order is ${o.status}, expected delivered`);
});

await step("the supervisor sends a status report; the client acknowledges it", async () => {
  await sup.goto(`${BASE}/project/${projectId}/workspace?tab=reports`);
  await sup.getByRole("button", { name: "Write a status report" }).click();
  await sup.locator('select[name="health"]').selectOption("at_risk");
  await sup.locator('textarea[name="summary"]').fill("The app works, but the delivery-slot screen is a week late.");
  await sup.locator('textarea[name="blockers"]').fill("Waiting for the bakery's opening hours.");
  await sup.getByRole("button", { name: "Send report" }).click();
  await sup.locator('[data-testid="report"]').first().getByText("At risk").waitFor();
  prompts(client, ["Thanks, I will send the hours today."]);
  await client.goto(`${BASE}/project/${projectId}/workspace?tab=reports`);
  await dismissToasts(client);
  await client.locator('[data-testid="report"]').first().getByRole("button", { name: "Acknowledge" }).click();
  await client.getByText("Read by the client").waitFor();
});

await step("the client reviews the supervision; it shows on the supervisor's page", async () => {
  await api(client, "POST", `/orders/${workOrder}/complete`);
  await api(client, "POST", `/orders/${supOrder}/complete`);
  await client.goto(`${BASE}/orders/${supOrder}`);
  await client.getByText("Rate your experience").waitFor();
  await client.locator("form textarea").last().fill(`Clear weekly reports and honest advice (${TITLE.split(" ").pop()}).`);
  await client.getByRole("button", { name: "Publish review" }).click();
  await client.getByText("Thanks for your review").waitFor();
  await client.goto(`${BASE}/supervisors/${supId}`);
  await client.getByText(`Clear weekly reports and honest advice (${TITLE.split(" ").pop()}).`).waitFor();
});

await browser.close();
console.log(`Supervision e2e against ${BASE}\n${results.join("\n")}`);
if (errors.length) {
  console.log(`\nBrowser errors:\n  ${errors.join("\n  ")}`);
  process.exitCode = 1;
}
