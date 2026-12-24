// Account security in the browser: sign up, verify the email through the captured
// link, turn on two-factor authentication, then log in with a TOTP code.
//   BASE_URL=http://localhost:5173 API_URL=http://localhost:8800 node e2e/account.mjs
// Needs the API in development mode (mail capture at /api/dev/mail).
import { createRequire } from "node:module";
import { codeAt, currentStep } from "../api/services/totp.js";
import { answerDialogs } from "./dialogs.mjs";

// TOTP steps are 30 s long. Typing a code just before a step ends lets it go
// stale on the way to the server, so wait until at least 8 s are left.
const roomyStep = async () => {
  const left = () => 30 - ((Date.now() / 1000) % 30);
  while (left() < 8) await new Promise((r) => setTimeout(r, 500));
  return currentStep();
};

const { chromium } = createRequire(import.meta.url)("playwright");

const BASE = (process.env.BASE_URL || "http://localhost:5173").replace(/\/$/, "");
const API = (process.env.API_URL || BASE).replace(/\/$/, "");
const EMAIL = `e2e_${Date.now().toString(36)}@example.test`;
const PASSWORD = "lemon tree at sunrise";

const results = [];
const step = async (name, fn) => {
  const t = Date.now();
  try {
    await fn();
    results.push(`  ok   ${name} (${Date.now() - t} ms)`);
  } catch (e) {
    results.push(`  FAIL ${name}: ${e.message.split("\n")[0]}`);
    process.exitCode = 1;
    if (process.env.SHOT_DIR) {
      await page.screenshot({ path: `${process.env.SHOT_DIR}/account-${results.length}.png` }).catch(() => {});
      results.push(`       at ${page.url()}`);
    }
  }
};

