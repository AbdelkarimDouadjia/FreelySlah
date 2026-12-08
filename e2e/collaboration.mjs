// End-to-end test of the collaboration features: AI-assisted team project, matching, applying for a role,
// the team builder, hiring within the budget and the team chat. Needs seeded demo data and ENABLE_MOCK_PAYMENTS=true.
//   BASE_URL=http://localhost:5173 node e2e/collaboration.mjs
import { createRequire } from "node:module";

const { chromium } = createRequire(import.meta.url)("playwright");
const BASE = (process.env.BASE_URL || "http://localhost:5173").replace(/\/$/, "");
const CLIENT = { email: "client@demo.freelyslah.com", password: "password123" };
const DEV = { email: "amina@demo.freelyslah.com", password: "password123" };
const TITLE = `Website and logo for my bakery ${Date.now().toString(36)}`;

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
      await Promise.all(pages.map((p, i) => p.screenshot({ path: `${process.env.SHOT_DIR}/collab-${results.length}-${i}.png` }).catch(() => {})));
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

const client = await newPage();
const dev = await newPage();
let projectUrl = "";

await step("client posts a team project from the analysis, answering its questions", async () => {
  await login(client, CLIENT);
  await client.goto(`${BASE}/createproject`);
  await client.getByLabel("Project title").fill(TITLE);
  await client
    .getByLabel("Description")
    .fill("I need a website for my bakery with online orders and a new logo for the brand. Delivery in Aïn Defla.");
  await client.getByLabel("Fixed price (DZD)").fill("100000");
  await client.getByRole("button", { name: /Analyse my project/ }).click();
  // the analysis asks for what is missing; answering refines it
  const deadline = client.locator('input[name="answer-deadline"]');
  await deadline.fill("Within 3 weeks");
  await client.getByRole("button", { name: "Add my answers to the description" }).click();
  if (!(await client.getByLabel("Description").inputValue()).includes("Within 3 weeks")) throw new Error("answer not added to the description");
  await client.getByRole("button", { name: "Update the analysis" }).click();
  await deadline.waitFor({ state: "detached" });
  await client.getByText("✓ Deadline").waitFor();
  await client.getByRole("button", { name: "Build this team" }).click();
  // the suggested roles share the budget, minus the supervisor fee when one is suggested
  const roleBudgets = client.locator('input[placeholder="Budget DZD"]');
  if ((await roleBudgets.count()) < 2) throw new Error("team roles were not created");
  await client.getByRole("button", { name: "Post project" }).click();
  await client.waitForURL(/\/manageprojects\/[a-f0-9]{24}$/);
  projectUrl = client.url().replace("/manageprojects/", "/project/");
  await client.getByText("Committed").waitFor();
});

await step("client sees recommended freelancers and invites one", async () => {
  await client.getByRole("button", { name: "Recommended freelancers", exact: true }).click();
  const invite = client.getByRole("button", { name: "Invite to apply" }).first();
  await invite.waitFor();
  await invite.click();
  await client.getByText("Invited ✓").first().waitFor();
});

await step("freelancer finds the project in Best matches and applies for a role", async () => {
  await login(dev, DEV);
  await dev.goto(`${BASE}/findjob?view=matches`);
  await dev.getByRole("link", { name: TITLE }).click();
  await dev.getByText("Submit a proposal").waitFor();
  await dev.getByLabel("Cover letter").fill("I build fast websites with online ordering for small shops every month.");
  await dev.getByRole("button", { name: "Send proposal" }).click();
  await dev.getByText(/Your proposal for /).waitFor();
});

await step("team builder explains what is missing and offers a partial team", async () => {
  await client.reload();
  await client.getByRole("button", { name: "Team builder", exact: true }).click();
  await client.getByTestId("team-infeasible").getByText("No complete team fits yet").waitFor();
  await client.getByTestId("team-infeasible").getByText(/No proposal yet for:/).waitFor();
  const partial = client.getByTestId("team-option-partial");
  await partial.getByText(/^Amina/).waitFor();
  await partial.getByRole("button", { name: "Use this team" }).click();
  await client.getByText(/Role budgets updated/).waitFor();
});

await step("client hires the freelancer within the budget (test payment)", async () => {
  await client.reload();
  const hire = client.getByRole("button", { name: "Hire", exact: true }).first();
  await hire.waitFor();
  await hire.click();
  await client.getByText("Test payment", { exact: true }).click();
  await client.getByRole("button", { name: /and hire$/ }).click();
  await client.waitForURL(/\/payment\/mock/);
  await client.getByRole("button", { name: "Simulate successful payment" }).click();
  await client.getByText("Payment successful!").waitFor();
});

await step("the team appears on the project and the team chat works", async () => {
  await client.goto(projectUrl);
  await client.getByText(/^Amina/).first().waitFor();
  await client.getByRole("link", { name: "Open team chat" }).click();
  const hello = `Welcome to the team! (${Date.now()})`; // unique, so earlier runs don't match
  await client.locator("textarea").fill(hello);
  await client.getByRole("button", { name: "Send" }).click();
  await client.getByText(hello).first().waitFor();
  await dev.goto(`${BASE}/message`);
  await dev.getByText(/^Team · /).first().click(); // most recent conversation first
  await dev.getByText(hello).first().waitFor();
});

await browser.close();
console.log(`Collaboration test against ${BASE}\n${results.join("\n")}`);
if (errors.length) {
  console.log(`\nBrowser errors (${errors.length}):\n  ${[...new Set(errors)].slice(0, 20).join("\n  ")}`);
  process.exitCode = 1;
}
