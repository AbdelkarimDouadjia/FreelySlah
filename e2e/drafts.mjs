// What someone writes is never lost: the session ends in the middle of a long form, the page is
// reloaded, or another conversation is opened. It is also never shown to the next person.
//   BASE_URL=http://localhost:5173 node e2e/drafts.mjs
import { createRequire } from "node:module";
import { answerDialogs } from "./dialogs.mjs";

const { chromium } = createRequire(import.meta.url)("playwright");
const BASE = (process.env.BASE_URL || "http://localhost:5173").replace(/\/$/, "");
const PASSWORD = "password123";
const CLIENT = "client@demo.freelyslah.com";
const SELLER = "ahmed@demo.freelyslah.com";
const R = Date.now().toString(36);

const results = [];
const errors = [];
let shown;
const expect = (ok, what) => {
  if (!ok) throw new Error(`expected: ${what}`);
};
const step = async (name, fn) => {
  const t = Date.now();
  try {
    await fn();
    results.push(`  ok   ${name} (${Date.now() - t} ms)`);
  } catch (e) {
    results.push(`  FAIL ${name}: ${e.message.split("\n")[0]}`);
    process.exitCode = 1;
    if (process.env.SHOT_DIR) await shown?.screenshot({ path: `${process.env.SHOT_DIR}/drafts-${results.length}.png` }).catch(() => {});
    results.push(`       at ${shown?.url()}`);
  }
};

const browser = await chromium.launch();
const visit = async (options) => {
  const page = await (await browser.newContext(options)).newPage();
  page.setDefaultTimeout(12000);
  page.on("pageerror", (e) => errors.push(`${page.url()}: ${e.message}`));
  answerDialogs(page);
  return page;
};
/** Fills the sign-in form that is on the screen. */
const signIn = async (page, email) => {
  await page.locator('input[name="email"]').fill(email);
  await page.locator('input[name="password"]').fill(PASSWORD);
  await page.locator('button[type="submit"]').click();
  await page.waitForURL((u) => !u.pathname.startsWith("/login"));
};
const signOut = async (page) => {
  await page.locator("header button[aria-expanded]").filter({ has: page.locator("img") }).click();
  await page.getByRole("button", { name: "Log out" }).first().click();
  await page.waitForURL(/\/login/);
};
/** The session ends on the server's side: the browser finds out at the next request. */
const endSession = (page) => page.context().clearCookies();
const ended = async (page) => {
  await page.waitForURL(/\/login\?next=/);
  await page.getByTestId("session-ended").waitFor();
};
const kept = (page) => page.getByTestId("draft-notice");

const client = await visit();
const seller = await visit();
const title = `Online store for my shop ${R}`;
const brief = `I sell handmade carpets and need an online store with photos, prices and delivery. ${R}`;
const projectTitle = (page) => page.locator("#brief-0 input").first();
const projectText = (page) => page.locator("#brief-0 textarea").first();
let projectId;

shown = client;
await step("a project survives a session that ends at “Publish”", async () => {
  await client.goto(`${BASE}/login`);
  await signIn(client, CLIENT);
  await client.goto(`${BASE}/createproject`);
  await projectTitle(client).fill(title);
  await projectText(client).fill(brief);
  await client.getByPlaceholder("Type a skill and press Enter").fill("React");
  await client.getByPlaceholder("Type a skill and press Enter").press("Enter");
  await client.locator("#brief-2 input[type=number]").first().fill("60000");
  await endSession(client);
  await client.locator('form.brief-flow button.btn-primary:not([type="button"])').last().click();
  await ended(client);
  await signIn(client, CLIENT);
  await client.waitForURL(/\/createproject/);
  await kept(client).waitFor();
  expect((await projectTitle(client).inputValue()) === title, "the title is still there");
  expect((await projectText(client).inputValue()) === brief, "the description is still there");
  expect((await client.locator("#brief-2 input[type=number]").first().inputValue()) === "60000", "the price is still there");
});
await step("it can be published, and the next project starts empty", async () => {
  await client.locator('form.brief-flow button.btn-primary:not([type="button"])').last().click();
  await client.waitForURL(/\/manageprojects\/[a-f0-9]{24}/);
  projectId = client.url().match(/[a-f0-9]{24}/)[0];
  await client.goto(`${BASE}/createproject`);
  await projectTitle(client).waitFor();
  expect((await projectTitle(client).inputValue()) === "", "an empty title");
  expect(!(await kept(client).count()), "no notice");
});
await step("an unsaved edit survives a reload, and can be undone", async () => {
  await client.goto(`${BASE}/updateproject/${projectId}`);
  await projectTitle(client).waitFor();
  expect((await projectText(client).inputValue()) === brief, "the saved description");
  await projectText(client).fill(`${brief} And a blog.`);
  await client.reload();
  await kept(client).waitFor();
  expect((await projectText(client).inputValue()) === `${brief} And a blog.`, "the edit");
  await kept(client).getByRole("button").click();
  expect((await projectText(client).inputValue()) === brief, "the saved description again");
  await client.reload();
  await projectTitle(client).waitFor();
  expect(!(await kept(client).count()), "no notice after undoing");
});
await step("going from an edit to a new project opens an empty form", async () => {
  await client.goto(`${BASE}/updateproject/${projectId}`);
  await projectTitle(client).waitFor();
  await client.evaluate(() => {
    window.history.pushState({}, "", "/createproject");
    window.dispatchEvent(new PopStateEvent("popstate", { state: {} }));
  });
  await client.getByRole("heading", { level: 1, name: "Post a project" }).waitFor();
  expect((await projectTitle(client).inputValue()) === "", "an empty title");
});