const mailLink = async (subjectRx) => {
  for (let i = 0; i < 20; i++) {
    const res = await fetch(`${API}/api/dev/mail?to=${encodeURIComponent(EMAIL)}`);
    const mail = (await res.json()).find((m) => subjectRx.test(m.subject));
    const link = mail?.text.match(/https?:\/\/\S+token=[a-f0-9]{64}/)?.[0];
    if (link) return link.replace(/^https?:\/\/[^/]+/, BASE);
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error("no email captured");
};

const browser = await chromium.launch();
const page = await (await browser.newContext()).newPage();
page.setDefaultTimeout(15000);
answerDialogs(page);
let secret;
let adminState;

await step("weak passwords are refused at signup", async () => {
  await page.goto(`${BASE}/signup`);
  // the sign-up starts by asking what brings you here
  await page.getByRole("radio", { name: /I want to hire/ }).click();
  await page.getByRole("button", { name: "Continue" }).click();
  await page.locator("#fname").fill("Lina");
  await page.locator("#lname").fill("Haddad");
  await page.locator("#email").fill(EMAIL);
  await page.locator("#password").fill("password1234");
  await page.locator("#terms").check();
  await page.locator("form button[type=submit]").first().click();
  await page.getByText(/too common/i).first().waitFor();
});

await step("sign up and see the verification reminder", async () => {
  await page.locator("#password").fill(PASSWORD);
  await page.locator("form button[type=submit]").first().click();
  await page.waitForURL(/\/(welcome|$)/);
  await page.goto(`${BASE}/findservice`);
  await page.getByText(/Please verify your email address/).waitFor();
});

await step("open the emailed link and become verified", async () => {
  await page.goto(await mailLink(/Verify/));
  await page.getByText("Email verified").waitFor();
  await page.goto(`${BASE}/findservice`);
  await page.locator('a[href^="/service/"]').first().waitFor();
  if (await page.getByText(/Please verify your email address/).count()) throw new Error("banner still shown");
});

await step("choose which news comes by email, and the choice is kept", async () => {
  await page.goto(`${BASE}/settings/notifications`);
  const messages = page.getByRole("switch", { name: "Messages and reviews" });
  if (!(await messages.isChecked())) throw new Error("emails should start switched on");
  const saved = page.waitForResponse((r) => r.url().endsWith("/notifications/mail-prefs") && r.request().method() === "PUT");
  await messages.click();
  if (!(await saved).ok()) throw new Error("not saved");
  await page.reload();
  await messages.waitFor();
  if (await messages.isChecked()) throw new Error("the choice was lost");
  if (!(await page.getByRole("switch", { name: "Orders and payments" }).isChecked())) throw new Error("another choice changed");
});

await step("a broken stop-emails link asks first, then says so", async () => {
  await page.goto(`${BASE}/stop-emails?token=nothing`);
  await page.getByRole("button", { name: "Stop these emails" }).click();
  await page.getByText(/invalid or has expired/).waitFor();
});

await step("turn on two-factor authentication", async () => {
  await page.goto(`${BASE}/settings/password-security`);
  await page.getByRole("button", { name: "Set up" }).click();
  await page.locator('input[type="password"]').last().fill(PASSWORD);
  await page.getByRole("button", { name: "Continue" }).click();
  secret = (await page.getByTestId("mfa-secret").innerText()).trim();
  await page.locator('input[autocomplete="one-time-code"]').fill(codeAt(secret, (await roomyStep()) - 1));
  await page.getByRole("button", { name: "Turn on" }).click();
  await page.getByTestId("recovery-codes").waitFor();
  await page.getByRole("button", { name: "I saved them" }).click();
  await page.getByText(/^On\. You enter a code/).waitFor();
});

await step("log in again with password and authenticator code", async () => {
  await page.context().clearCookies();
  await page.goto(`${BASE}/login`);
  await page.locator('input[name="email"]').fill(EMAIL);
  await page.locator('input[name="password"]').fill(PASSWORD);
  await page.locator('input[name="password"]').press("Enter");
  await page.getByText("Two-step verification").waitFor();
  await page.locator("#mfa-code").fill(codeAt(secret, await roomyStep()));
  await page.getByRole("button", { name: "Verify and sign in" }).click();
  await page.waitForURL((u) => !/\/login/.test(u.pathname));
});

let reportedGigId = "";
const REPORT = `E2E ${Date.now().toString(36)}: the seller asked me to pay by BaridiMob outside the site.`;
await step("report a service", async () => {
  // A fixed demo service that no other browser test uses (the admin step hides it)
  await page.goto(`${BASE}/findservice?search=${encodeURIComponent("digital illustrations")}`);
  await page.locator('a[href^="/service/"]', { hasText: "illustrations" }).first().click();
  await page.waitForURL(/\/service\/[a-f0-9]{24}/);
  reportedGigId = page.url().match(/\/service\/([a-f0-9]{24})/)[1];
  await page.getByRole("button", { name: /Report/ }).click();
  await page.getByLabel("Reason").selectOption("off_platform_payment");
  await page.locator("textarea").last().fill(REPORT);
  await page.getByRole("button", { name: "Send report" }).click();
  await page.getByText(/Our team will review your report/).waitFor();
});

const ADMIN = { email: process.env.ADMIN_EMAIL, password: process.env.ADMIN_PASSWORD };
if (ADMIN.email && ADMIN.password) {
  await step("an admin hides the reported service; the decision is in the audit log", async () => {
    const admin = await (await browser.newContext()).newPage();
    admin.setDefaultTimeout(15000);
    answerDialogs(admin, () => "E2E moderation: off-platform payment request");
    await admin.goto(`${BASE}/login`);
    await admin.locator('input[name="email"]').fill(ADMIN.email);
    await admin.locator('input[name="password"]').fill(ADMIN.password);
    await admin.locator('input[name="password"]').press("Enter");
    await admin.waitForURL((u) => !/\/login/.test(u.pathname));
    await admin.goto(`${BASE}/admin?tab=reports`);
    const row = admin.locator("tr", { hasText: REPORT.slice(0, 40) });
    await row.getByRole("button", { name: "Hide content" }).click();
    await admin.getByText("Report handled").waitFor();
    await admin.goto(`${BASE}/admin?tab=audit`);
    await admin.getByText("PUT /api/admin/reports/:id").first().waitFor();
    // Reinstate it afterwards, so the suite can run again on the same database
    const r = await admin.request.put(`${BASE}/api/admin/gigs/${reportedGigId}`, { data: { isActive: true } });
    if (!r.ok()) throw new Error(`reinstating the service failed: ${r.status()}`);
    adminState = await admin.context().storageState();
  });

  await step("an announcement that could not be saved stays in the form, and a double click saves one", async () => {
    const admin = await (await browser.newContext({ storageState: adminState })).newPage();
    admin.setDefaultTimeout(15000);
    const title = `Announcement ${Date.now()}`;
    await admin.goto(`${BASE}/admin?tab=news`);
    await admin.getByRole("button", { name: "+ New announcement" }).click();
    const form = admin.getByRole("dialog");
    await form.getByLabel("Title").fill(title);
    await form.getByLabel("Content").fill("Written once, kept until it is saved.");
    let failed = false;
    await admin.route(/\/api\/news$/, async (r) => {
      if (r.request().method() !== "POST") return r.fallback();
      if (failed) { await new Promise((ok) => setTimeout(ok, 800)); return r.continue(); }
      failed = true;
      return r.fulfill({ status: 500, json: { message: "Something went wrong! Please try again later." } });
    });
    await form.getByRole("button", { name: "Save" }).click();
    await admin.getByText(/Something went wrong/).first().waitFor();
    if ((await form.getByLabel("Title").inputValue()) !== title) throw new Error("the text was lost");
    await form.getByRole("button", { name: "Save" }).dblclick();
    await admin.getByText("News saved").waitFor();
    const all = await (await admin.request.get(`${BASE}/api/news?all=true&limit=50`)).json();
    const mine = (Array.isArray(all) ? all : all.items).filter((n) => n.title === title);
    for (const n of mine) await admin.request.delete(`${BASE}/api/news/${n._id}`);
    if (mine.length !== 1) throw new Error(`${mine.length} announcements were created`);
  });

  await step("a page that crashes for a visitor reaches the admin, who marks it as fixed", async () => {
    const visitor = await (await browser.newContext()).newPage();
    await visitor.route(/\/api\/news(\?|$)/, (r) => r.fulfill({ json: [null], headers: { "x-total-count": "1" } }));
    const sent = visitor.waitForResponse((r) => r.url().endsWith("/api/meta/problems"));
    await visitor.goto(`${BASE}/news`);
    await visitor.getByTestId("crash").waitFor();
    if ((await sent).status() !== 204) throw new Error(`the report was refused: ${(await sent).status()}`);
    const admin = await (await browser.newContext({ storageState: adminState })).newPage();
    admin.setDefaultTimeout(15000);
    await admin.goto(`${BASE}/admin?tab=errors`);
    const row = admin.locator("tr", { hasText: "/news" }).first();
    await row.getByText("Page crash").waitFor();
    if (process.env.SHOT_DIR) await admin.screenshot({ path: `${process.env.SHOT_DIR}/admin-errors.png`, fullPage: true });
    await row.getByTestId("fix-error").click();
    await admin.getByText("Marked as fixed").waitFor();
    await admin.locator("tr", { hasText: "/news" }).first().waitFor({ state: "detached" });
  });
} else {
  results.push("  skip admin moderation (set ADMIN_EMAIL and ADMIN_PASSWORD)");
}

await step("download my data and delete the account", async () => {
  await page.goto(`${BASE}/settings/password-security`);
  const [download] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: "Download my data" }).click()]);
  if (!/freelyslah-data-.*\.json$/.test(download.suggestedFilename())) throw new Error(`unexpected file ${download.suggestedFilename()}`);
  await page.getByRole("button", { name: "Delete my account" }).first().click();
  const confirmation = page.getByRole("dialog");
  await confirmation.locator('input[type="password"]').fill(PASSWORD);
  await confirmation.getByRole("button", { name: "Delete my account" }).click();
  await page.waitForURL(`${BASE}/`);
  const res = await fetch(`${API}/api/auth/login`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ email: EMAIL, password: PASSWORD }) });
  if (res.status !== 400) throw new Error(`deleted account could still log in (${res.status})`);
});

await browser.close();
console.log(`Account security test against ${BASE}\n${results.join("\n")}`);
