// End-to-end test of finding things: the home search and its suggestions, the category pages, saved
// items (kept in the browser, then in the account), filters as removable chips and in the phone's
// sheet, the phone's bottom bar, and pages that don't exist. Needs seeded demo data.
//   BASE_URL=http://localhost:5173 node e2e/discovery.mjs
import { createRequire } from "node:module";

const { chromium } = createRequire(import.meta.url)("playwright");
const BASE = (process.env.BASE_URL || "http://localhost:5173").replace(/\/$/, "");
const CLIENT = { email: "client@demo.freelyslah.com", password: "password123" };

const results = [];
const errors = [];
const expect = (cond, msg) => {
  if (!cond) throw new Error(msg);
};
const browser = await chromium.launch();
const watch = (p) => {
  p.setDefaultTimeout(15000);
  p.on("pageerror", (e) => errors.push(`pageerror ${p.url()}: ${e.message}`));
  return p;
};
const desk = watch(await (await browser.newContext({ locale: "en-GB" })).newPage());
const phone = watch(await (await browser.newContext({ locale: "en-GB", viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true })).newPage());
const step = async (name, fn) => {
  try {
    await fn();
    results.push(`  ok   ${name}`);
  } catch (e) {
    results.push(`  FAIL ${name}: ${e.message.split("\n")[0]}`);
    process.exitCode = 1;
    if (process.env.SHOT_DIR) {
      await desk.screenshot({ path: `${process.env.SHOT_DIR}/discovery-${results.length}-d.png` }).catch(() => {});
      await phone.screenshot({ path: `${process.env.SHOT_DIR}/discovery-${results.length}-m.png` }).catch(() => {});
    }
  }
};
const results$ = (page) => page.locator('[data-testid="results"][data-status="ready"]');

await step("the home search understands French words and opens the trade", async () => {
  await desk.goto(BASE);
  const box = desk.locator(".home-search").getByRole("combobox");
  await box.fill("plombier");
  await desk.getByRole("option", { name: /Plumbing/ }).first().waitFor();
  await box.press("ArrowDown");
  await box.press("Enter");
  await desk.waitForURL("**/services/plumbing");
  await desk.getByRole("heading", { level: 1, name: "Plumbing" }).waitFor();
});

await step("a trade and a wilaya in one search give the local result", async () => {
  await desk.goto(`${BASE}/findservice?search=${encodeURIComponent("سباك الجزائر")}`);
  await results$(desk).getByRole("link", { name: /fix leaks/ }).waitFor();
});

await step("the Categories menu leads to every category", async () => {
  await desk.goto(`${BASE}/findservice`);
  await desk.locator("header").getByRole("button", { name: "Categories" }).click();
  await desk.getByRole("link", { name: "All categories" }).first().click();
  await desk.waitForURL("**/services");
  await desk.locator(".cat-list section").nth(14).waitFor();
  expect((await desk.locator(".cat-list section").count()) >= 15, "fifteen categories");
});

await step("filters show as chips and leave one by one; tracking parameters are not filters", async () => {
  await desk.goto(`${BASE}/findservice?category=${encodeURIComponent("Programming & Tech")}&max=20000&utm_source=facebook`);
  await results$(desk).waitFor();
  expect((await desk.getByTestId("applied").count()) === 2, "two chips");
  await desk.getByRole("button", { name: /^Remove Up to/ }).click();
  await desk.waitForURL((u) => !u.searchParams.has("max") && u.searchParams.has("category"));
  await desk.getByRole("button", { name: /^Remove Up to/ }).waitFor({ state: "detached" });
  expect((await desk.getByTestId("applied").count()) === 1, "one chip left");
});

await step("find talent filters by ISO country code and shows a localized country chip", async () => {
  await desk.goto(`${BASE}/findtalent?country=DZ`);
  await results$(desk).waitFor();
  await desk.getByTestId("applied").filter({ hasText: "Algeria" }).waitFor();
  expect((await results$(desk).locator("article").count()) >= 1, "seeded Algerian talent shown");
});

await step("a visitor's saved service moves into the account at sign-in", async () => {
  await desk.goto(`${BASE}/service/${(await (await desk.request.get(`${BASE}/api/gigs?limit=1`)).json())[0]._id}`);
  const title = await desk.getByRole("heading", { level: 1 }).innerText();
  await desk.getByRole("button", { name: /^Save/ }).first().click();
  await desk.goto(`${BASE}/saved`);
  await desk.locator("main article").getByRole("link", { name: title }).first().waitFor();
  await desk.goto(`${BASE}/login`);
  await desk.locator('input[name="email"]').fill(CLIENT.email);
  await desk.locator('input[name="password"]').fill(CLIENT.password);
  await desk.locator('button[type="submit"]').click();
  await desk.waitForURL((u) => !u.pathname.startsWith("/login"));
  await desk.goto(`${BASE}/saved`);
  await desk.locator("main article").getByRole("link", { name: title }).first().waitFor();
  const saved = await (await desk.request.get(`${BASE}/api/users/me/saved`)).json();
  expect(saved.gigs.length === 1, "the account keeps it");
  await desk.locator("main article").getByRole("button", { name: /^Save/, pressed: true }).first().click();
  await desk.getByText("Nothing saved here yet").waitFor();
});

