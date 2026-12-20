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
    const preview = page.locator(".reel-center");
    await page.waitForFunction(() => document.querySelector(".reel-center").currentTime > 0);
    const reelToggle = page.locator(".reel-toggle");
    await reelToggle.press("Enter");
    await page.waitForFunction(() => document.querySelector(".reel-center").paused);
    await reelToggle.press("Enter");
    await page.waitForFunction(() => !document.querySelector(".reel-center").paused);
    assert.ok(!await page.locator(".film-content video").getAttribute("src"), "full film waits for a request");
    await opener.click();
    const dialog = page.locator(".story dialog");
    await dialog.waitFor();
    const film = dialog.locator("video");
    await page.waitForFunction(() => {
      const v = document.querySelector(".film-content video");
      return !v.paused && v.currentTime > .1 && v.videoWidth > 0 && v.duration > 27;
    });
    assert.ok(await preview.evaluate(v => v.paused));
    assert.ok(await film.evaluate(v => !v.muted && v.volume > 0));
    const captions = dialog.locator("select");
    assert.equal(await captions.inputValue(), locale);
    // Check every track and inspect the active cue at the planning scene.
    for (const language of [locale, "ar", "fr", "en"]) {
      await captions.selectOption(language);
      await page.waitForFunction(code => {
        const tracks = [...document.querySelector(".film-content video").textTracks];
        return tracks.filter(t => t.mode === "showing").length === 1 &&
          tracks.find(t => t.language === code && t.mode === "showing")?.cues?.length === 9;
      }, language);
    }
    await film.evaluate(v => { v.pause(); v.currentTime = 11.6; });
    await page.waitForFunction(() => {
      const v = document.querySelector(".film-content video");
      return !v.seeking && v.paused && v.textTracks[0].activeCues[0]?.text.includes("planning agent");
    });
    await film.evaluate(v => v.play());
    await page.waitForFunction(() => document.querySelector(".film-content video").currentTime > 12);
    await page.keyboard.press("Escape");
    await dialog.waitFor({state:"hidden"});
    assert.ok(await opener.evaluate(el => el === document.activeElement));
    await page.waitForFunction(() => document.querySelector(".film-content video").paused);
    await opener.press("Enter");
    await page.waitForFunction(() => {
      const v = document.querySelector(".film-content video");
      return v.currentTime > 0 && v.currentTime < 5 && !v.paused;
    });
    await dialog.locator(".film-head button").click();
    await dialog.waitFor({state:"hidden"});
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
