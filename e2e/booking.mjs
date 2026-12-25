// End-to-end test of appointments, paid inspection visits and quotes. The plumber changes their
// appointment settings; a client picks a free time (Algerian time) and pays the visit fee into
// escrow; the plumber confirms; the client proposes another time and the plumber accepts it; the
// plumber sends a quote that deducts the visit fee; the client accepts and pays it. Then a custom
// offer from a conversation: the client counters, the plumber accepts the counter-offer, and the
// client pays the agreed price.
// Needs seeded demo data (on-site trades take paid visits in the seed: they are priced on quote).
//   BASE_URL=http://localhost:5173 node e2e/booking.mjs
import { createRequire } from "node:module";
import { answerDialogs } from "./dialogs.mjs";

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
  answerDialogs(page, () => "");
  await page.goto(`${BASE}/login`);
  await page.locator('input[name="email"]').fill(who.email);
  await page.locator('input[name="password"]').fill(who.password);
  await page.locator('button[type="submit"]').click();
  await page.waitForURL((u) => !u.pathname.startsWith("/login"));
  return page;
};
const api = (path, opts) => page.evaluate(async ([p, o]) => (await fetch(`/api${p}`, { credentials: "include", ...o })).json(), [path, opts]);
// POST through the API, for the negative checks: returns the status and the body
const post = (path, body) =>
  page.evaluate(
    async ([p, b]) => {
      const r = await fetch(`/api${p}`, { method: "POST", credentials: "include", headers: { "Content-Type": "application/json" }, body: JSON.stringify(b || {}) });
      return { status: r.status, body: await r.json().catch(() => ({})) };
    },
    [path, body]
  );
const refused = async (res, statuses, code) => {
  const { status, body } = await res;
  expect(statuses.includes(status), `expected ${statuses.join("/")}, got ${status} ${JSON.stringify(body).slice(0, 160)}`);
  if (code) expect(body.code === code || JSON.stringify(body).includes(code), `expected ${code}: ${JSON.stringify(body).slice(0, 160)}`);
};

const SPOT = `Bab Ezzouar ${Date.now() % 100000}`; // told apart from the visits of earlier runs
const PROBLEM = `Water heater leaks (${SPOT.split(" ").at(-1)})`;
let gigId = "";
let plumberId = "";
let firstTime = "";
let movedTime = "";
const WHERE = { mode: "onsite", wilaya: "Algiers", note: `${SPOT}, building 12` };

await as(PLUMBER);
await step("the plumber sets 90-minute appointments on their on-site service", async () => {
  const me = await api("/auth/me");
  plumberId = me._id || me.user?._id;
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
  // The visitor in New York can still toggle to see slots in their own clock, then toggle back
  const toggle = panel.getByTestId("booking-tz-toggle");
  await toggle.waitFor();
  await toggle.click();
  await panel.getByTestId("booking-tz").getByText(/America · New York/).waitFor();
  const nySlots = await panel.getByTestId("slot").allTextContents();
  expect(nySlots.some((x) => x.trim() === "02:00" || x.trim() === "03:00"), `New York equivalent shown (${nySlots.slice(0, 3)})`);
  await toggle.click();
  await panel.getByText("Times are in Algerian time.").waitFor();
});

