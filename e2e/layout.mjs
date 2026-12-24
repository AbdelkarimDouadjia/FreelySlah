// Checks every main page for three mistakes that are easy to make and easy to miss: a page wider than the screen,
// a control that sits under something else at the end of the page, and a title in the colour of its background
// (axe only marks that last one as "to review", so it never fails a build).
// French on the smallest phone (its words are the longest) and English on a laptop. Needs seeded demo data.
//   BASE_URL=http://localhost:5173 node e2e/layout.mjs
import { createRequire } from "node:module";

const { chromium } = createRequire(import.meta.url)("playwright");
const BASE = (process.env.BASE_URL || "http://localhost:5173").replace(/\/$/, "");

const VISITOR = ["/", "/services", "/findservice", "/findproduct", "/findjob", "/findtalent", "/supervisors", "/agents", "/news",
  "/login", "/signup", "/help", "/contactus", "/aboutus", "/privacy", "/terms", "/shopcart", "/become-seller", "/forgot-password"];
const MEMBER = ["/homefreelancer", "/orders", "/message", "/notifications", "/saved", "/wallet", "/manageservices", "/manageprojects",
  "/manageproducts", "/proposals", "/appointments", "/createservice", "/createproject", "/createproduct",
  "/settings/contact-info", "/settings/profile", "/settings/profile-settings", "/settings/password-security", "/settings/notifications",
  "/settings/billing-payments", "/settings/get-paid", "/settings/availability", "/settings/supervisor", "/settings/credentials"];

/** Runs in the page: how much wider than the screen it is, and which controls cannot be pressed. */
const inspect = () => {
  const covered = [];
  for (const control of document.querySelectorAll("main :is(button, a[href], input, select, textarea), footer :is(a[href], button)")) {
    const style = getComputedStyle(control);
    const box = control.getBoundingClientRect();
    if (control.disabled || style.visibility === "hidden" || style.opacity === "0" || style.pointerEvents === "none") continue;
    if (box.width < 8 || box.height < 8) continue; // file inputs and the like, shown through their label
    const x = box.x + box.width / 2;
    const y = box.y + box.height / 2;
    if (x < 0 || y < 0 || x > innerWidth || y > innerHeight) continue;
    const top = document.elementFromPoint(x, y);
    if (!top || control.contains(top) || top.contains(control) || top.closest("label")?.contains(control)) continue;
    if (top.closest(".market-header, .site-mobile")) continue; // scrolled under the top bar: scroll back and it is free
    covered.push(`"${(control.getAttribute("aria-label") || control.textContent || control.name || control.tagName).trim().slice(0, 40)}"`);
  }
  // a title on a plain background, compared with the nearest one behind it
  const paint = document.createElement("canvas").getContext("2d", { willReadFrequently: true });
  const rgba = (color) => {
    paint.clearRect(0, 0, 1, 1);
    paint.fillStyle = color;
    paint.fillRect(0, 0, 1, 1);
    return [...paint.getImageData(0, 0, 1, 1).data];
  };
  const unreadable = [];
  for (const title of document.querySelectorAll("main :is(h1, h2, h3)")) {
    if (!title.textContent.trim() || title.closest(".sr-only") || !title.getClientRects().length) continue;
    const ink = rgba(getComputedStyle(title).color);
    for (let behind = title; behind; behind = behind.parentElement) {
      const style = getComputedStyle(behind);
      if (style.backgroundImage !== "none") break; // on a picture: not something to compute
      const back = rgba(style.backgroundColor);
      if (back[3] < 250) continue;
      if (Math.max(...[0, 1, 2].map((i) => Math.abs(ink[i] - back[i]))) < 40) unreadable.push(`"${title.textContent.trim().slice(0, 40)}"`);
      break;
    }
  }
  return { wider: document.documentElement.scrollWidth - innerWidth, covered, unreadable };
};

const browser = await chromium.launch();
const problems = [];
let checked = 0;

for (const { lang, viewport } of [{ lang: "fr", viewport: { width: 360, height: 640 } }, { lang: "en", viewport: { width: 1280, height: 720 } }]) {
  for (const member of [false, true]) {
    const context = await browser.newContext({ viewport, reducedMotion: "reduce" });
    await context.addInitScript((code) => localStorage.setItem("lang", code), lang);
    const page = await context.newPage();
    page.setDefaultTimeout(15000);
    let where = "/login";
    page.on("pageerror", (e) => problems.push(`${lang} ${where}: script error: ${e.message}`));
    if (member) {
      await page.goto(`${BASE}/login`);
      await page.locator('input[name="email"]').fill("ahmed@demo.freelyslah.com");
      await page.locator('input[name="password"]').fill("password123");
      await page.locator('button[type="submit"]').click();
      await page.waitForURL((u) => !u.pathname.startsWith("/login"));
    }
    const paths = member ? [...MEMBER] : [...VISITOR];
    if (!member) {
      // one page of each kind that has an address of its own; a shop is reached from its product
      for (const [list, link] of [["/findservice", "/service/"], ["/findproduct", "/product/"], ["/findjob", "/project/"], ["/findtalent", "/profile/"]]) {
        await page.goto(BASE + list);
        paths.push(new URL(await page.locator(`main a[href^="${link}"]`).first().getAttribute("href"), BASE).pathname);
      }
      await page.goto(BASE + paths.find((path) => path.startsWith("/product/")));
      paths.push(await page.locator('main a[href^="/store/"]').first().getAttribute("href"));
    }
    for (const path of paths) {
      where = path;
      await page.goto(BASE + path);
      await page.locator("main").first().waitFor();
      await page.waitForTimeout(700);
      const at = new URL(page.url()).pathname;
      if (await page.locator('main [role="alert"]:visible').count()) problems.push(`${lang} ${path}: shows an error`);
      if (at !== path) problems.push(`${lang} ${path}: opened ${at} instead`);
      await page.evaluate(() => scrollTo(0, document.body.scrollHeight));
      await page.waitForTimeout(400);
      const { wider, covered, unreadable } = await page.evaluate(inspect);
      if (wider > 1) problems.push(`${lang} ${path}: ${wider} px wider than a ${viewport.width} px screen`);
      if (covered.length) problems.push(`${lang} ${path}: covered: ${covered.join(", ")}`);
      if (unreadable.length) problems.push(`${lang} ${path}: title in the colour of its background: ${unreadable.join(", ")}`);
      checked += 1;
    }
    await context.close();
  }
}

await browser.close();
for (const p of problems) console.log(`  FAIL ${p}`);
console.log(problems.length ? `Layout: ${problems.length} problem(s) on ${checked} pages` : `  ok   ${checked} pages fit the screen, with readable titles and nothing over their controls`);
process.exitCode = problems.length ? 1 : 0;
