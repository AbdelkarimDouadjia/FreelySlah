// End-to-end smoke test against a running FreelySlah (dev server or Docker stack) with seeded demo data.
//   BASE_URL=http://localhost:8081 ADMIN_EMAIL=... ADMIN_PASSWORD=... node e2e/smoke.mjs
// Requires Playwright (npm i -D playwright && npx playwright install chromium) and ENABLE_MOCK_PAYMENTS=true.
import { createRequire } from "node:module";

// require() also finds a globally installed Playwright
const { chromium } = createRequire(import.meta.url)("playwright");

const BASE = (process.env.BASE_URL || "http://localhost:5173").replace(/\/$/, "");
const CLIENT = { email: "client@demo.freelyslah.com", password: "password123" };
const ADMIN = { email: process.env.ADMIN_EMAIL, password: process.env.ADMIN_PASSWORD };

const results = [];
const errors = [];
const step = async (name, fn) => {
  const t = Date.now();
  try {
    await fn();
    results.push(`  ok   ${name} (${Date.now() - t} ms)`);
  } catch (e) {
    results.push(`  FAIL ${name}: ${e.message.split("\n")[0]}`);
    process.exitCode = 1;
    if (process.env.SHOT_DIR) {
      const pages = browser.contexts().flatMap((c) => c.pages());
      await Promise.all(pages.map((p, i) => p.screenshot({ path: `${process.env.SHOT_DIR}/${results.length}-${i}.png` }).catch(() => {})));
      results.push(`       at ${pages.map((p) => p.url()).join(" | ")}`);
    }
  }
};

