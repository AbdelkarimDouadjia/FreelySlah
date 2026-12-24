// End-to-end test of the shop with product variants and parcel tracking. The store adds two
// variants (own stock, one with its own price) to a product; the client must pick a variant,
// puts two variants in the cart and pays cash on delivery; the store ships with a tracking number,
// the delivery fails and the parcel goes back: the order is cancelled and each variant gets its
// stock back. Then a prepaid order of two units is shipped and delivered; the client returns one
// (accepted, sent back, received: restocked and refunded) and confirms the rest.
// Needs seeded demo data.
//   BASE_URL=http://localhost:5173 node e2e/shop.mjs
import { createRequire } from "node:module";
import { answerDialogs } from "./dialogs.mjs";

const { chromium } = createRequire(import.meta.url)("playwright");
const BASE = (process.env.BASE_URL || "http://localhost:5173").replace(/\/$/, "");
const STORE = { email: "ahmed@demo.freelyslah.com", password: "password123" };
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
    if (process.env.SHOT_DIR) await page.screenshot({ path: `${process.env.SHOT_DIR}/shop-${results.length}.png` }).catch(() => {});
  }
};
const expect = (cond, msg) => {
  if (!cond) throw new Error(msg);
};

const browser = await chromium.launch();
const as = async (who) => {
  page = await (await browser.newContext({ locale: "en-GB" })).newPage();
  page.setDefaultTimeout(15000);
  page.on("pageerror", (e) => errors.push(`pageerror ${page.url()}: ${e.message}`));
  answerDialogs(page);
  await page.goto(`${BASE}/login`);
  await page.locator('input[name="email"]').fill(who.email);
  await page.locator('input[name="password"]').fill(who.password);
  await page.locator('button[type="submit"]').click();
  await page.waitForURL((u) => !u.pathname.startsWith("/login"));
  return page;
};
const api = (path, opts) => page.evaluate(async ([p, o]) => (await fetch(`/api${p}`, { credentials: "include", ...o })).json(), [path, opts]);
const product = (id) => api(`/products/single/${id}`);
// POST through the API, for the negative checks: returns the status and the body
const post = (path, body) =>
  page.evaluate(
    async ([p, b]) => {
      const r = await fetch(`/api${p}`, { method: "POST", credentials: "include", headers: { "Content-Type": "application/json" }, body: JSON.stringify(b || {}) });
      return { status: r.status, body: await r.json().catch(() => ({})) };
    },
    [path, body]
  );
const refused = async (res, statuses) => {
  const { status, body } = await res;
  expect(statuses.includes(status), `expected ${statuses.join("/")}, got ${status} ${JSON.stringify(body).slice(0, 160)}`);
};
const ADDRESS = { fullName: "Client Demo", phone: "0550 12 34 56", address: "Cité 5 Juillet, bâtiment 12", city: "Bab Ezzouar", state: "Algiers" };
const stockOf = (p) => Object.fromEntries(p.variants.map((v) => [v.label, v.stock]));

let productId = "";
let basePrice = 0;
let codOrderId = "";

// the product's own buy box (the seller's other products have cart buttons too)
const buyBox = () => page.locator("aside").filter({ has: page.locator("h1") });
const pickVariant = async (label) => {
  const select = page.getByLabel("Variant", { exact: true }); // other products have a "Choose a variant" button
  await select.locator("option", { hasText: label }).first().waitFor({ state: "attached" });
  await select.selectOption(await select.locator("option", { hasText: label }).first().getAttribute("value"));
};
const fillCheckout = async () => {
  await page.getByLabel("Full name").fill("Client Demo");
  await page.getByLabel("Phone").fill("0550 12 34 56");
  await page.getByLabel("Wilaya").selectOption("Algiers");
  await page.getByLabel("City / commune").fill("Bab Ezzouar");
  await page.getByLabel("Street address").fill("Cité 5 Juillet, bâtiment 12");
};