await step("a long saved list still shows the newest item", async () => {
  const page = await (await browser.newContext({ locale: "en-GB" })).newPage();
  const [gig] = await (await page.request.get(`${BASE}/api/gigs?limit=1`)).json();
  // more ids than one request can carry; the others were deleted since
  const ids = [...Array.from({ length: 150 }, (_, i) => String(i).padStart(24, "0")), gig._id];
  await page.addInitScript((gigs) => localStorage.setItem("saved", JSON.stringify({ gigs, products: [], users: [] })), ids);
  await page.goto(`${BASE}/saved`);
  await page.getByRole("heading", { name: gig.title }).waitFor({ timeout: 15000 });
  await page.getByText("150 saved items are no longer available.").waitFor({ timeout: 15000 });
  await page.context().close();
});

await step("a language chosen on a slow connection is kept on the next page", async () => {
  const page = await (await browser.newContext({ locale: "en-GB" })).newPage();
  let slow = true;
  await page.route(/\/(assets\/|src\/i18n\/)fr[-.]/, async (route) => {
    if (slow) await new Promise((r) => setTimeout(r, 4000));
    await route.continue().catch(() => {}); // the page may have gone
  });
  await page.goto(`${BASE}/services`);
  await page.getByTestId("language").first().selectOption("fr");
  slow = false;
  await page.goto(`${BASE}/findservice`);
  await page.getByRole("heading", { name: "Trouver un service" }).waitFor({ timeout: 15000 });
  await page.context().close();
});

await step("the server's errors and form messages are in the visitor's language", async () => {
  const page = await (await browser.newContext({ locale: "ar" })).newPage();
  await page.goto(`${BASE}/login`);
  await page.locator('html[lang="ar"]').waitFor({ state: "attached" });
  await page.locator('input[name="email"]').fill("nobody@example.com");
  await page.locator('input[name="password"]').fill("not-the-password");
  await page.locator('button[type="submit"]').click();
  await page.getByText("البريد الإلكتروني أو كلمة المرور غير صحيحة").first().waitFor({ timeout: 15000 });
  await page.context().close();
});

await step("every settings page opens", async () => {
  for (const path of ["contact-info", "profile", "profile-settings", "billing-payments", "get-paid", "password-security"]) {
    await desk.goto(`${BASE}/settings/${path}`);
    await desk.locator("main h2").first().waitFor();
    expect((await desk.getByTestId("crash").count()) === 0, `${path} works`);
  }
});

await step("on a phone: the bottom bar, the filter sheet and its result count", async () => {
  await phone.goto(BASE);
  await phone.getByRole("navigation", { name: "Quick navigation" }).getByRole("link", { name: "Categories" }).click();
  await phone.waitForURL("**/services");
  await phone.goto(`${BASE}/findservice`);
  await results$(phone).waitFor();
  await phone.getByRole("button", { name: /^Filters/ }).click();
  const sheet = phone.getByRole("dialog", { name: "Filters" });
  await sheet.locator("select").first().selectOption("Construction & Crafts");
  await sheet.getByRole("button", { name: /^Show \d+ result/ }).click();
  await sheet.waitFor({ state: "hidden" });
  expect(new URL(phone.url()).searchParams.get("category") === "Construction & Crafts", "the filter is applied");
});

await step("on a phone: the price bar shows only while the page's own button is out of view", async () => {
  await phone.getByTestId("results").locator(".card-link").first().click();
  await phone.waitForURL("**/service/**");
  await phone.locator(".detail-order .btn-primary").first().evaluate((el) => el.scrollIntoView({ block: "center" }));
  await phone.getByTestId("buy-bar").waitFor({ state: "hidden" });
  await phone.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
  await phone.getByTestId("buy-bar").waitFor({ state: "visible" });
});

await step("no page is wider than a phone", async () => {
  for (const path of ["/", "/services", "/services/plumbing", "/findservice", "/findtalent", "/findjob", "/findproduct", "/saved", "/help"]) {
    await phone.goto(BASE + path);
    await phone.waitForLoadState("networkidle");
    const over = await phone.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    expect(over <= 0, `${path} overflows by ${over}px`);
  }
});

await step("an unknown trade says so", async () => {
  await desk.goto(`${BASE}/services/not-a-trade`);
  await desk.getByRole("heading", { name: "Page not found" }).waitFor();
});

await step("a removed service says so and offers a way on", async () => {
  await desk.goto(`${BASE}/service/64b000000000000000000000`);
  await desk.getByRole("heading", { level: 1, name: "This page isn't available" }).waitFor();
  await desk.locator("main").getByRole("link", { name: "Browse all categories" }).click();
  await desk.waitForURL(/\/services$/);
});

await browser.close();
console.log(`Discovery test against ${BASE}\n${results.join("\n")}`);
if (errors.length) {
  console.log(`\nBrowser errors (${errors.length}):\n  ${[...new Set(errors)].slice(0, 20).join("\n  ")}`);
  process.exitCode = 1;
}
