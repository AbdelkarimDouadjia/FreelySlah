// End-to-end test of the interface languages: the switcher, right-to-left Arabic, French, persistence,
// translated amounts, and the project form in another language. Needs seeded demo data.
//   BASE_URL=http://localhost:5173 node e2e/i18n.mjs
import { createRequire } from "node:module";

const { chromium } = createRequire(import.meta.url)("playwright");
const BASE = (process.env.BASE_URL || "http://localhost:5173").replace(/\/$/, "");
const CLIENT = { email: "client@demo.freelyslah.com", password: "password123" };

const results = [];
const errors = [];
const step = async (name, fn) => {
  try {
    await fn();
    results.push(`  ok   ${name}`);
  } catch (e) {
    results.push(`  FAIL ${name}: ${e.message.split("\n")[0]}`);
    process.exitCode = 1;
    if (process.env.SHOT_DIR) await page.screenshot({ path: `${process.env.SHOT_DIR}/i18n-${results.length}.png` }).catch(() => {});
  }
};

const browser = await chromium.launch();
const page = await (await browser.newContext({ locale: "en-GB" })).newPage();
page.setDefaultTimeout(15000);
page.on("pageerror", (e) => errors.push(`pageerror ${page.url()}: ${e.message}`));
const html = (attr) => page.evaluate((a) => document.documentElement.getAttribute(a), attr);
const expect = async (cond, msg) => {
  if (!(await cond)) throw new Error(msg);
};

await step("English by default (browser in English)", async () => {
  await page.goto(`${BASE}/`);
  await page.getByRole("link", { name: "Sign in" }).first().waitFor();
  await page.locator('html[lang="en"][dir="ltr"]').waitFor({ state: "attached" });
});

await step("switching to Arabic turns the page right to left and translates the menu", async () => {
  await page.getByTestId("language").first().selectOption("ar");
  await page.getByRole("link", { name: "تسجيل الدخول" }).first().waitFor();
  await page.locator('html[lang="ar"][dir="rtl"]').waitFor({ state: "attached" });
  await page.getByText("القرار يبقى بيدك.").waitFor(); // home page section (trust)
});

await step("the choice is kept after a reload", async () => {
  await page.reload();
  await page.getByRole("link", { name: "تسجيل الدخول" }).first().waitFor();
  await expect((await html("dir")) === "rtl", "dir should stay rtl");
});

await step("French: login, then the project form, its options and the budget hint", async () => {
  await page.getByTestId("language").first().selectOption("fr");
  await page.locator('html[lang="fr"][dir="ltr"]').waitFor({ state: "attached" }); // the French texts are loaded first
  await page.goto(`${BASE}/login`);
  await page.getByRole("heading", { name: "Bon retour." }).waitFor();
  await page.locator('input[name="email"]').fill(CLIENT.email);
  await page.locator('input[name="password"]').fill(CLIENT.password);
  await page.locator('button[type="submit"]').click();
  await page.waitForURL((u) => !u.pathname.startsWith("/login"));
  await page.goto(`${BASE}/createproject`);
  await page.getByRole("heading", { name: "Publier un projet" }).waitFor();
  await page.getByText("Prix forfaitaire", { exact: true }).waitFor();
  // Stored values stay in English, the options are shown in French
  const option = page.locator("select option", { hasText: "Programmation et tech" });
  await expect((await option.getAttribute("value")) === "Programming & Tech", "category value must stay English");
});

await step("French analysis of a short brief follows the interface language", async () => {
  await page.getByLabel("Titre du projet").fill("Logo Bakery 2025");
  await page.getByRole("button", { name: "Analyser mon projet" }).click();
  await page.getByTestId("ai-panel").getByText("Analyse de votre projet").waitFor();
  await page.getByTestId("ai-panel").getByText(/lu comme\s: Français/).waitFor();
});

await step("amounts are formatted for the language", async () => {
  await page.goto(`${BASE}/findservice`);
  await page.getByText(/\d\s?\d{3}\sDA|\d+\sDA/).first().waitFor();
  await page.getByTestId("language").first().selectOption("ar");
  await page.getByText(/\d+(\.\d{3})?\sدج/).first().waitFor();
});

await step("back to English", async () => {
  await page.getByTestId("language").first().selectOption("en");
  await page.locator('html[lang="en"][dir="ltr"]').waitFor({ state: "attached" });
  await page.getByRole("heading", { name: "Find a service" }).waitFor();
});

await browser.close();
console.log(`Language test against ${BASE}\n${results.join("\n")}`);
if (errors.length) {
  console.log(`\nBrowser errors (${errors.length}):\n  ${[...new Set(errors)].slice(0, 20).join("\n  ")}`);
  process.exitCode = 1;
}
