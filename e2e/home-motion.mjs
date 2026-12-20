// Read-only checks. Run with BASE_URL pointing at a local FreelySlah build.
import assert from "node:assert/strict";
import { createRequire } from "node:module";
const { chromium } = createRequire(import.meta.url)("playwright");
const base = process.env.BASE_URL || "http://127.0.0.1:8080";
const browser = await chromium.launch();

try {
  for (const [width, locale] of [[1440, "en"], [768, "fr"], [320, "ar"]]) {
    const page = await browser.newPage({ viewport: { width, height: 900 }, locale, reducedMotion: "no-preference" });
    const errors = [];
    page.on("pageerror", error => errors.push(error.message));
    await page.goto(base + "/#%GG");
    await page.locator(".gx").waitFor();
    await page.evaluate(() => document.fonts.ready);
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), width);
    assert.equal(await page.evaluate(() => document.documentElement.lang.split("-")[0]), locale);
    assert.equal(await page.evaluate(() => getComputedStyle(document.body).direction), locale === "ar" ? "rtl" : "ltr");

    const opener = page.locator(".story-ticket");
    await opener.click();
    const dialog = page.locator(".story dialog");
    await dialog.waitFor();
    const chapters = dialog.locator(".cut-controls button");
    await chapters.nth(2).press("Enter");
    assert.equal(await chapters.nth(2).getAttribute("aria-current"), "step");
    await page.keyboard.press("Escape");
    await dialog.waitFor({state:"hidden"});
    assert.ok(await opener.evaluate(el => el === document.activeElement));
    await page.locator(".fold-agents button").click();
    assert.equal(await page.locator(".fold-agents button").getAttribute("aria-expanded"), "true");
    assert.equal(await page.locator(".fold-people button").getAttribute("aria-expanded"), "false");
    await page.locator(".trust-list button").last().click();
    assert.equal(await page.locator(".trust-list button").last().getAttribute("aria-expanded"), "true");

    const toggle = page.locator(".wd-toggle");
    await toggle.scrollIntoViewIfNeeded();
    const progress = page.locator(".wd-progress i");
    await page.waitForFunction(() => {
      const transform = getComputedStyle(document.querySelector(".wd-progress i")).transform;
      const scale = new DOMMatrix(transform).a;
      return scale > 0 && scale < 1;
    });
    await toggle.press("Enter");
    const scale = () => progress.evaluate(el => getComputedStyle(el).transform);
    const paused = await scale();
    await page.waitForTimeout(300);
    assert.equal(await scale(), paused);
    await toggle.press("Enter");
    await page.waitForFunction(value => getComputedStyle(document.querySelector(".wd-progress i")).transform !== value, paused);

    await page.emulateMedia({ reducedMotion: "reduce" });
    await toggle.waitFor({ state: "hidden" });
    await page.locator(".closing-sign button").click();
    await page.waitForFunction(() => scrollY === 0 && document.activeElement.matches(".studio-brand"));
    assert.deepEqual(errors, []);
    console.log("Home, motion and keyboard passed", locale, width);
    await page.close();
  }
} finally {
  await browser.close();
}
