// End-to-end test of milestone contracts in the browser: hire on a 2-milestone plan, fund the
// first, submit, accept and release it, then fund the second. Needs seeded demo data and
// ENABLE_MOCK_PAYMENTS=true.
//   BASE_URL=http://localhost:5173 node e2e/milestones.mjs
import { createRequire } from "node:module";

const { chromium } = createRequire(import.meta.url)("playwright");
const BASE = (process.env.BASE_URL || "http://localhost:5173").replace(/\/$/, "");
const API = (process.env.API_URL || `${BASE}/api`).replace(/\/$/, "");
const CLIENT = { email: "client@demo.freelyslah.com", password: "password123" };
const DEV = { email: "amina@demo.freelyslah.com", password: "password123" };
const TITLE = `Online menu for my café ${Date.now().toString(36)}`;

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
      await Promise.all(pages.map((p, i) => p.screenshot({ path: `${process.env.SHOT_DIR}/milestones-${results.length}-${i}.png` }).catch(() => {})));
    }
  }
};

const browser = await chromium.launch();
const newPage = async () => {
  const page = await (await browser.newContext()).newPage();
  page.setDefaultTimeout(15000);
  page.on("dialog", (d) => d.accept());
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
const payWithTestMethod = async (page, buttonName) => {
  await page.getByText("Test payment", { exact: true }).click();
  await page.getByRole("button", { name: buttonName }).click();
  await page.waitForURL(/\/payment\/mock/);
  await page.getByRole("button", { name: "Simulate successful payment" }).click();
  await page.getByText("Payment successful!").waitFor();
};
const milestone = (page, i) => page.getByTestId("milestone").nth(i);

// Live notifications pop up as toasts; one under the mouse stays open and can cover a button
const dismissToasts = async (page) => {
  for (const b of await page.locator(".Toastify__close-button").all()) await b.click({ timeout: 2000 }).catch(() => {});
};

const client = await newPage();
const dev = await newPage();
let projectId = "";

await step("setup: client posts a 40,000 DZD project, the freelancer proposes", async () => {
  await login(client, CLIENT);
  await login(dev, DEV);
  const project = await api(client, "POST", "/projects", {
    title: TITLE,
    description: "A simple online menu with photos and prices for a small café in Blida.",
    category: "Programming & Tech",
    budgetType: "fixed",
    fixedPrice: 40000,
  });
  projectId = project._id;
  await api(dev, "POST", "/proposals", { projectId, coverLetter: "I build menus and small sites for cafés every month.", hourlyPrice: 40000 });
});

await step("client hires with two milestones and pays only the first", async () => {
  await client.goto(`${BASE}/manageprojects/${projectId}`);
  await client.getByRole("button", { name: "Hire", exact: true }).click();
  await client.getByTestId("hire-milestones").click();
  const titles = client.getByTestId("milestone-title");
  const amounts = client.getByTestId("milestone-amount");
  await titles.nth(0).fill("Design and menu content");
  await amounts.nth(0).fill("15000");
  await titles.nth(1).fill("Build and publish");
  await amounts.nth(1).fill("25000");
  await client.getByText("40 000 DA of 40 000 DA").or(client.getByText(/40.000 DA of 40.000 DA/)).first().waitFor();
  await payWithTestMethod(client, /Pay .*15.000 DA and hire/);
});

await step("both parties see the contract: first milestone funded, second not funded", async () => {
  await client.goto(`${BASE}/project/${projectId}`);
  await milestone(client, 0).getByText("Funded · in progress").waitFor();
  await milestone(client, 1).getByText("Not funded").waitFor();
  await dev.goto(`${BASE}/project/${projectId}`);
  await milestone(dev, 0).getByText("Funded · in progress").waitFor();
});

await step("freelancer submits the first milestone", async () => {
  await milestone(dev, 0).getByRole("link", { name: "Submit work" }).click();
  await dev.getByRole("button", { name: "Deliver work" }).waitFor();
  await dismissToasts(dev);
  await dev.getByRole("button", { name: "Deliver work" }).click();
  const box = dev.getByPlaceholder("Describe what you are delivering");
  await box.fill("Menu design and all texts, see the attached link.");
  await box.locator("..").getByRole("button", { name: "Send", exact: true }).click();
  await dev.getByText("Delivery sent").waitFor();
});

await step("client reviews and accepts it: the money is released", async () => {
  await client.reload();
  await milestone(client, 0).getByRole("link", { name: "Review work" }).click();
  await client.getByRole("button", { name: "Accept delivery" }).waitFor();
  await dismissToasts(client);
  await client.getByRole("button", { name: "Accept delivery" }).click();
  await client.getByText("Order completed. Thank you!").waitFor();
  await dismissToasts(client);
  await client.getByRole("link", { name: "See all milestones" }).click();
  await milestone(client, 0).getByText("Accepted · paid").waitFor();
});

await step("client funds the second milestone", async () => {
  await milestone(client, 1).getByTestId("fund-milestone").click();
  await payWithTestMethod(client, /^Pay .*25.000 DA$/);
  await client.goto(`${BASE}/project/${projectId}`);
  await milestone(client, 1).getByText("Funded · in progress").waitFor();
  await client.getByText(/Paid out 15.000 DA · In escrow 25.000 DA/).waitFor();
});

await browser.close();
console.log(`Milestone test against ${BASE}\n${results.join("\n")}`);
if (errors.length) {
  console.log(`\nBrowser errors (${errors.length}):\n  ${[...new Set(errors)].slice(0, 20).join("\n  ")}`);
  process.exitCode = 1;
}
