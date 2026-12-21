// Acceptance scenario: one continuous story that follows the money from search to payout.
//
//   A pastry shop owner in Aïn Defla, using the site in French, looks for a local professional,
//   then hires a freelance writer (Leila, Blida) for the texts of her website. Leila applies, is
//   hired with a test payment held in escrow, delivers; the client accepts and leaves a review.
//   Leila is credited exactly the price minus the platform commission, asks for a withdrawal to
//   her CCP account, an admin marks it paid, and the books reconcile.
//
// Needs seeded demo data and test payments; the admin steps need ADMIN_EMAIL and ADMIN_PASSWORD.
//   BASE_URL=http://localhost:5173 ADMIN_EMAIL=... ADMIN_PASSWORD=... node e2e/acceptance.mjs
import { createRequire } from "node:module";
import { answerDialogs } from "./dialogs.mjs";

const { chromium } = createRequire(import.meta.url)("playwright");
const BASE = (process.env.BASE_URL || "http://localhost:5173").replace(/\/$/, "");
const API = (process.env.API_URL || `${BASE}/api`).replace(/\/$/, "");
const CLIENT = { email: "client@demo.freelyslah.com", password: "password123" };
const WRITER = { email: "leila@demo.freelyslah.com", password: "password123" };
const ADMIN = { email: process.env.ADMIN_EMAIL, password: process.env.ADMIN_PASSWORD };
const FEE_PERCENT = Number(process.env.PLATFORM_FEE_PERCENT || 10);
const PRICE = 30000;
const EARNING = PRICE - Math.round((PRICE * FEE_PERCENT) / 100);
const TITLE = `Textes du site de ma pâtisserie ${Date.now().toString(36)}`;

const results = [];
const errors = [];
const step = async (name, fn) => {
  const t0 = Date.now();
  try {
    await fn();
    results.push(`  ok   ${name} (${Date.now() - t0} ms)`);
  } catch (e) {
    results.push(`  FAIL ${name}: ${e.message.split("\n")[0]}`);
    process.exitCode = 1;
    if (process.env.SHOT_DIR) {
      const pages = browser.contexts().flatMap((c) => c.pages());
      await Promise.all(pages.map((p, i) => p.screenshot({ path: `${process.env.SHOT_DIR}/acceptance-${results.length}-${i}.png` }).catch(() => {})));
    }
  }
};
const expect = (cond, msg) => {
  if (!cond) throw new Error(msg);
};

