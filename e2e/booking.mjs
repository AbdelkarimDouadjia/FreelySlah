// End-to-end test of appointments: the plumber changes their appointment settings on their service,
// a client picks a free time (Algerian time) and sends a request, the plumber confirms it, the
// client proposes another time, the plumber accepts it, and the taken time is no longer offered.
// Needs seeded demo data (on-site trades take appointments in the seed).
//   BASE_URL=http://localhost:5173 node e2e/booking.mjs
import { createRequire } from "node:module";

const { chromium } = createRequire(import.meta.url)("playwright");
const BASE = (process.env.BASE_URL || "http://localhost:5173").replace(/\/$/, "");
const PLUMBER = { email: "karim@demo.freelyslah.com", password: "password123" };
const CLIENT = { email: "client@demo.freelyslah.com", password: "password123" };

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
    if (process.env.SHOT_DIR) await page.screenshot({ path: `${process.env.SHOT_DIR}/booking-${results.length}.png` }).catch(() => {});
  }
};
const expect = (cond, msg) => {
  if (!cond) throw new Error(msg);
};

const browser = await chromium.launch();
const as = async (who) => {
  page = await (await browser.newContext({ locale: "en-GB", timezoneId: "America/New_York" })).newPage();
  page.setDefaultTimeout(15000);
  page.on("pageerror", (e) => errors.push(`pageerror ${page.url()}: ${e.message}`));
  page.on("dialog", (d) => d.accept(""));
  await page.goto(`${BASE}/login`);
  await page.locator('input[name="email"]').fill(who.email);
  await page.locator('input[name="password"]').fill(who.password);
  await page.locator('button[type="submit"]').click();
  await page.waitForURL((u) => !u.pathname.startsWith("/login"));
  return page;
};
const api = (path, opts) => page.evaluate(async ([p, o]) => (await fetch(`/api${p}`, { credentials: "include", ...o })).json(), [path, opts]);

let gigId = "";
let firstTime = "";

await as(PLUMBER);
await step("the plumber sets 90-minute appointments on their on-site service", async () => {
  const me = await api("/auth/me");
  const gigs = await api(`/gigs?userId=${me._id || me.user?._id}`);
  const gig = gigs.find((g) => g.serviceMode === "onsite");
  expect(gig, "the plumber has an on-site service");
  gigId = gig._id;
  await page.goto(`${BASE}/service/${gigId}`);
  const box = page.getByTestId("booking-settings");
  await box.waitFor();
  expect(await box.locator('input[type="checkbox"]').isChecked(), "appointments are on (seed)");
  await box.locator('input[type="number"]').first().fill("90");
  await box.getByRole("button", { name: "Save appointment settings" }).click();
  await page.getByText("Appointment settings saved.").waitFor();
  const r = await (await page.request.get(`${BASE}/api/bookings/slots?gigId=${gigId}&days=7`)).json();
  expect(r.slotMinutes === 90, `slot length is 90 (got ${r.slotMinutes})`);
});

await as(CLIENT);
await step("the client sees free times in Algerian time, whatever their own time zone", async () => {
  await page.goto(`${BASE}/service/${gigId}`);
  const panel = page.getByTestId("booking-panel");
  await panel.waitFor();
  await panel.getByText("Times are in Algerian time.").waitFor();
  const first = panel.getByTestId("slot").first();
  await first.waitFor();
  const label = (await first.textContent()).trim();
  // 08:00 local is the first 90-minute slot of a full day: the page shows 08:00, not New York time
  const all = await panel.getByTestId("slot").allTextContents();
  expect(all.some((x) => x.trim() === "08:00"), `08:00 is offered (first: ${label})`);
  expect(!all.some((x) => x.trim() === "02:00"), "no time shown in the browser's own zone");
});

await step("the client requests an on-site visit in their wilaya", async () => {
  const panel = page.getByTestId("booking-panel");
  // Skip the next day: pick the first 08:00 slot listed
  await panel.getByTestId("slot").filter({ hasText: /^08:00$/ }).first().click();
  await panel.locator("select").first().selectOption("Algiers");
  await panel.locator("input").fill("Bab Ezzouar, building 12");
  await panel.locator("textarea").fill("Water heater leaks");
  await panel.getByRole("button", { name: /^Request / }).click();
  await page.waitForURL(/\/appointments/);
  const row = page.getByTestId("booking-row").first();
  await row.getByText("Waiting for the seller").waitFor();
  const mine = await api("/bookings");
  firstTime = mine.find((b) => b.gigId === gigId && b.status === "requested")?.start;
  expect(firstTime, "the request is stored");
});

await as(PLUMBER);
await step("the plumber sees the address and confirms", async () => {
  await page.goto(`${BASE}/appointments`);
  const row = page.getByTestId("booking-row").filter({ hasText: "Bab Ezzouar" }).first();
  await row.waitFor();
  await row.getByRole("button", { name: "Confirm" }).click();
  await row.getByText("Confirmed").waitFor();
});

await as(CLIENT);
await step("the client proposes another time; the old one stays until it is accepted", async () => {
  await page.goto(`${BASE}/appointments`);
  const row = page.getByTestId("booking-row").filter({ hasText: "Water heater leaks" }).first();
  await row.getByRole("button", { name: "Propose another time" }).click();
  const select = row.getByLabel("New time");
  await select.waitFor();
  const options = await select.locator("option").evaluateAll((os) => os.map((o) => o.value).filter(Boolean));
  expect(options.length > 1, "free times are offered");
  await select.selectOption(options[1]);
  await row.getByRole("button", { name: "Propose", exact: true }).click();
  await row.getByText(/You proposed .*Waiting for an answer/).waitFor();
});

await as(PLUMBER);
await step("the plumber accepts the new time; the client sees it confirmed", async () => {
  await page.goto(`${BASE}/appointments`);
  const row = page.getByTestId("booking-row").filter({ hasText: "Bab Ezzouar" }).first();
  await row.getByText(/New time proposed:/).waitFor();
  await row.getByRole("button", { name: "Accept" }).click();
  await row.getByText(/New time proposed:/).waitFor({ state: "detached" });
  const list = await api("/bookings?as=seller");
  const b = list.find((x) => x.gigId === gigId && x.where?.note?.includes("Bab Ezzouar"));
  expect(b.status === "confirmed" && b.start !== firstTime, "moved and still confirmed");
  const slots = await (await page.request.get(`${BASE}/api/bookings/slots?gigId=${gigId}&days=14`)).json();
  expect(!slots.slots.some((s) => s.start === b.start), "the new time is no longer offered");
  expect(slots.slots.some((s) => s.start === firstTime), "the old time is free again");
});

await browser.close();
console.log(`Booking e2e against ${BASE}\n${results.join("\n")}`);
if (errors.length) {
  console.log(errors.join("\n"));
  process.exitCode = 1;
}
