// End-to-end test of the project workspace: tasks with a dependency, submission, review with
// changes, approval, a scope change, a risk and the activity log. Needs seeded demo data and
// ENABLE_MOCK_PAYMENTS=true.
//   BASE_URL=http://localhost:5173 node e2e/workspace.mjs
import { createRequire } from "node:module";
import { answerDialogs } from "./dialogs.mjs";

const { chromium } = createRequire(import.meta.url)("playwright");
const BASE = (process.env.BASE_URL || "http://localhost:5173").replace(/\/$/, "");
const API = (process.env.API_URL || `${BASE}/api`).replace(/\/$/, "");
const CLIENT = { email: "client@demo.freelyslah.com", password: "password123" };
const DEV = { email: "amina@demo.freelyslah.com", password: "password123" };
const TITLE = `Booking site for a hammam ${Date.now().toString(36)}`;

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
      await Promise.all(pages.map((p, i) => p.screenshot({ path: `${process.env.SHOT_DIR}/workspace-${results.length}-${i}.png` }).catch(() => {})));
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

// Live notifications pop up as toasts; one under the mouse stays open and can cover a button
const dismissToasts = async (page) => {
  for (const b of await page.locator(".Toastify__close-button").all()) await b.click({ timeout: 2000 }).catch(() => {});
};

const client = await newPage();
const dev = await newPage();
let projectId = "";
const ws = () => `${BASE}/project/${projectId}/workspace`;

await step("setup: the client hires the freelancer with a test payment", async () => {
  await login(client, CLIENT);
  await login(dev, DEV);
  const project = await api(client, "POST", "/projects", {
    title: TITLE,
    description: "Online booking for a traditional hammam with time slots and reminders.",
    category: "Programming & Tech",
    budgetType: "fixed",
    fixedPrice: 30000,
  });
  projectId = project._id;
  const proposal = await api(dev, "POST", "/proposals", { projectId, coverLetter: "I built two booking sites this year.", hourlyPrice: 30000 });
  const hire = await api(client, "POST", `/proposals/${proposal._id}/accept`, { provider: "mock" });
  await api(client, "POST", `/payments/${hire.paymentId}/mock`, { outcome: "success" });
});

await step("client opens the workspace and plans two tasks, the second after the first", async () => {
  await client.goto(`${BASE}/project/${projectId}`);
  await client.getByRole("link", { name: "Open workspace" }).click();
  await client.waitForURL(/\/workspace/);
  for (const [title, after] of [["Booking page design", null], ["Booking page build", "Booking page design"]]) {
    await client.getByTestId("new-task").click();
    await client.locator('input[name="title"]').fill(title);
    const assignee = client.locator('select[name="assignee"]');
    await assignee.selectOption(await assignee.locator("option", { hasText: "Amina" }).getAttribute("value"));
    if (after) await client.getByLabel(after).check();
    await dismissToasts(client);
    await client.getByRole("button", { name: "Create task" }).click();
    await client.getByText("Task created").last().waitFor();
  }
  await client.getByTestId("column-todo").getByText("Booking page build").waitFor();
});

await step("freelancer can't start the dependent task, submits the first one", async () => {
  await dev.goto(ws());
  await dev.getByTestId("column-todo").getByText("Booking page build").click();
  await dev.getByText("Waiting for: Booking page design").waitFor();
  await dev.getByRole("dialog").getByRole("button", { name: "Close", exact: true }).click();
  await dev.getByTestId("column-todo").getByText("Booking page design").click();
  await dev.locator('textarea[name="submission"]').fill("Mockups for desktop and mobile");
  await dismissToasts(dev);
  await dev.getByRole("button", { name: "Submit for review" }).click();
  await dev.getByTestId("column-review").getByText("Booking page design").waitFor();
});

await step("client asks for changes, then approves the second submission", async () => {
  await client.reload();
  await client.getByTestId("column-review").getByText("Booking page design").click();
  await client.locator('textarea[name="review"]').fill("Add the price list under the calendar");
  await dismissToasts(client);
  await client.getByRole("button", { name: "Ask for changes" }).click();
  await client.getByRole("dialog").getByRole("button", { name: "Close", exact: true }).click();
  await client.getByTestId("column-in_progress").getByText("Booking page design").waitFor();

  await dev.reload();
  await dev.getByTestId("column-in_progress").getByText("Booking page design").click();
  await dev.getByText("↺ Changes requested").waitFor();
  await dev.locator('textarea[name="submission"]').fill("Price list added under the calendar");
  await dismissToasts(dev);
  await dev.getByRole("button", { name: "Submit for review" }).click();

  await client.reload();
  await client.getByTestId("column-review").getByText("Booking page design").click();
  await dismissToasts(client);
  await client.getByRole("button", { name: "Approve" }).click();
  await client.getByRole("dialog").getByRole("button", { name: "Close", exact: true }).click();
  await client.getByTestId("column-done").getByText("Booking page design").waitFor();
});

await step("the dependent task can now start", async () => {
  await dev.reload();
  await dev.getByTestId("column-todo").getByText("Booking page build").click();
  await dismissToasts(dev);
  await dev.getByRole("button", { name: "Start" }).click();
  await dev.getByRole("dialog").getByRole("button", { name: "Close", exact: true }).click();
  await dev.getByTestId("column-in_progress").getByText("Booking page build").waitFor();
});

await step("freelancer proposes a scope change and raises a risk; the client approves the change", async () => {
  await dev.getByRole("button", { name: /^Scope changes/ }).click();
  await dev.locator('input[name="scope-title"]').fill("SMS reminders the day before");
  await dev.getByRole("button", { name: "Propose", exact: true }).click();
  await dev.getByText("Waiting for the client").waitFor();
  await dev.getByRole("button", { name: /^Risks/ }).click();
  await dev.locator('input[name="risk-title"]').fill("SMS provider pricing unknown");
  await dismissToasts(dev);
  await dev.getByRole("button", { name: "Raise risk" }).click();
  await dev.getByRole("cell", { name: "SMS provider pricing unknown" }).waitFor();

  prompts(client, ["Yes, customers forget their slots"]);
  await client.goto(`${ws()}?tab=scope`);
  await dismissToasts(client);
  await client.getByRole("button", { name: "Approve" }).click();
  await client.getByText("Approved", { exact: true }).waitFor();
});

await step("the activity log records who did what", async () => {
  await client.goto(`${ws()}?tab=activity`);
  await client.getByText(/approved “Booking page design”/).waitFor();
  await client.getByText(/asked for changes on “Booking page design”/).waitFor();
  await client.getByText(/approved the scope change “SMS reminders the day before”/).waitFor();
});

await browser.close();
console.log(`Workspace test against ${BASE}\n${results.join("\n")}`);
if (errors.length) {
  console.log(`\nBrowser errors (${errors.length}):\n  ${[...new Set(errors)].slice(0, 20).join("\n  ")}`);
  process.exitCode = 1;
}
