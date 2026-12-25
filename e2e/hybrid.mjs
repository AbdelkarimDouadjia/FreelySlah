// End-to-end test of a team made of people and an AI agent. A client's project has three roles that
// follow each other; one asks only for data analysis. The Team builder shows a plan with the agent on
// it next to the people-only ones; the client can keep a person there, then uses the plan. She runs
// the agent on a real Excel file, accepts the result, and the role is done. The freelancer she hired
// reads the result but not what she gave the agent; someone outside the project can't open it.
//
// Through the API (disclosed): the project, the proposals and the hire payment. Everything about the
// agent is done in the browser. Needs seeded demo data.
//   BASE_URL=http://localhost:5173 node e2e/hybrid.mjs
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

const { chromium } = createRequire(import.meta.url)("playwright");
const BASE = (process.env.BASE_URL || "http://localhost:5173").replace(/\/$/, "");
const PASSWORD = "password123";
const R = Date.now().toString(36);
const SALES = fileURLToPath(new URL("./fixtures/sales.xlsx", import.meta.url));

const results = [];
const errors = [];
const expect = (cond, msg) => {
  if (!cond) throw new Error(msg);
};
const browser = await chromium.launch();
const open = async (key) => {
  const context = await browser.newContext({ locale: "en-GB" });
  const page = await context.newPage();
  page.setDefaultTimeout(20000);
  page.on("pageerror", (e) => errors.push(`pageerror ${page.url()}: ${e.message}`));
  await page.goto(`${BASE}/login`);
  await page.locator('input[name="email"]').fill(`${key}@demo.freelyslah.com`);
  await page.locator('input[name="password"]').fill(PASSWORD);
  await page.locator('button[type="submit"]').click();
  await page.waitForURL((u) => !u.pathname.startsWith("/login"));
  return page;
};
const step = async (name, fn) => {
  try {
    await fn();
    results.push(`  ok   ${name}`);
  } catch (e) {
    results.push(`  FAIL ${name}: ${e.message.split("\n")[0]}`);
    process.exitCode = 1;
    if (process.env.SHOT_DIR) await client?.screenshot({ path: `${process.env.SHOT_DIR}/hybrid-${results.length}.png`, fullPage: true }).catch(() => {});
  }
};
/** A call to the API from the signed-in page, as the site makes it. */
const call = (page, method, path, body) =>
  page.evaluate(
    async ([m, p, b]) => {
      const r = await fetch(`/api${p}`, { method: m, credentials: "include", headers: { "Content-Type": "application/json" }, ...(b && { body: JSON.stringify(b) }) });
      return { status: r.status, body: await r.json().catch(() => null) };
    },
    [method, path, body]
  );
const made = (r) => {
  expect(r.status < 300, `${r.status} ${JSON.stringify(r.body)}`);
  return r.body;
};

let client, freelancer, outsider, project, collect, runUrl;
const dialog = () => client.locator("dialog.fs-dialog[open]");
const plan = (name) => client.locator(".plan-picker button", { has: client.getByText(name, { exact: true }) });

await step("a project with three roles that follow each other, and people who apply for each", async () => {
  client = await open("client");
  freelancer = await open("leila");
  outsider = await open("omar");
  project = made(await call(client, "POST", "/projects", {
    title: `Sales report for three shops ${R}`,
    description: "Put the sales lists together, report the totals by shop, and show them on a page.",
    category: "Programming & Tech", budgetType: "fixed", fixedPrice: 100000, isTeam: true,
    roles: [
      { title: "Sales lists", skills: ["Excel"], budget: 25000 },
      { title: "Sales report", skills: ["Data analysis", "Reporting"], budget: 20000, dependsOn: ["0"] },
      { title: "Web page", skills: ["React"], budget: 55000, dependsOn: ["1"] },
    ],
  }));
  const propose = async (page, role, price, durationDays) =>
    made(await call(page, "POST", "/proposals", { projectId: project._id, roleId: project.roles[role]._id, coverLetter: "I have done this kind of work for several shops.", hourlyPrice: price, plan: { durationDays, weeklyHours: 20 } }));
  collect = await propose(freelancer, 0, 24000, 4);
  await propose(outsider, 1, 19000, 5);
  const developer = await open("amina");
  await propose(developer, 2, 50000, 8);
  await developer.context().close();
});

