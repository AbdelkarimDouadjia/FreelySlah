// Account security in the browser: sign up, verify the email through the captured
// link, turn on two-factor authentication, then log in with a TOTP code.
//   BASE_URL=http://localhost:5173 API_URL=http://localhost:8800 node e2e/account.mjs
// Needs the API in development mode (mail capture at /api/dev/mail).
import { createRequire } from "node:module";
import { codeAt, currentStep } from "../api/services/totp.js";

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
let secret;

await step("weak passwords are refused at signup", async () => {
  await page.goto(`${BASE}/signup`);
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

await step("turn on two-factor authentication", async () => {
  await page.goto(`${BASE}/settings/password-security`);
  await page.getByRole("button", { name: "Set up" }).click();
  await page.locator('input[type="password"]').last().fill(PASSWORD);
  await page.getByRole("button", { name: "Continue" }).click();
  secret = (await page.getByTestId("mfa-secret").innerText()).trim();
  await page.locator('input[autocomplete="one-time-code"]').fill(codeAt(secret, currentStep() - 1));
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
  await page.getByText("Two-factor authentication").waitFor();
  await page.locator("#mfa-code").fill(codeAt(secret, currentStep()));
  await page.getByRole("button", { name: "Verify" }).click();
  await page.waitForURL((u) => !/\/login/.test(u.pathname));
});

await browser.close();
console.log(`Account security test against ${BASE}\n${results.join("\n")}`);