const updateParcel = async (status, extra = {}) => {
  const box = page.getByTestId("shipment");
  const steps = box.locator("ol > li");
  const before = await steps.count();
  await box.getByLabel("New status").selectOption({ label: status });
  if (extra.carrier) await box.getByPlaceholder("Carrier (e.g. Yalidine)").fill(extra.carrier);
  if (extra.tracking) await box.getByPlaceholder("Tracking number").fill(extra.tracking);
  if (extra.note) await box.getByPlaceholder("Note for the buyer (optional)").fill(extra.note);
  await box.getByRole("button", { name: "Update" }).click();
  // the new step shows in the timeline once saved (a toast from the last update may still be up)
  await steps.nth(before).waitFor();
  await steps.nth(before).getByText(status, { exact: true }).waitFor();
};

await as(STORE);
await step("the store adds two variants with their own stock (one with its own price)", async () => {
  const me = await api("/auth/me");
  const list = await api(`/products?userId=${me._id || me.user?._id}&limit=5`);
  const items = list.items || list;
  const p = items.find((x) => !x.variants?.length) || items[0];
  expect(p, "the store has a product (seed)");
  productId = p._id;
  basePrice = p.price;
  await page.goto(`${BASE}/updateproduct/${productId}`);
  const add = page.getByRole("button", { name: "+ Add a variant" });
  await add.click();
  await add.click();
  const rows = page.getByTestId("variant-row");
  await rows.nth(0).getByLabel("Name").fill("Red / M");
  await rows.nth(0).getByLabel("Stock").fill("3");
  await rows.nth(1).getByLabel("Name").fill("Blue / L");
  await rows.nth(1).getByLabel("Price (DA)").fill(String(basePrice + 500));
  await rows.nth(1).getByLabel("Stock").fill("2");
  await page.getByRole("button", { name: "Save changes" }).click();
  await page.waitForURL(`**/product/${productId}`);
  const saved = await product(productId);
  expect(saved.stock === 5, `stock is the variants' sum (got ${saved.stock})`);
  expect(JSON.stringify(stockOf(saved)) === JSON.stringify({ "Red / M": 3, "Blue / L": 2 }), JSON.stringify(stockOf(saved)));
});

await as(CLIENT);
await step("the client must choose a variant, and sees its own price", async () => {
  await page.goto(`${BASE}/product/${productId}`);
  const addBtn = buyBox().getByRole("button", { name: "Add to cart" });
  await addBtn.waitFor();
  expect(await addBtn.isDisabled(), "Add to cart waits for a variant");
  await pickVariant("Blue / L");
  const shown = (await page.locator("p.text-3xl").first().textContent()).replace(/\D/g, "");
  expect(shown === String(basePrice + 500), `the variant's price is shown (got ${shown})`);
  expect(!(await addBtn.isDisabled()), "a variant is chosen");
  await buyBox().getByRole("button", { name: "+" }).click();
  await addBtn.click();
  await pickVariant("Red / M");
  await addBtn.click();
  await page.goto(`${BASE}/shopcart`);
  await page.getByText("Blue / L").waitFor();
  await page.getByText("Red / M").waitFor();
});

await step("negative (API): no order without a variant, nor for more than a variant's stock", async () => {
  const before = stockOf(await product(productId));
  const blue = (await product(productId)).variants.find((v) => v.label === "Blue / L");
  await refused(post("/orders/checkout", { type: "product", items: [{ productId, qty: 1 }], shippingAddress: ADDRESS, provider: "cod" }), [400]);
  await refused(post("/orders/checkout", { type: "product", items: [{ productId, variantId: blue._id, qty: blue.stock + 1 }], shippingAddress: ADDRESS, provider: "cod" }), [400, 409]);
  expect(JSON.stringify(stockOf(await product(productId))) === JSON.stringify(before), "stock untouched by the refused orders");
});