const browser = await chromium.launch();
const newPage = async (dialogAnswer = "") => {
  const page = await (await browser.newContext({ locale: "en-GB" })).newPage();
  page.setDefaultTimeout(15000);
  page.on("pageerror", (e) => errors.push(`pageerror ${page.url()}: ${e.message}`));
  answerDialogs(page, () => dialogAnswer);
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
const dismissToasts = async (page) => {
  for (const b of await page.locator(".Toastify__close-button").all()) await b.click({ timeout: 2000 }).catch(() => {});
};

/** Wait until the results show exactly this query and have finished loading (see e2e/geo.mjs). */
const settledOn = (pg, want) =>
  pg.waitForFunction((want) => {
    const el = document.querySelector('[data-testid="results"]');
    if (!el || el.dataset.status !== "ready") return false;
    const q = new URLSearchParams(el.dataset.query);
    return Object.entries(want).every(([k, v]) => (v === null ? !q.has(k) : q.get(k) === v));
  }, want);

const client = await newPage();
const writer = await newPage();
let projectId = "";
let orderId = "";
let balanceBefore = 0;
let ratingsBefore = 0;
let writerId = "";

await step("1. the client switches to French and finds local professionals who come to Aïn Defla", async () => {
  await login(client, CLIENT);
  await client.getByTestId("language").first().selectOption("fr");
  await client.goto(`${BASE}/findservice`);
  await client.getByRole("heading", { name: "Trouver un service" }).waitFor();
  await client.getByRole("combobox").filter({ has: client.locator('option[value="onsite"]') }).selectOption("onsite");
  await client.getByTestId("covers").selectOption("Aïn Defla");
  await settledOn(client, { covers: "Aïn Defla" });
  const text = await client.locator("main").innerText();
  expect(text.includes("karakou") && text.includes("electrical wiring"), "the tailor and the electrician are listed");
  expect(text.indexOf("karakou") < text.indexOf("electrical wiring"), "the tailor in Aïn Defla comes first");
  expect(!text.includes("I will fix leaks"), "the Algiers plumber (60 km) does not reach Aïn Defla (≈110 km)");
  expect(text.includes("Se déplace chez vous") || text.includes("En atelier ou chez vous"), "badges are in French");
});

await step("2. setup: the client posts a 30 000 DA writing project", async () => {
  const project = await api(client, "POST", "/projects", {
    title: TITLE,
    description: "Rédaction des textes du site (accueil, à propos, carte des gâteaux) en français et en arabe, pour une pâtisserie à Aïn Defla.",
    category: "Writing & Translation",
    subCategory: "Content Writing",
    budgetType: "fixed",
    fixedPrice: PRICE,
    location: "Aïn Defla",
  });
  projectId = project._id;
});

await step("3. the writer applies with her price", async () => {
  await login(writer, WRITER);
  const me = await api(writer, "GET", "/auth/me");
  writerId = me._id;
  balanceBefore = (await api(writer, "GET", "/wallet")).balance;
  ratingsBefore = (await api(writer, "GET", `/users/${writerId}`)).ratingCount || 0;
  await writer.goto(`${BASE}/project/${projectId}`);
  await writer.getByLabel("Cover letter").fill("Je rédige en français et en arabe pour des commerces locaux, livraison en une semaine.");
  await writer.getByLabel("Your price (DA)").fill(String(PRICE));
  const [sent] = await Promise.all([
    writer.waitForResponse((r) => r.url().endsWith("/api/proposals") && r.request().method() === "POST"),
    writer.getByRole("button", { name: "Send proposal" }).click(),
  ]);
  expect(sent.ok(), `proposal refused: ${sent.status()}`);
});

await step("4. the client hires her in French and pays into escrow (test payment)", async () => {
  await client.goto(`${BASE}/manageprojects/${projectId}`);
  await client.getByRole("button", { name: "Recruter", exact: true }).click();
  await client.getByText("Paiement de test", { exact: true }).click();
  await client.getByRole("button", { name: /^Payer .* et recruter$/ }).click();
  await client.waitForURL(/\/payment\/mock/);
  await client.getByRole("button", { name: "Simuler un paiement réussi" }).click();
  await client.getByText("Paiement réussi !").waitFor();
  const orders = await api(client, "GET", `/orders?role=buyer&projectId=${projectId}`);
  const list = Array.isArray(orders) ? orders : orders.items || orders.orders;
  expect(list.length === 1, `one order, got ${list.length}`);
  orderId = list[0]._id;
  expect(list[0].price === PRICE && list[0].paymentStatus === "held", `held ${list[0].price}, ${list[0].paymentStatus}`);
});

await step("5. the writer delivers", async () => {
  await writer.goto(`${BASE}/orders/${orderId}`);
  await dismissToasts(writer);
  await writer.getByRole("button", { name: "Deliver work" }).click();
  const box = writer.getByPlaceholder("Describe what you are delivering");
  await box.fill("Tous les textes en français et en arabe, prêts à intégrer.");
  await box.locator("..").getByRole("button", { name: "Send", exact: true }).click();
  await writer.getByText("Delivery sent").waitFor();
});

await step("6. the client accepts the delivery and leaves a review, in French", async () => {
  await client.goto(`${BASE}/orders/${orderId}`);
  await dismissToasts(client);
  await client.getByRole("button", { name: "Accepter la livraison" }).click();
  await client.getByText("Commande terminée. Merci !").waitFor();
  await client.getByPlaceholder("Partagez votre expérience avec ce vendeur…").fill("Textes soignés, livrés à temps. Merci Leila !");
  await client.getByRole("button", { name: "Publier l’avis" }).click();
  await client.getByText("Merci pour votre avis !").waitFor();
});

await step(`7. the writer is credited exactly ${EARNING} DA (price minus ${FEE_PERCENT} % commission)`, async () => {
  const wallet = await api(writer, "GET", "/wallet");
  expect(wallet.balance - balanceBefore === EARNING, `credited ${wallet.balance - balanceBefore}`);
  const order = await api(writer, "GET", `/orders/${orderId}`);
  expect(order.paymentStatus === "released" && order.sellerEarning === EARNING && order.platformFee === PRICE - EARNING, JSON.stringify({ s: order.paymentStatus, e: order.sellerEarning, f: order.platformFee }));
  const user = await api(writer, "GET", `/users/${writerId}`);
  expect((user.ratingCount || 0) === ratingsBefore + 1, "the review counts on her profile");
});

await step("8. the writer adds her CCP account and asks for a withdrawal", async () => {
  const wallet = await api(writer, "GET", "/wallet");
  if (!wallet.payoutMethod?.method) {
    await writer.goto(`${BASE}/settings/get-paid`);
    await writer.getByText("CCP (Algérie Poste)").click();
    await writer.locator("label", { hasText: "Account holder name" }).locator("input").fill("Leila Mansouri");
    await writer.locator("label", { hasText: "Account number" }).locator("input").fill("0012345678 90");
    const [saved] = await Promise.all([
      writer.waitForResponse((r) => r.url().endsWith("/api/wallet/payout-method")),
      writer.getByRole("button", { name: "Save payout method" }).click(),
    ]);
    expect(saved.ok(), `payout method refused: ${saved.status()}`);
  }
  await writer.goto(`${BASE}/wallet`);
  await writer.getByPlaceholder("Amount (DA)").fill(String(EARNING));
  const [asked] = await Promise.all([
    writer.waitForResponse((r) => r.url().endsWith("/api/wallet/withdrawals") && r.request().method() === "POST"),
    writer.getByRole("button", { name: "Request withdrawal" }).click(),
  ]);
  expect(asked.ok(), `withdrawal refused: ${asked.status()} ${await asked.text()}`);
  const after = await api(writer, "GET", "/wallet");
  expect(after.balance === balanceBefore, `the amount leaves the available balance (${after.balance} vs ${balanceBefore})`);
});

if (ADMIN.email && ADMIN.password) {
  await step("9. an admin records the transfer as paid", async () => {
    const admin = await newPage(`CCP-${Date.now()}`);
    await login(admin, ADMIN);
    await admin.goto(`${BASE}/admin?tab=withdrawals`);
    const row = admin.locator("tr", { hasText: "Leila" }).filter({ hasText: new RegExp(`${EARNING / 1000}\\D?000`) }).first();
    await row.getByRole("button", { name: "Mark paid" }).click();
    await admin.getByText("Marked as paid").waitFor();
    await writer.goto(`${BASE}/wallet`);
    await writer.getByRole("button", { name: "Withdrawals", exact: true }).click();
    await writer.getByText("Paid", { exact: true }).first().waitFor();
  });

  await step("10. the books reconcile: payments, orders, commission, ledger, withdrawals, balances", async () => {
    const admin = await newPage();
    await login(admin, ADMIN);
    await admin.goto(`${BASE}/admin?tab=reconciliation`);
    await admin.getByText("Everything reconciles").waitFor();
  });
} else {
  results.push("  skip 9–10 admin payout and reconciliation (set ADMIN_EMAIL and ADMIN_PASSWORD)");
}

await client.getByTestId("language").first().selectOption("en").catch(() => {});
await browser.close();
console.log(`Acceptance scenario against ${BASE}\n${results.join("\n")}`);
if (errors.length) {
  console.log(`\nBrowser errors (${errors.length}):\n  ${[...new Set(errors)].slice(0, 20).join("\n  ")}`);
  process.exitCode = 1;
}
