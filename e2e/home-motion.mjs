// Read-only checks. Run with BASE_URL pointing at a local FreelySlah build.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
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
    // Manual pause survives a full scroll out and back in.
    await page.locator(".gl").evaluate(el => el.scrollIntoView({behavior:"instant"}));
    await page.waitForTimeout(170);
    await toggle.scrollIntoViewIfNeeded();
    await page.waitForTimeout(170);
    assert.equal(await scale(), paused);
    await toggle.press("Enter");
    await page.waitForFunction(value => getComputedStyle(document.querySelector(".wd-progress i")).transform !== value, paused);

    await page.emulateMedia({ reducedMotion: "reduce" });
    await toggle.waitFor({ state: "hidden" });
    const firstPhoto = page.locator(".wd-strip button").first();
    await firstPhoto.press("Enter");
    const gallery = page.locator(".wd-proof");
    await gallery.waitFor();
    assert.match(await gallery.locator("img").getAttribute("src"), /fitting\.webp/);
    await page.keyboard.press(locale === "ar" ? "ArrowLeft" : "ArrowRight");
    assert.match(await gallery.locator("img").getAttribute("src"), /red\.webp/);
    await gallery.locator(".proof-rail button").last().click();
    assert.match(await gallery.locator("img").getAttribute("src"), /set\.webp/);
    await page.keyboard.press("Escape");
    await gallery.waitFor({ state:"hidden" });
    assert.ok(await firstPhoto.evaluate(el => el === document.activeElement));
    await page.locator(".wd-actions button").last().click();
    const note = page.locator("#wd-note");
    assert.ok(await page.locator(".wd-confirm").isDisabled());
    await note.fill("Revise frame 2");
    await page.locator(".wd-confirm").click();
    assert.equal(await page.locator(".wd-result blockquote").textContent(),"Revise frame 2");
    await page.locator(".wd-confirm").click();
    await page.locator(".wd-actions button").first().click();
    assert.ok(await page.locator(".wd-result [role=status]").isVisible());
    assert.equal(await page.locator(".wd-result blockquote").count(),0);

    const modes = page.locator(".ps-modes [role=radio]");
    await page.locator("#studio-idea").fill("???");
    assert.equal(await page.locator(".ps-save").count(),0);
    await page.locator(".ps-examples button").last().click();
    await modes.first().click();
    await modes.first().press(locale === "ar" ? "ArrowLeft" : "ArrowRight");
    assert.equal(await modes.nth(1).getAttribute("aria-checked"),"true");
    assert.equal(await page.locator(".ps-card.is-human").count(),3);
    assert.equal(await page.locator(".ps-card.is-agent").count(),1);
    const [download] = await Promise.all([page.waitForEvent("download"),page.locator(".ps-save").click()]);
    assert.equal(download.suggestedFilename(), "FreelySlah-home.txt");
    const outline = await readFile(await download.path(), "utf8");
    assert.ok(outline.includes(await page.locator("#studio-idea").inputValue()));
    for (const role of await page.locator(".ps-name").allTextContents()) assert.ok(outline.includes(role));
    await download.delete();

    const index = page.locator(".book-index button");
    await index.nth(2).press("Enter");
    assert.equal(await index.nth(2).getAttribute("aria-current"), "step");
    await page.locator(".book-actions button").last().press("Enter");
    assert.equal(await index.last().getAttribute("aria-current"), "step");
    assert.ok(await page.locator(".book-actions button").last().isDisabled());

    const slider = page.locator("#meeting-offset");
    const time = page.locator(".gl-art time");
    await page.locator(".gl-facts button").last().click();
    assert.equal(await page.locator(".gl-facts button").last().getAttribute("aria-pressed"), "true");
    const before = Date.parse(await time.getAttribute("datetime"));
    await slider.press("End");
    const after = Date.parse(await time.getAttribute("datetime"));
    assert.ok(Math.abs((after - before) - 86400000) <= 60000);
    await page.locator(".gl-time-header button").click();
    assert.equal(await slider.inputValue(),"0");
    assert.ok(await page.locator(".gl-time-header button").isDisabled());
    await page.locator(".closing-sign button").click();
    await page.waitForFunction(() => scrollY === 0 && document.activeElement.matches(".studio-brand"));
    assert.deepEqual(errors, []);
    console.log("Home, motion and keyboard passed", locale, width);
    await page.close();
  }
} finally {
  await browser.close();
}