await step("the client pays cash on delivery; each variant's stock is reserved", async () => {
  await page.goto(`${BASE}/shopcheckout`);
  await fillCheckout();
  await page.getByText("Cash on delivery", { exact: true }).click();
  await page.getByRole("button", { name: "Place order" }).click();
  await page.waitForURL((u) => !u.pathname.startsWith("/shopcheckout"));
  const orders = await api("/orders?role=buyer&type=product");
  const o = orders.find((x) => x.items.some((i) => i.productId === productId) && x.paymentStatus === "cod_pending");
  expect(o, "a COD order exists");
  codOrderId = o._id;
  const labels = o.items.map((i) => `${i.variantLabel}×${i.qty}`).sort().join(",");
  expect(labels === "Blue / L×2,Red / M×1", labels);
  expect(o.items.find((i) => i.variantLabel === "Blue / L").price === basePrice + 500, "Blue / L is charged its own price");
  expect(JSON.stringify(stockOf(await product(productId))) === JSON.stringify({ "Red / M": 2, "Blue / L": 0 }), "stock reserved per variant");
});

await as(STORE);
await step("the store ships with a carrier and a tracking number", async () => {
  await page.goto(`${BASE}/orders/${codOrderId}`);
  await updateParcel("Shipped", { carrier: "Yalidine", tracking: "YAL-778899", note: "Left the shop this morning" });
  await page.getByTestId("shipment").getByText("YAL-778899").waitFor();
  const o = await api(`/orders/${codOrderId}`);
  expect(o.status === "delivered" && o.shipment.status === "shipped", `${o.status} / ${o.shipment.status}`);
});

await step("the delivery fails and the parcel goes back: the COD order is cancelled and the stock returns", async () => {
  await updateParcel("Delivery failed", { note: "Nobody at home" });
  await updateParcel("Returned to the seller");
  const o = await api(`/orders/${codOrderId}`);
  expect(o.status === "cancelled", `order is ${o.status}`);
  expect(o.shipment.events.map((e) => e.status).join(">") === "shipped>delivery_failed>returned_to_sender", o.shipment.events.map((e) => e.status).join(">"));
  expect(JSON.stringify(stockOf(await product(productId))) === JSON.stringify({ "Red / M": 3, "Blue / L": 2 }), JSON.stringify(stockOf(await product(productId))));
});

let paidOrderId = "";
await as(CLIENT);
await step("the client buys two of a variant with a test payment", async () => {
  await page.goto(`${BASE}/product/${productId}`);
  await pickVariant("Red / M");
  await buyBox().getByRole("button", { name: "+" }).click();
  await buyBox().getByRole("button", { name: "Buy now" }).click();
  await page.waitForURL("**/shopcart");
  await page.goto(`${BASE}/shopcheckout`);
  await fillCheckout();
  await page.getByText("Test payment", { exact: true }).click();
  await page.getByRole("button", { name: /^Pay / }).click();
  await page.getByRole("button", { name: "Simulate successful payment" }).click();
  await page.getByText("Payment successful!").waitFor();
  const orders = await api("/orders?role=buyer&type=product");
  const o = orders.find((x) => x.items.some((i) => i.productId === productId) && x.paymentStatus === "held");
  expect(o, "a paid order is held in escrow");
  paidOrderId = o._id;
});

await as(STORE);
await step("the store prepares, ships and delivers the parcel", async () => {
  await page.goto(`${BASE}/orders/${paidOrderId}`);
  await updateParcel("Preparing");
  await updateParcel("Shipped", { carrier: "ZR Express", tracking: "ZR-1001" });
  await updateParcel("Out for delivery");
  await updateParcel("Delivered");
  await page.getByTestId("shipment").getByText("Delivered").first().waitFor();
  expect(!(await page.getByLabel("New status").count()), "delivered is final: no more updates");
});

let unitPrice = 0;
await as(CLIENT);
await step("negative (API): the client can't update the parcel or return more than they bought", async () => {
  await refused(post(`/orders/${paidOrderId}/shipment`, { status: "returned_to_sender" }), [403, 404]);
  await refused(post(`/orders/${paidOrderId}/return`, { items: [{ index: 0, qty: 3 }], reason: "Trois articles ?" }), [400]);
  expect(!(await api(`/orders/${paidOrderId}`)).returnRequest?.status, "no return was opened");
});

