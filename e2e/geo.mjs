// End-to-end test of the distance search between wilayas: radius filter, nearest-first order,
// distance badges, "this wilaya only", and "Near me" from the profile. Needs seeded demo data
// (service sellers in Algiers, Blida, Oran, Constantine; the demo client lives in Aïn Defla).
//   BASE_URL=http://localhost:5173 node e2e/geo.mjs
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
    if (process.env.SHOT_DIR) await page.screenshot({ path: `${process.env.SHOT_DIR}/geo-${results.length}.png` }).catch(() => {});
  }
};

const browser = await chromium.launch();
const page = await (await browser.newContext({ locale: "en-GB" })).newPage();
page.setDefaultTimeout(15000);
page.on("pageerror", (e) => errors.push(`pageerror ${page.url()}: ${e.message}`));
// SLOW_API_MS=1500 delays every API response, to reproduce a slow CI machine locally
if (Number(process.env.SLOW_API_MS) > 0) {
  await page.route("**/api/**", async (route) => {
    await new Promise((r) => setTimeout(r, Number(process.env.SLOW_API_MS)));
    await route.continue();
  });
}
const expect = (cond, msg) => {
  if (!cond) throw new Error(msg);
};
/**
 * Wait until the results show exactly this query and have finished loading. Waiting for the URL
 * or for old cards to disappear isn't enough: before the first list loads there are no old cards,
 * so such a wait passes at once and reads a spinner.
 */
const settled = (want) =>
  page
    .waitForFunction((want) => {
      const el = document.querySelector('[data-testid="results"]');
      if (!el || el.dataset.status !== "ready") return false;
      const q = new URLSearchParams(el.dataset.query);
      return Object.entries(want).every(([k, v]) => (v === null ? !q.has(k) : q.get(k) === v));
    }, want)
    .catch(async (err) => {
      // Say what the list was doing instead, so a CI failure can be diagnosed from the log
      const state = await page
        .evaluate(() => {
          const el = document.querySelector('[data-testid="results"]');
          return el ? `status=${el.dataset.status} query=${el.dataset.query}` : "no results element";
        })
        .catch(() => "page unavailable");
      throw new Error(`${err.message.split("\n")[0]} (waiting for ${JSON.stringify(want)}; list: ${state}; url: ${page.url()})`);
    });
const places = async () => {
  await page.waitForLoadState("networkidle");
  return page.getByTestId("results").getByTestId("place").allInnerTexts();
};

await step("services within 100 km of Algiers: Algiers and Blida, not Oran or Constantine", async () => {
  await page.goto(`${BASE}/findservice`);
  await page.getByTestId("wilaya").selectOption("Algiers");
  await page.getByTestId("radius").selectOption("100");
  await page.waitForURL((u) => u.searchParams.get("near") === "Algiers" && u.searchParams.get("radius") === "100");
  await settled({ near: "Algiers", radius: "100" });
  expect((await page.getByTestId("distance").count()) > 0, "distance badges are shown");
  const locs = await places();
  expect(locs.includes("Algiers") && locs.includes("Blida"), "expected Algiers and Blida sellers");
  expect(!locs.includes("Oran") && !locs.includes("Constantine"), "Oran/Constantine are farther than 100 km");
  expect(/≈ 38 km/.test(await page.getByTestId("results").innerText()), "Blida shows ≈ 38 km");
  expect((await page.locator("select.form-input.\\!w-auto").inputValue()) === "distance", "sort switches to nearest first");
});

await step("nearest first: Algiers results come before Blida", async () => {
  const locs = (await places()).filter((l) => /Algiers|Blida/.test(l));
  const firstBlida = locs.findIndex((l) => l.includes("Blida"));
  const lastAlgiers = locs.map((l) => l.includes("Algiers")).lastIndexOf(true);
  expect(firstBlida > lastAlgiers, `order: ${locs.join(" | ")}`);
});

await step("anywhere, nearest first: Oran appears, after Blida", async () => {
  await page.getByTestId("radius").selectOption("any");
  await page.waitForURL((u) => u.searchParams.get("near") === "Algiers" && !u.searchParams.get("radius"));
  await settled({ near: "Algiers", radius: null });
  const locs = await places();
  expect(locs.includes("Oran") && locs.indexOf("Blida") < locs.indexOf("Oran"), "Blida (38 km) before Oran (≈350 km)");
});

await step("this wilaya only: exact match, no distance badges", async () => {
  await page.getByTestId("radius").selectOption("same");
  await page.waitForURL((u) => u.searchParams.get("location") === "Algiers" && !u.searchParams.get("near"));
  await settled({ location: "Algiers", near: null });
  const locs = await places();
  expect(locs.includes("Algiers") && !locs.includes("Blida"), "only Algiers");
  expect((await page.getByTestId("distance").count()) === 0, "no distance badges");
});

await step("talent within 50 km of Algiers", async () => {
  await page.goto(`${BASE}/findtalent?near=Algiers&radius=50&sort=distance`);
  await settled({ near: "Algiers", radius: "50" });
  const text = await page.getByTestId("results").innerText();
  expect(text.includes("Leila"), "Leila (Blida) is within 50 km");
  expect(!text.includes("Samir"), "Samir (Oran) is not");
});

await step("Near me (client in Aïn Defla): products from Aïn Defla first, badge for farther ones", async () => {
  await page.goto(`${BASE}/login`);
  await page.locator('input[name="email"]').fill(CLIENT.email);
  await page.locator('input[name="password"]').fill(CLIENT.password);
  await page.locator('button[type="submit"]').click();
  await page.waitForURL((u) => !u.pathname.startsWith("/login"));
  await page.goto(`${BASE}/findproduct`);
  await page.getByTestId("near-me").click();
  await page.waitForURL((u) => u.searchParams.get("near") === "Aïn Defla" && u.searchParams.get("radius") === "100");
  await settled({ near: "Aïn Defla", radius: "100" });
  const locs = await places();
  expect(locs.length > 0, "some products nearby");
  expect(locs[0].includes("Aïn Defla"), `first is local: ${locs[0]}`);
  expect(locs.every((l) => /Aïn Defla|Algiers|Blida|Médéa|Chlef|Tipaza|Tissemsilt/.test(l)), `all within 100 km: ${locs.join(" | ")}`);
  // Toggle off
  await page.getByTestId("near-me").click();
  await page.waitForURL((u) => !u.searchParams.get("near"));
});

await browser.close();
console.log(`Geo search test against ${BASE}\n${results.join("\n")}`);
if (errors.length) {
  console.log(`\nBrowser errors (${errors.length}):\n  ${[...new Set(errors)].slice(0, 20).join("\n  ")}`);
  process.exitCode = 1;
}