const browser = await chromium.launch();
const newPage = async () => {
  const ctx = await browser.newContext();
  const page = await ctx.newPage();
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

const guest = await newPage();
for (const path of ["/", "/findservice", "/findjob", "/findtalent", "/findproduct", "/news", "/contactus", "/aboutus", "/does-not-exist"]) {
  await step(`public page ${path}`, async () => {
    const res = await guest.goto(`${BASE}${path}`);
    if (!res || res.status() >= 400) throw new Error(`HTTP ${res?.status()}`);
    await guest.waitForLoadState("networkidle");
  });
}
await step("listings show seeded data", async () => {
  await guest.goto(`${BASE}/findservice`);
  await guest.locator('a[href^="/service/"]').first().waitFor();
  await guest.goto(`${BASE}/findproduct`);
  await guest.locator('a[href^="/product/"]').first().waitFor();
});
await step("protected page redirects guests to login", async () => {
  await guest.goto(`${BASE}/orders`);
  await guest.waitForURL(/\/login/);
});

const client = await newPage();
for (const mode of ["full", "blocked"]) {
  await step(`the site opens and the cart works with browser storage ${mode}`, async () => {
    const visitor = await newPage();
    await visitor.addInitScript((m) => {
      if (m === "full") Storage.prototype.setItem = () => { throw new DOMException("full", "QuotaExceededError"); };
      else for (const name of ["localStorage", "sessionStorage"]) Object.defineProperty(window, name, { configurable: true, get() { throw new DOMException("blocked", "SecurityError"); } });
    }, mode);
    await visitor.goto(`${BASE}/findproduct?search=earbuds`);
    await visitor.locator('a[href^="/product/"]', { hasText: "earbuds" }).first().click();
    await visitor.getByRole("button", { name: /add to cart/i }).first().click();
    await visitor.locator('a[href="/shopcart"]').first().click();
    await visitor.getByRole("button", { name: "Empty cart" }).waitFor();
    await visitor.context().close();
  });
}

await step("client logs in", () => login(client, CLIENT));

await step("a failing server is said, never shown as an empty account", async () => {
  const failing = /\/api\/(conversations|notifications|users\/me\/saved)/;
  await client.route(failing, (r) => r.fulfill({ status: 500, json: { message: "Something went wrong! Please try again later." } }));
  for (const path of ["/message", "/notifications", "/saved"]) {
    await client.goto(`${BASE}${path}`);
    await client.locator('[role="alert"]').getByRole("button", { name: "Try again" }).first().waitFor();
  }
  await client.unroute(failing);
  await client.getByRole("button", { name: "Try again" }).first().click();
  await client.getByRole("button", { name: "Try again" }).first().waitFor({ state: "detached" });
});

await step("signing out without a connection keeps the person signed in and says so", async () => {
  await client.route(/\/api\/auth\/logout/, (r) => r.abort());
  await client.goto(`${BASE}/orders`);
  await client.locator("header .dropdown > button[aria-expanded]").last().click();
  await client.getByRole("button", { name: "Log out" }).first().click();
  await client.getByText(/still signed in/).waitFor();
  await client.unroute(/\/api\/auth\/logout/);
});

await step("payment methods that failed to load can be asked again without placing the order", async () => {
  await client.goto(`${BASE}/services`);
  const gig = (await (await client.request.get(`${BASE}/api/gigs?limit=1`)).json())[0]._id;
  const orders = [];
  client.on("request", (r) => { if (r.method() === "POST" && /\/api\/(orders|payments)/.test(r.url())) orders.push(r.url()); });
  await client.route(/\/payments\/providers/, (r) => r.fulfill({ status: 500, json: { message: "Something went wrong! Please try again later." } }));
  await client.goto(`${BASE}/checkout/service/${gig}`);
  await client.getByRole("button", { name: "Try again" }).waitFor();
  await client.unroute(/\/payments\/providers/);
  await client.getByRole("button", { name: "Try again" }).click();
  await client.locator('input[name="provider"]').first().waitFor({ state: "attached" });
  if (orders.length || !/\/checkout\/service\//.test(client.url())) throw new Error(`trying again placed an order: ${orders[0] || client.url()}`);
});

await step("service checkout with test payment", async () => {
  await client.goto(`${BASE}/findservice`);
  await client.locator('a[href^="/service/"]').first().click();
  await client.getByRole("button", { name: /^Continue/ }).click();
  await client.waitForURL(/\/checkout\/service\//);
  await client.getByText("Test payment", { exact: true }).waitFor();
  const question = client.locator("textarea"); // a service may ask the client nothing
  if (await question.count()) await question.first().fill("Smoke test order: please follow the brief.");
  await client.getByText("Test payment", { exact: true }).click();
  await client.getByRole("button", { name: /^Pay / }).click();
  await client.waitForURL(/\/payment\/mock/);
  await client.getByRole("button", { name: "Simulate successful payment" }).click();
  await client.getByText("Payment successful!").waitFor();
});

await step("product checkout with cash on delivery", async () => {
  await client.goto(`${BASE}/findproduct`);
  await client.locator('a[href^="/product/"]').first().click();
  await client.getByRole("button", { name: "Add to cart" }).first().click();
  await client.goto(`${BASE}/shopcheckout`);
  await client.getByLabel("Full name").fill("Smoke Test");
  await client.getByLabel("Phone").fill("0550000000");
  await client.getByLabel("Wilaya").selectOption("Algiers");
  await client.getByLabel("City / commune").fill("Bab Ezzouar");
  await client.getByLabel("Street address").fill("1 Test street");
  await client.locator("label", { hasText: /cash on delivery/i }).first().click();
  await client.getByRole("button", { name: /^(Place order|Pay)/ }).click();
  await client.getByText("Order placed!").waitFor();
});

await step("orders page lists the new orders", async () => {
  await client.goto(`${BASE}/orders`);
  await client.locator('a[href^="/orders/"]').first().waitFor();
});

if (ADMIN.email && ADMIN.password) {
  const admin = await newPage();
  await step("admin logs in and opens the admin panel", async () => {
    await login(admin, ADMIN);
    await admin.goto(`${BASE}/admin`);
    await admin.getByRole("heading", { name: "Admin panel" }).waitFor();
  });
} else {
  results.push("  skip admin panel (set ADMIN_EMAIL and ADMIN_PASSWORD)");
}

await browser.close();
console.log(`Smoke test against ${BASE}\n${results.join("\n")}`);
if (errors.length) {
  console.log(`\nBrowser errors (${errors.length}):\n  ${[...new Set(errors)].slice(0, 20).join("\n  ")}`);
  process.exitCode = 1;
}