let fee = 0;
await step("the client pays the visit fee into escrow and requests an on-site visit", async () => {
  const panel = page.getByTestId("booking-panel");
  const gig = await api(`/gigs/single/${gigId}`);
  fee = gig.pricingTiers[0].price;
  const feeText = await panel.getByTestId("visit-fee").textContent();
  expect(fee > 0 && feeText.replace(/[^\d]/g, "").includes(String(fee)), `the visit fee ${fee} is shown (${feeText})`);
  await panel.getByTestId("slot").filter({ hasText: /^08:00$/ }).first().click();
  await panel.locator("select").first().selectOption("Algiers");
  await panel.locator('input[placeholder^="Address"]').fill(`${SPOT}, building 12`);
  await panel.locator("textarea").fill(PROBLEM);
  await panel.getByText("Test payment", { exact: true }).click();
  await panel.getByRole("button", { name: /^Pay .* and request / }).click();
  await page.waitForURL(/\/payment\/mock/);
  await page.getByRole("button", { name: "Simulate successful payment" }).click();
  await page.getByText("Payment successful!").waitFor();
  await page.goto(`${BASE}/appointments`);
  const row = page.getByTestId("booking-row").filter({ hasText: PROBLEM }).first();
  await row.getByText("Waiting for the seller").waitFor();
  await row.getByTestId("visit-fee-state").getByText(/held in escrow/).waitFor();
  const mine = await api("/bookings");
  const b = mine.find((x) => x.gigId === gigId && x.status === "requested" && x.where?.note?.includes(SPOT));
  firstTime = b?.start;
  expect(b?.payment === "paid" && b.fee === fee, `paid visit stored (${b?.payment}, ${b?.fee})`);
});

await as(PLUMBER);
await step("the plumber sees the address and confirms", async () => {
  await page.goto(`${BASE}/appointments`);
  const row = page.getByTestId("booking-row").filter({ hasText: SPOT }).first();
  await row.waitFor();
  await row.getByRole("button", { name: "Confirm" }).click();
  await row.getByText("Confirmed").waitFor();
});

await as(CLIENT);
await step("the client proposes another time; the old one stays until it is accepted", async () => {
  await page.goto(`${BASE}/appointments`);
  const row = page.getByTestId("booking-row").filter({ hasText: PROBLEM }).first();
  await row.getByRole("button", { name: "Propose another time" }).click();
  const select = row.getByLabel("New time");
  await select.waitFor();
  // The free times load after the list appears: wait for them
  await select.locator("option").nth(2).waitFor({ state: "attached" });
  const options = await select.locator("option").evaluateAll((os) => os.map((o) => o.value).filter(Boolean));
  expect(options.length > 1, "free times are offered");
  await select.selectOption(options[1]);
  await row.getByRole("button", { name: "Propose", exact: true }).click();
  await row.getByText(/You proposed .*Waiting for an answer/).waitFor();
});

await as(PLUMBER);
await step("the plumber accepts the new time; the client sees it confirmed", async () => {
  await page.goto(`${BASE}/appointments`);
  const row = page.getByTestId("booking-row").filter({ hasText: SPOT }).first();
  await row.getByText(/New time proposed:/).waitFor();
  await row.getByRole("button", { name: "Accept" }).click();
  await row.getByText(/New time proposed:/).waitFor({ state: "detached" });
  const list = await api("/bookings?as=seller");
  const b = list.find((x) => x.gigId === gigId && x.where?.note?.includes(SPOT));
  expect(b.status === "confirmed" && b.start !== firstTime, "moved and still confirmed");
  movedTime = b.start;
  const slots = await (await page.request.get(`${BASE}/api/bookings/slots?gigId=${gigId}&days=14`)).json();
  expect(!slots.slots.some((s) => s.start === b.start), "the new time is no longer offered");
  expect(slots.slots.some((s) => s.start === firstTime), "the old time is free again");
});

await step("the confirmed appointment can be added to the phone's calendar", async () => {
  const row = page.getByTestId("booking-row").filter({ hasText: SPOT }).first();
  const file = page.waitForEvent("download");
  await row.getByRole("link", { name: "Add to calendar" }).click();
  const chunks = [];
  for await (const part of await (await file).createReadStream()) chunks.push(part);
  const text = Buffer.concat(chunks).toString("utf8").replaceAll("\r\n ", "");
  expect(text.startsWith("BEGIN:VCALENDAR") && text.includes(`DTSTART:${movedTime.replace(/[-:]/g, "").slice(0, 15)}Z`), "the file holds the new time");
});