await step("the plan with the agent is shown next to the people-only plan, cheaper and without a score for the agent", async () => {
  await client.goto(`${BASE}/manageprojects/${project._id}?tab=teams`);
  await plan("Best team").waitFor();
  await plan("People and agents").click();
  const seat = client.getByTestId("agent-seat");
  await seat.getByText("Data analyst").waitFor();
  await client.locator(".plan-total", { hasText: "74,000" }).waitFor(); // the figure counts to its value
  const detail = await client.getByTestId("team-option-hybrid").innerText();
  // every step of the plan is in view: none is hidden behind a sideways scroll
  const cut = await client.locator(".plan-flow").evaluate((el) => el.scrollWidth - el.clientWidth);
  if (cut > 1) throw new Error(`the last steps of the plan are cut off by ${cut}px`);
  expect(detail.includes("quality of the people"), "the score must say it counts the people only");
  expect(!/Suitability/.test(await seat.innerText()), "the agent must not have a suitability score");
  await seat.getByText("How well does it work?").click();
  await seat.getByText(/All 72 figures were right on 8 tables/).waitFor();
});

await step("the client can keep a person on that role, and change their mind", async () => {
  await client.getByRole("button", { name: "Keep a person" }).click();
  await client.getByText("You keep “Sales report” for a person.").waitFor();
  await plan("People and agents").waitFor({ state: "detached" });
  await client.getByRole("button", { name: "Plan it with the Data analyst agent" }).click();
  await plan("People and agents").click();
});

await step("using the plan asks first, says who applied, and gives the role to the agent", async () => {
  await client.getByTestId("team-option-hybrid").getByRole("button", { name: "Use this team" }).click();
  await dialog().getByText("Sales report (Data analyst)").waitFor();
  expect((await dialog().innerText()).includes("1 person applied"), await dialog().innerText());
  await dialog().getByRole("button", { name: "Give the roles" }).click();
  await client.getByTestId("agent-roles").getByText("waiting for you to run it").waitFor();
});

await step("the client runs the agent for that role on her Excel file and accepts the result", async () => {
  await client.getByTestId("agent-roles").getByRole("link", { name: "Run the agent" }).click();
  await client.getByTestId("run-for-role").getByText(/For the role “Sales report”/).waitFor();
  await client.locator('.ag-form input[type="file"]').setInputFiles(SALES);
  await client.getByText("Read on your device from sales.xlsx").waitFor();
  await client.getByRole("button", { name: "Prepare the run" }).click();
  await client.getByRole("button", { name: "Approve and run" }).click();
  await client.getByText("This run is for a role in your team.").waitFor();
  runUrl = client.url();
  await client.getByRole("button", { name: "Accept the output" }).click();
  await client.getByText("You accepted this output.").waitFor();
  await client.getByRole("link", { name: "Your project" }).click();
  await client.getByTestId("agent-roles").getByText(/done on/).waitFor();
});

await step("the hired freelancer reads the result and not the input; nobody outside the project can", async () => {
  const hire = made(await call(client, "POST", `/proposals/${collect._id}/accept`, { provider: "mock" }));
  made(await call(client, "POST", `/payments/${hire.paymentId}/mock`, { outcome: "success" }));
  await freelancer.goto(`${BASE}/project/${project._id}/workspace`);
  await freelancer.getByTestId("agent-roles").getByRole("link", { name: "See the result" }).click();
  await freelancer.getByTestId("shared-result").getByText("15,500.50").first().waitFor();
  const seen = await freelancer.locator("main").innerText();
  expect(!seen.includes("2026-03-01,Alger"), "the client's table must not be shown");
  expect(!(await freelancer.getByRole("button", { name: /Accept|Reject|Delete/ }).count()), "a member only reads");
  await outsider.goto(runUrl);
  await outsider.getByText("Run not found.").waitFor();
});

await step("in Arabic on a small phone the plan and the agent's role fit the screen", async () => {
  await client.evaluate(() => localStorage.setItem("lang", "ar"));
  await client.setViewportSize({ width: 360, height: 740 });
  await client.goto(`${BASE}/manageprojects/${project._id}`);
  await client.getByTestId("agent-roles").waitFor();
  const wider = await client.evaluate(() => document.documentElement.scrollWidth - innerWidth);
  expect(wider <= 0, `${wider} px wider than the screen`);
  expect(!/agent|done on|result/i.test(await client.getByTestId("agent-roles").innerText()), "English is left in the Arabic page");
});

await step("no script errors on the way", async () => expect(!errors.length, errors.join(" | ")));

await browser.close();
console.log(results.join("\n"));