await step("the client asks to return one of the two", async () => {
  await page.goto(`${BASE}/orders/${paidOrderId}`);
  const box = page.getByTestId("returns");
  await box.getByRole("button", { name: "Return items" }).click();
  await box.getByLabel("Quantity to return").first().selectOption("1");
  await box.getByPlaceholder("Why are you returning these items?").fill("The second one has a loose strap");
  await box.getByRole("button", { name: "Ask to return" }).click();
  await box.getByText("Return requested").first().waitFor();
  expect(!(await page.getByRole("button", { name: "I received my order" }).count()), "no confirmation while a return is open");
  const o = await api(`/orders/${paidOrderId}`);
  unitPrice = o.items[0].price;
  expect(o.returnRequest.amount === unitPrice, `refund of one unit (${o.returnRequest.amount})`);
  // negative (API): no confirmation while the return is open, and the client can't approve it
  await refused(post(`/orders/${paidOrderId}/complete`), [400, 409]);
  await refused(post(`/orders/${paidOrderId}/return/approve`, {}), [403, 404]);
});

await as(STORE);
await step("the store accepts the return", async () => {
  await page.goto(`${BASE}/orders/${paidOrderId}`);
  const box = page.getByTestId("returns");
  await box.getByRole("button", { name: "Accept the return" }).click();
  await box.getByText("Return accepted – waiting for the items").waitFor();
});

await as(CLIENT);
await step("the client sends the item back", async () => {
  await page.goto(`${BASE}/orders/${paidOrderId}`);
  const box = page.getByTestId("returns");
  await box.getByPlaceholder("Tracking number (optional)").fill("YAL-RET-55");
  await box.getByRole("button", { name: "I sent the items back" }).click();
  await box.getByText("Items sent back").waitFor();
});

await as(STORE);
await step("the store receives it: back in stock, the client is refunded that unit", async () => {
  await page.goto(`${BASE}/orders/${paidOrderId}`);
  const before = stockOf(await product(productId))["Red / M"];
  const box = page.getByTestId("returns");
  await box.getByRole("button", { name: "I received the items" }).click();
  await box.getByText("Items received – refunded").waitFor();
  const o = await api(`/orders/${paidOrderId}`);
  expect(o.refundedAmount === unitPrice && o.partialRefunds[0].status === "succeeded", JSON.stringify(o.partialRefunds));
  expect(o.platformFee + o.sellerEarning + o.refundedAmount === o.price, "fee split covers what is left");
  expect(stockOf(await product(productId))["Red / M"] === before + 1, "the unit is back in stock");
  // negative (API): receiving the same return twice refunds and restocks once
  await refused(post(`/orders/${paidOrderId}/return/received`, {}), [400, 409]);
  const again = await api(`/orders/${paidOrderId}`);
  expect(again.refundedAmount === unitPrice && stockOf(await product(productId))["Red / M"] === before + 1, "refunded and restocked once");
});

await as(CLIENT);
await step("the client confirms reception; the seller is paid for what was kept", async () => {
  await page.goto(`${BASE}/orders/${paidOrderId}`);
  // Wait for this confirmation request before reading the order again.
  const [completion] = await Promise.all([
    page.waitForResponse(r => r.request().method() === "POST" && new URL(r.url()).pathname === `/api/orders/${paidOrderId}/complete`),
    page.getByRole("button", { name: "I received my order" }).click(),
  ]);
  expect(completion.ok(), `order confirmation returned ${completion.status()}`);
  const confirmed = await completion.json();
  expect(confirmed.status === "completed" && confirmed.paymentStatus === "released", "confirmation must release payment");
  await page.waitForFunction(async (id) => (await (await fetch(`/api/orders/${id}`)).json()).status === "completed", paidOrderId);
  const o = await api(`/orders/${paidOrderId}`);
  expect(o.paymentStatus === "released", `payment ${o.paymentStatus}`);
  expect(o.sellerEarning + o.platformFee === o.price - unitPrice, `earning ${o.sellerEarning} + fee ${o.platformFee} on ${o.price - unitPrice}`);
});

await browser.close();
console.log("Shop: variants, parcel tracking and returns");
console.log(results.join("\n"));
if (errors.length) {
  console.log("Page errors:\n" + errors.join("\n"));
  process.exitCode = 1;
}