await as(PLUMBER);
const LINES = [
  ["New water heater (80 L)", 32000],
  ["Installation and labour", 8000],
];
await step("the plumber sends a quote that deducts the visit fee", async () => {
  await page.goto(`${BASE}/appointments`);
  const row = page.getByTestId("booking-row").filter({ hasText: SPOT }).first();
  await row.getByRole("button", { name: "Send a quote" }).click();
  const form = row.getByTestId("quote-form");
  await form.getByRole("button", { name: "+ Add a line" }).click();
  for (const [n, [label, amount]] of LINES.entries()) {
    await form.getByLabel(`Line ${n + 1}`, { exact: true }).fill(label);
    await form.getByLabel(`Amount of line ${n + 1}`).fill(String(amount));
  }
  expect(await form.locator('input[type="checkbox"]').isChecked(), "the visit fee is deducted by default");
  await form.getByRole("button", { name: "Send the quote" }).click();
  await page.getByText("Quote sent.").waitFor();
  const quotes = await api("/quotes");
  const q = quotes.find((x) => x.gigId === gigId && x.status === "sent");
  expect(q && q.price === 40000 - fee && q.visitCredit === fee, `total ${q?.price}, credit ${q?.visitCredit}`);
});

await step("negative (API): the plumber can't book their own service or accept their own quote", async () => {
  await refused(post("/bookings", { gigId, start: firstTime, where: WHERE, provider: "mock" }), [400]);
  const q = (await api("/quotes")).find((x) => x.gigId === gigId && x.status === "sent");
  await refused(post(`/quotes/${q._id}/accept`, { provider: "mock" }), [403]);
});

await as(CLIENT);
await step("the client accepts the quote and pays it into escrow", async () => {
  await page.goto(`${BASE}/appointments?tab=quotes`);
  const card = page.getByTestId("quote-card").filter({ hasText: "New water heater (80 L)" }).first();
  await card.getByText("Visit fee already paid").waitFor();
  await card.getByRole("button", { name: "Accept and pay" }).click();
  await card.getByText("Test payment", { exact: true }).click();
  await card.getByRole("button", { name: /^Pay / }).click();
  await page.waitForURL(/\/payment\/mock/);
  await page.getByRole("button", { name: "Simulate successful payment" }).click();
  await page.getByText("Payment successful!").waitFor();
  const quotes = await api("/quotes");
  const q = quotes.find((x) => x.gigId === gigId && x.status === "paid");
  expect(q?.orderId, "the quote is paid and has an order");
  const order = await api(`/orders/${q.orderId}`);
  expect(order.price === 40000 - fee && order.paymentStatus === "held", `order ${order.price} ${order.paymentStatus}`);
  await page.goto(`${BASE}/appointments?tab=quotes`);
  await page.getByTestId("quote-card").filter({ hasText: "New water heater (80 L)" }).first().getByText("Paid: order started").waitFor();
});

let clientId = "";
await step("the client writes to the plumber", async () => {
  const me = await api("/auth/me");
  clientId = me._id || me.user?._id;
  await page.goto(`${BASE}/message?to=${plumberId}`);
  await page.waitForURL(/\/message\/.+/);
});

await as(PLUMBER);
await step("the plumber sends a custom offer from the conversation", async () => {
  await page.goto(`${BASE}/message/${[plumberId, clientId].sort().join("_")}`);
  await page.getByTestId("custom-offer").click();
  const form = page.getByTestId("quote-form");
  await form.getByLabel("Line 1", { exact: true }).fill("Bathroom pipes replacement");
  await form.getByLabel("Amount of line 1").fill("60000");
  await form.getByRole("button", { name: "Send the offer" }).click();
  await page.getByText("Offer sent.").waitFor();
  const q = (await api("/quotes")).find((x) => x.items[0]?.label === "Bathroom pipes replacement");
  expect(q && q.bookingId === null && q.price === 60000 && q.status === "sent", `offer ${q?.price} ${q?.status}`);
});

