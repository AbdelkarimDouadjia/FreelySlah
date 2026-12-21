// Answers the site's confirmations and notes the way a person would.
// The app asks through its own modal <dialog class="fs-dialog"> (askConfirm / askText / notice),
// not window.confirm or window.prompt, so Playwright's "dialog" event never sees those questions.
// answer(message) returns the text to type into a note; confirmations are accepted.
// Native dialogs, should any remain, get the same answer.
// Calling it again on the same page replaces the answer: one watcher runs per page.
const answers = new WeakMap();

export function answerDialogs(page, answer = () => "") {
  const started = answers.has(page);
  answers.set(page, answer);
  page.removeAllListeners("dialog");
  page.on("dialog", (d) => d.accept(answers.get(page)(d.message()) ?? ""));
  if (started) return;

  const open = page.locator("dialog.fs-dialog[open]:not(.is-closing)");
  const pause = (ms) => new Promise((r) => setTimeout(r, ms));
  (async () => {
    while (!page.isClosed()) {
      try {
        if (await open.count()) {
          const message = (await open.locator("p").first().textContent()) ?? "";
          // asked for every question, as the native handler was, so answer queues stay in step
          const text = answers.get(page)(message) ?? "";
          const note = open.locator("textarea");
          if (await note.count()) {
            await note.fill(text);
            // a required note cannot stay empty: write a neutral one
            if (!text && (await open.locator('button[type="submit"]').isDisabled())) await note.fill("Checked during the browser test");
          }
          await open.locator('button[type="submit"]').click({ timeout: 3000 });
          // wait for this question to close before looking for the next one
          await open.waitFor({ state: "detached", timeout: 3000 }).catch(() => {});
        }
      } catch {
        // the page navigated or closed mid-answer: look again
      }
      await pause(120);
    }
  })();
}
