// End-to-end test of local professions: searching for on-site professionals who travel to the
// client's wilaya, the on-site details and verified-credential badge on a service, and the
// credential flow (a plumber declares a certificate, an admin verifies it, the badge appears).
// Needs seeded demo data; the admin steps need ADMIN_EMAIL and ADMIN_PASSWORD (as in CI).
//   BASE_URL=http://localhost:5173 ADMIN_EMAIL=... ADMIN_PASSWORD=... node e2e/local.mjs
import { createRequire } from "node:module";
import { answerDialogs } from "./dialogs.mjs";

const { chromium } = createRequire(import.meta.url)("playwright");
const BASE = (process.env.BASE_URL || "http://localhost:5173").replace(/\/$/, "");
const PLUMBER = { email: "karim@demo.freelyslah.com", password: "password123" };
const ADMIN = { email: process.env.ADMIN_EMAIL, password: process.env.ADMIN_PASSWORD };

const results = [];
const errors = [];
let page;
const step = async (name, fn) => {
  try {
    await fn();
    results.push(`  ok   ${name}`);
  } catch (e) {
    results.push(`  FAIL ${name}: ${e.message.split("\n")[0]}`);
    process.exitCode = 1;
    if (process.env.SHOT_DIR) await page.screenshot({ path: `${process.env.SHOT_DIR}/local-${results.length}.png` }).catch(() => {});
  }
};
const expect = (cond, msg) => {
  if (!cond) throw new Error(msg);
};

const browser = await chromium.launch();
const fresh = async () => {
  page = await (await browser.newContext({ locale: "en-GB" })).newPage();
  page.setDefaultTimeout(15000);
  page.on("pageerror", (e) => errors.push(`pageerror ${page.url()}: ${e.message}`));
  answerDialogs(page, () => "Checked the certificate with the training centre (e2e)");
  return page;
};
const login = async ({ email, password }) => {
  await page.goto(`${BASE}/login`);
  await page.locator('input[name="email"]').fill(email);
  await page.locator('input[name="password"]').fill(password);
  await page.locator('button[type="submit"]').click();
  await page.waitForURL((u) => !u.pathname.startsWith("/login"));
};
/** Wait until the results show exactly this query and have finished loading (see e2e/geo.mjs). */
const settledOn = (pg, want) =>
  pg.waitForFunction((want) => {
    const el = document.querySelector('[data-testid="results"]');
    if (!el || el.dataset.status !== "ready") return false;
    const q = new URLSearchParams(el.dataset.query);
    return Object.entries(want).every(([k, v]) => (v === null ? !q.has(k) : q.get(k) === v));
  }, want);

const TITLE = `Plumbing certificate ${Date.now()}`;
let documentUrl = "";

await fresh();

await step("on-site search: professionals who travel to Algiers, nearest first", async () => {
  await page.goto(`${BASE}/findservice`);
  await page.getByRole("combobox").filter({ has: page.locator('option[value="onsite"]') }).selectOption("onsite");
  await page.getByTestId("covers").selectOption("Algiers");
  await page.waitForURL((u) => u.searchParams.get("covers") === "Algiers");
  await settledOn(page, { covers: "Algiers" });
  const text = await page.locator("main").innerText();
  expect(text.includes("I will fix leaks") && text.includes("electrical wiring"), "plumber (Algiers) and electrician (Blida, 80 km radius)");
  expect(!text.includes("karakou"), "the tailor in Aïn Defla travels 30 km only");
  expect(!text.includes("React & Node.js"), "online services are not listed for on-site work");
  expect(text.indexOf("I will fix leaks") < text.indexOf("electrical wiring"), "Algiers before Blida");
  expect(text.indexOf("electrical wiring") < text.indexOf("I will move your furniture"), "Blida (38 km) before Médéa (61 km)");
  await page.getByTestId("credential-badge").first().waitFor();
  expect((await page.getByText("Visit from").count()) >= 2, "visit-and-estimate pricing shown");
});

await step("service page: on-site details and verified credential", async () => {
  await page.getByText("electrical wiring").first().click();
  const info = page.getByTestId("local-info");
  await info.waitFor();
  const text = await info.innerText();
  expect(/Comes to you/.test(text) && /up to 80 km/.test(text), text);
  expect(/Verified credential/.test(text), "verified badge");
  expect(/visit and estimate/.test(text), "quote pricing explained");
  expect(!/no verified credential yet/.test(text), "no warning when verified");
});

await step("plumber declares a certificate (pending, private number)", async () => {
  await login(PLUMBER);
  await page.goto(`${BASE}/settings/credentials`);
  await page.getByTestId("credentials").waitFor();
  await page.locator('input[name="title"]').fill(TITLE);
  await page.locator('input[name="issuer"]').fill("Vocational training centre (e2e)");
  await page.locator('input[name="number"]').fill("E2E-42");
  await page.getByRole("checkbox", { name: "Plumbing" }).check();
  // a real PDF, uploaded to private storage
  await page.locator('input[type="file"]').setInputFiles({ name: "certificate.pdf", mimeType: "application/pdf", buffer: Buffer.from("%PDF-1.4\n% e2e certificate\n%%EOF\n") });
  await page.getByText("Document attached").waitFor();
  await page.getByRole("button", { name: "Send for review" }).click();
  await page.getByText(TITLE).waitFor();
  await page.getByText("Waiting for review").first().waitFor();
  const mine = await page.request.get(`${BASE}/api/users/me/credentials`);
  documentUrl = (await mine.json()).find((c) => c.title === TITLE)?.documentUrl || "";
  expect(/\/api\/files\/[a-f0-9]{24}$/.test(documentUrl), `document stored privately (${documentUrl})`);
  expect((await page.request.get(documentUrl)).status() === 200, "the plumber can open it");
});

await step("the certificate can't be opened without the right account", async () => {
  const anon = await (await browser.newContext()).request;
  expect((await anon.get(documentUrl)).status() === 401, "anonymous");
  await fresh();
  await login({ email: "client@demo.freelyslah.com", password: "password123" });
  expect((await page.request.get(documentUrl)).status() === 404, "another user");
});

if (ADMIN.email && ADMIN.password) {
  await step("admin verifies it; the badge appears on the plumber's service", async () => {
    await fresh();
    await login(ADMIN);
    await page.goto(`${BASE}/admin?tab=credentials`);
    const row = page.locator("tr", { hasText: TITLE });
    await row.waitFor();
    expect((await row.innerText()).includes("E2E-42"), "admins see the number");
    const href = await row.getByRole("link", { name: "Open document" }).getAttribute("href");
    expect(href === documentUrl, "admins get the document link");
    expect((await page.request.get(href)).status() === 200, "and can open it");
    await row.getByTestId("verify-credential").click();
    await row.waitFor({ state: "detached" });

    await fresh();
    await page.goto(`${BASE}/findservice?mode=onsite&covers=Algiers`);
    const card = page.locator("article", { hasText: "I will fix leaks" });
    await card.getByTestId("credential-badge").waitFor();
  });
} else {
  results.push("  skip admin verification (set ADMIN_EMAIL and ADMIN_PASSWORD)");
}

await browser.close();
console.log(`Local professions test against ${BASE}\n${results.join("\n")}`);
if (errors.length) {
  console.log(`\nBrowser errors (${errors.length}):\n  ${[...new Set(errors)].slice(0, 20).join("\n  ")}`);
  process.exitCode = 1;
}