await as(CLIENT);
await step("the client makes a counter-offer", async () => {
  await page.goto(`${BASE}/appointments?tab=quotes`);
  const card = page.getByTestId("quote-card").filter({ hasText: "Bathroom pipes replacement" }).first();
  await card.getByRole("button", { name: "Make a counter-offer" }).click();
  const form = card.getByTestId("counter-form");
  await form.locator('input[type="number"]').first().fill("52000");
  await form.locator("textarea").fill("Can you do it for 52,000?");
  await form.getByRole("button", { name: "Send the counter-offer" }).click();
  await card.getByText("Counter-offer: waiting for the seller").waitFor();
});

await as(PLUMBER);
await step("the plumber accepts the counter-offer: a new version at the client's price", async () => {
  await page.goto(`${BASE}/appointments?tab=quotes`);
  const card = page.getByTestId("quote-card").filter({ hasText: "Bathroom pipes replacement" }).first();
  await card.getByTestId("counter-offer").getByText(/The client proposes/).waitFor();
  await card.getByRole("button", { name: "Accept the counter-offer" }).click();
  await page.getByText("Counter-offer accepted.").waitFor();
  const v2 = (await api("/quotes")).find((x) => x.items[0]?.label === "Bathroom pipes replacement" && x.version === 2);
  expect(v2 && v2.price === 52000 && v2.adjustment === -8000 && v2.fromCounter, `v2 ${v2?.price} ${v2?.adjustment}`);
});

await as(CLIENT);
await step("the client pays the agreed price into escrow", async () => {
  await page.goto(`${BASE}/appointments?tab=quotes`);
  const card = page.getByTestId("quote-card").filter({ hasText: "Bathroom pipes replacement" }).filter({ hasText: "Agreed adjustment" }).first();
  await card.getByRole("button", { name: "Accept and pay" }).click();
  await card.getByText("Test payment", { exact: true }).click();
  await card.getByRole("button", { name: /^Pay / }).click();
  await page.waitForURL(/\/payment\/mock/);
  await page.getByRole("button", { name: "Simulate successful payment" }).click();
  await page.getByText("Payment successful!").waitFor();
  const v2 = (await api("/quotes")).find((x) => x.items[0]?.label === "Bathroom pipes replacement" && x.version === 2);
  const order = await api(`/orders/${v2.orderId}`);
  expect(v2.status === "paid" && order.price === 52000 && order.paymentStatus === "held", `order ${order.price} ${order.paymentStatus}`);
});

await step("negative (API): a taken time, a superseded offer and a paid quote are refused", async () => {
  // the confirmed visit's time is taken, whoever asks
  await refused(post("/bookings", { gigId, start: movedTime, where: WHERE, provider: "mock" }), [409], "SLOT_TAKEN");
  const quotes = await api("/quotes");
  const v1 = quotes.find((x) => x.items[0]?.label === "Bathroom pipes replacement" && x.version === 1);
  const v2 = quotes.find((x) => x.items[0]?.label === "Bathroom pipes replacement" && x.version === 2);
  expect(v1 && v1.status !== "paid", `the first version is not payable (${v1?.status})`);
  await refused(post(`/quotes/${v1._id}/accept`, { provider: "mock" }), [400, 409]);
  await refused(post(`/quotes/${v2._id}/accept`, { provider: "mock" }), [400, 409]);
  await refused(post(`/quotes/${v2._id}/counter`, { price: 40000, message: "Encore moins ?" }), [400, 409]);
  const after = (await api("/quotes")).find((x) => x._id === v2._id);
  expect(after.status === "paid" && after.orderId === v2.orderId, "the paid quote keeps its one order");
});

await browser.close();
console.log(`Booking e2e against ${BASE}\n${results.join("\n")}`);
if (errors.length) {
  console.log(errors.join("\n"));
  process.exitCode = 1;
}