shown = seller;
await step("a service survives a session that ends", async () => {
  await seller.goto(`${BASE}/login`);
  await signIn(seller, SELLER);
  await seller.goto(`${BASE}/createservice`);
  await seller.getByLabel("Title").fill(`I will repair your boiler ${R}`);
  await seller.getByLabel("Description").first().fill("Diagnosis, cleaning and repair, with the parts listed before I start.");
  await endSession(seller);
  await seller.evaluate(() => window.dispatchEvent(new CustomEvent("auth:expired")));
  await ended(seller);
  await signIn(seller, SELLER);
  await kept(seller).waitFor();
  expect((await seller.getByLabel("Title").inputValue()) === `I will repair your boiler ${R}`, "the title is still there");
  await kept(seller).getByRole("button").click();
  expect((await seller.getByLabel("Title").inputValue()) === "", "“Start over” empties the form");
});
await step("a product survives a reload", async () => {
  await seller.goto(`${BASE}/createproduct`);
  await seller.locator("form input.form-input").first().fill(`Copper tray ${R}`);
  await seller.locator("form textarea").first().fill("Hand-hammered in Constantine, 40 cm.");
  await seller.reload();
  await kept(seller).waitFor();
  expect((await seller.locator("form textarea").first().inputValue()).startsWith("Hand-hammered"), "the description is still there");
});
await step("a proposal survives a session that ends at “Send”, then is sent once", async () => {
  const letter = `I have built four stores like yours and can start on Sunday. ${R}`;
  await seller.goto(`${BASE}/project/${projectId}`);
  await seller.locator('textarea[name="coverLetter"]').fill(letter);
  await endSession(seller);
  await seller.getByRole("button", { name: "Send proposal" }).click();
  await seller.locator('textarea[name="coverLetter"]').waitFor({ state: "detached" });
  await seller.goto(`${BASE}/login?next=/project/${projectId}`); // a full reload on the way
  await signIn(seller, SELLER);
  await kept(seller).waitFor();
  expect((await seller.locator('textarea[name="coverLetter"]').inputValue()) === letter, "the letter is still there");
  await seller.getByRole("button", { name: "Send proposal" }).click();
  await seller.locator('textarea[name="coverLetter"]').waitFor({ state: "detached" });
  expect(!(await seller.evaluate(() => Object.keys(sessionStorage).some((k) => k.startsWith("draft:") && k.includes("proposal")))), "nothing kept once sent");
});

shown = client;
await step("each conversation keeps its own unsent message", async () => {
  // two people to write to
  await client.evaluate(async () => {
    const people = [];
    for (const q of ["amina", "ahmed"]) {
      const res = await fetch(`/api/users?search=${q}`).then((r) => r.json());
      people.push((res.items || res.users || res)[0]._id);
    }
    for (const to of people) await fetch("/api/conversations", { method: "POST", credentials: "include", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ to }) });
  });
  await client.goto(`${BASE}/message`);
  const rows = client.locator(".ms-list .ms-item");
  await rows.nth(1).waitFor();
  const box = client.locator("#ms-input");
  await rows.nth(0).click();
  await box.fill(`For the first ${R}`);
  await rows.nth(1).click();
  await client.waitForFunction(() => document.querySelector("#ms-input")?.value === "");
  await box.fill(`For the second ${R}`);
  await rows.nth(0).click();
  await client.waitForFunction((v) => document.querySelector("#ms-input")?.value === v, `For the first ${R}`);
  await client.reload();
  await client.waitForFunction((v) => document.querySelector("#ms-input")?.value === v, `For the first ${R}`);
});
await step("a message that could not be sent comes back", async () => {
  const box = client.locator("#ms-input");
  await client.route("**/api/messages", (r) => (r.request().method() === "POST" ? r.abort() : r.continue()));
  await box.press("Enter");
  await client.locator(".Toastify__toast--error").first().waitFor();
  expect((await box.inputValue()) === `For the first ${R}`, "the text is back");
  await client.unroute("**/api/messages");
  await box.press("Enter");
  await client.locator(".ms-log").getByText(`For the first ${R}`).first().waitFor();
  await client.waitForFunction(() => document.querySelector("#ms-input")?.value === "");
  await client.reload();
  await box.waitFor();
  expect((await box.inputValue()) === "", "nothing kept once sent");
});
await step("signing out, or in as someone else, leaves nothing behind", async () => {
  // a question already asked to the site's assistant
  await client.evaluate((r) => sessionStorage.setItem("fs-assistant", JSON.stringify([{ role: "user", content: `Private ${r}: my rent` }])), R);
  await client.goto(`${BASE}/createproject`);
  await projectTitle(client).fill(`Private ${R}`);
  await endSession(client);
  await client.evaluate(() => window.dispatchEvent(new CustomEvent("auth:expired")));
  await ended(client);
  await signIn(client, SELLER); // someone else, on the same computer
  await client.waitForURL(/\/createproject/);
  await projectTitle(client).waitFor();
  expect((await projectTitle(client).inputValue()) === "", "an empty form for the next person");
  expect(!(await client.evaluate((r) => Object.values(sessionStorage).some((v) => v.includes(`Private ${r}`)), R)), "the text is gone from the browser");
  await projectTitle(client).fill(`Also private ${R}`);
  await signOut(client);
  expect(!(await client.evaluate((r) => Object.values(sessionStorage).some((v) => v.includes(`private ${r}`)), R)), "signing out clears it too");
});

await browser.close();
if (errors.length) {
  process.exitCode = 1;
  results.push("  FAIL script errors:", ...errors.map((e) => `       ${e}`));
}
console.log(results.join("\n"));
