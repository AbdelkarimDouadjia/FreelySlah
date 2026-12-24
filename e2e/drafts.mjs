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
  await page.locator("header .dropdown > button[aria-expanded]").last().click();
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
await step("a file added to an edit is asked for again", async () => {
  await client.goto(`${BASE}/updateproject/${projectId}`);
  await projectTitle(client).waitFor();
  await client.locator('form.brief-flow input[type="file"]').first().setInputFiles({ name: "plan.txt", mimeType: "text/plain", buffer: Buffer.from("plan") });
  await client.reload();
  await kept(client).getByText("Please choose your files again.").waitFor();
  await kept(client).getByRole("button").click();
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
  await seller.locator('form input[type="file"]').focus();
  expect(await seller.evaluate(() => document.activeElement?.type === "file"), "the photo button can be reached with the keyboard");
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

await step("each project keeps its own proposal when going from one page to the other", async () => {
  // two projects this person can still apply for
  const ids = await seller.evaluate(async () => {
    const mine = (await fetch("/api/proposals", { credentials: "include" }).then((r) => r.json()));
    const applied = new Set((mine.items || mine).map((p) => String(p.projectId?._id || p.projectId)));
    const all = await fetch("/api/projects?limit=50").then((r) => r.json());
    return (all.items || all.projects || all).filter((p) => p.status === "open" && !p.isTeam && !applied.has(p._id)).map((p) => p._id).slice(0, 2);
  });
  expect(ids.length === 2, "two open projects");
  const letter = seller.locator('textarea[name="coverLetter"]');
  const go = (id) => seller.evaluate((to) => {
    window.history.pushState({}, "", to);
    window.dispatchEvent(new PopStateEvent("popstate", { state: {} }));
  }, `/project/${id}`);
  await seller.goto(`${BASE}/project/${ids[1]}`);
  await letter.fill(`For the second project ${R}`);
  await go(ids[0]);
  await seller.waitForFunction(() => document.querySelector('textarea[name="coverLetter"]')?.value === "");
  await letter.fill(`For the first project ${R}`);
  await go(ids[1]); // both pages are cached now
  await seller.waitForFunction((v) => document.querySelector('textarea[name="coverLetter"]')?.value === v, `For the second project ${R}`);
  await go(ids[0]);
  await seller.waitForFunction((v) => document.querySelector('textarea[name="coverLetter"]')?.value === v, `For the first project ${R}`);
});

await step("an edited profile survives a session that ends, and is saved once", async () => {
  await seller.goto(`${BASE}/settings/profile`);
  const about = seller.getByLabel("About you");
  const before = await about.inputValue();
  await about.fill(`${before} Twelve years in Algiers. ${R}`);
  await seller.getByRole("button", { name: "Add a job" }).click();
  await seller.locator('section[aria-labelledby="ep-xp"] input').first().fill(`Workshop ${R}`);
  await endSession(seller);
  await seller.evaluate(() => window.dispatchEvent(new CustomEvent("auth:expired")));
  await ended(seller);
  await signIn(seller, SELLER);
  await kept(seller).waitFor();
  expect((await about.inputValue()).endsWith(R), "the text is still there");
  expect((await seller.locator('section[aria-labelledby="ep-xp"] input').evaluateAll((all, r) => all.some((x) => x.value === `Workshop ${r}`), R)), "the new job is still there");
  await kept(seller).getByRole("button", { name: "Back to the saved version" }).click();
  expect((await about.inputValue()) === before, "the saved profile again");
  await about.fill(`${before} ${R}`);
  await seller.getByTestId("edit-profile").locator('button[type="submit"]').click();
  await seller.getByText("Your profile is saved.").first().waitFor();
  await seller.reload();
  await about.waitFor();
  expect((await about.inputValue()).endsWith(R), "saved");
  expect(!(await kept(seller).count()), "no notice once saved");
});

await step("nothing covers the save button, on a laptop or a phone", async () => {
  const size = seller.viewportSize();
  await seller.goto(`${BASE}/settings/profile`);
  const about = seller.getByLabel("About you");
  const before = await about.inputValue();
  const save = seller.getByTestId("edit-profile").locator('button[type="submit"]');
  try {
    for (const view of [{ width: 1280, height: 720 }, { width: 390, height: 844 }, { width: 360, height: 640 }]) {
      await seller.setViewportSize(view);
      await about.fill(`${before} .`);
      await save.waitFor();
      await seller.waitForTimeout(800);
      const free = await save.evaluate((button) => {
        const box = button.getBoundingClientRect();
        return button.contains(document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2));
      });
      expect(free, `the save button can be pressed at ${view.width} px`);
      await about.fill(before);
    }
  } finally {
    await seller.setViewportSize(size);
  }
});

await step("a supervisor profile keeps what is typed after saving it", async () => {
  await seller.goto(`${BASE}/settings/supervisor`);
  const headline = seller.locator('input[name="headline"]');
  await headline.fill(`Site manager ${R}`);
  // with the keyboard only
  const field = seller.getByRole("checkbox", { name: "Programming & Tech" });
  if (!(await field.isChecked())) {
    await field.focus();
    await seller.keyboard.press("Space");
  }
  expect(await field.isChecked(), "a category chosen with the keyboard");
  await seller.locator('input[name="years"]').fill("7"); // sent as a number, typed as text
  await seller.getByRole("button", { name: /^(Save|Publish my supervisor profile)$/ }).click();
  await seller.getByText(/profile (is published|saved)/i).first().waitFor();
  await headline.fill(`Site manager in Oran ${R}`);
  await seller.reload();
  await kept(seller).waitFor();
  expect((await headline.inputValue()) === `Site manager in Oran ${R}`, "the later edit");
  await kept(seller).getByRole("button").click();
  expect((await headline.inputValue()) === `Site manager ${R}`, "the saved version");
  await seller.getByRole("button", { name: "Unpublish" }).click(); // the next suites count on the demo supervisors only
  await seller.getByText("Supervisor profile saved (not listed)").first().waitFor();
});

shown = client;
await step("an order keeps what was written in each of its dialogs apart", async () => {
  // a cash order of the client's, placed through the API
  const order = await client.evaluate(async () => {
    const list = await fetch("/api/products?limit=50").then((r) => r.json());
    const product = (list.items || list.products || list).find((p) => p.stock > 0 && !p.variants?.length);
    const res = await fetch("/api/orders/checkout", {
      method: "POST", credentials: "include", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ type: "product", items: [{ productId: product._id, qty: 1 }], provider: "cod", shippingAddress: { fullName: "Test Client", phone: "0550123456", address: "1 rue des Tests", city: "Alger", state: "Alger" } }),
    });
    const body = await res.json();
    return { status: res.status, body, id: body.orderIds?.[0] || body.orders?.[0]?._id || body.order?._id };
  });
  expect(order.id, `an order (${JSON.stringify(order.body).slice(0, 160)})`);
  await client.goto(`${BASE}/orders/${order.id}`);
  const box = client.locator("dialog[open] textarea, [role=dialog] textarea").first();
  const open = (name) => client.getByRole("button", { name, exact: true }).first().click();
  await open("Report a problem (open a dispute)");
  await box.fill(`The parcel is empty ${R}`);
  await client.keyboard.press("Escape");
  await open("Cancel order");
  expect((await box.inputValue()) === "", "the reason for cancelling starts empty");
  await client.reload();
  await open("Report a problem (open a dispute)");
  expect((await box.inputValue()) === `The parcel is empty ${R}`, "the dispute is still there");
});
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
await step("a message still on its way when the page is reloaded is not lost", async () => {
  const box = client.locator("#ms-input");
  await client.route("**/api/messages", (r) => (r.request().method() === "POST" ? undefined : r.continue())); // never answered
  await box.fill(`On its way ${R}`);
  await box.press("Enter");
  await client.waitForFunction(() => document.querySelector("#ms-input")?.value === "");
  await box.fill("and the next one");
  await client.reload();
  await client.waitForFunction((v) => document.querySelector("#ms-input")?.value === v, `On its way ${R}\nand the next one`);
  await client.unroute("**/api/messages");
  await box.press("Enter");
  await client.locator(".ms-log").getByText(`On its way ${R}`).first().waitFor();
  await client.reload();
  await box.waitFor();
  await client.waitForTimeout(300);
  expect((await box.inputValue()) === "", "nothing kept once sent");
});
await step("two slow messages that both fail both come back", async () => {
  const box = client.locator("#ms-input");
  const held = [];
  await client.route("**/api/messages", (r) => (r.request().method() === "POST" ? void held.push(r) : r.continue()));
  const url = client.url();
  const go = (to) => client.evaluate((path) => {
    window.history.pushState({}, "", path);
    window.dispatchEvent(new PopStateEvent("popstate", { state: {} }));
  }, to);
  await box.fill(`Slow one ${R}`);
  await box.press("Enter");
  while (held.length < 1) await client.waitForTimeout(50);
  await go("/orders"); // away and back: the page is a new one, the request is still on its way
  await box.waitFor({ state: "detached" });
  await go(new URL(url).pathname);
  await box.waitFor();
  expect((await box.inputValue()) === "", "a message on its way isn't shown as unsent");
  await box.fill(`Slow two ${R}`);
  await box.press("Enter");
  while (held.length < 2) await client.waitForTimeout(50);
  await held[0].abort();
  await client.waitForTimeout(300);
  await held[1].abort();
  await client.waitForTimeout(500);
  await client.reload();
  await client.waitForFunction((r) => {
    const v = document.querySelector("#ms-input")?.value || "";
    return v.includes(`Slow one ${r}`) && v.includes(`Slow two ${r}`);
  }, R);
  await client.unroute("**/api/messages");
  await box.fill("");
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

await step("a message that fails after signing out does not come back", async () => {
  await signIn(client, CLIENT);
  await client.goto(`${BASE}/message`);
  await client.locator(".ms-list .ms-item").first().click();
  let fail;
  await client.route("**/api/messages", (r) => {
    if (r.request().method() !== "POST") return r.continue();
    fail = () => r.abort();
    return undefined;
  });
  await client.locator("#ms-input").fill(`Late ${R}`);
  await client.locator("#ms-input").press("Enter");
  while (!fail) await client.waitForTimeout(50);
  await signOut(client);
  await fail();
  await client.locator(".Toastify__toast--error").first().waitFor();
  expect(!(await client.evaluate((r) => Object.values(sessionStorage).some((v) => v.includes(`Late ${r}`)), R)), "nothing written after signing out");
  await client.unroute("**/api/messages");
});
await step("signing out in one tab clears the others", async () => {
  await client.goto(`${BASE}/login`);
  await signIn(client, CLIENT);
  const other = await client.context().newPage();
  other.setDefaultTimeout(12000);
  await other.goto(`${BASE}/createproject`);
  await projectTitle(other).fill(`Second tab ${R}`);
  await client.goto(`${BASE}/orders`);
  await signOut(client);
  await other.waitForURL(/\/login/);
  expect(!(await other.evaluate((r) => Object.values(sessionStorage).some((v) => v.includes(`Second tab ${r}`)), R)), "the other tab kept nothing");
  // and signing in there as someone else shows that person in every tab
  await signIn(client, SELLER);
  await other.waitForURL((u) => !u.pathname.startsWith("/login"));
  expect((await other.evaluate(() => JSON.parse(localStorage.getItem("currentUser")).email)) === SELLER, "the other tab follows");
  await other.close();
});
await step("a tab left open never shows its text to the next person", async () => {
  // still signed in as the seller in this tab
  const other = await client.context().newPage();
  other.setDefaultTimeout(12000);
  await other.goto(`${BASE}/createproject`);
  await projectTitle(other).fill(`Left open ${R}`);
  // the session ends, and someone else signs in from the first tab
  await client.goto(`${BASE}/orders`);
  await endSession(client);
  await client.evaluate(() => window.dispatchEvent(new CustomEvent("auth:expired")));
  await ended(client);
  await signIn(client, CLIENT);
  await other.waitForFunction(() => document.querySelector("#brief-0 input")?.value === "");
  await projectTitle(other).fill(`Mine ${R}`);
  expect(!(await other.evaluate((r) => Object.values(sessionStorage).some((v) => v.includes(`Left open ${r}`)), R)), "nothing of the first person's in the browser");
  await other.close();
});
await step("coming back to a tab left open for hours renews the session", async () => {
  const page = await visit();
  shown = page;
  await page.clock.install();
  await page.goto(`${BASE}/login`);
  await signIn(page, CLIENT);
  await page.goto(`${BASE}/createproject`);
  await projectTitle(page).fill(`All day ${R}`);
  let asked = 0;
  page.on("request", (r) => r.url().endsWith("/auth/session") && (asked += 1));
  const back = () => page.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
  await back();
  await page.waitForTimeout(300);
  expect(asked === 0, "nothing asked after a minute");
  await page.clock.fastForward("07:00:00");
  const answer = page.waitForResponse((r) => r.url().endsWith("/auth/session"));
  await back();
  expect((await answer).ok(), "asked after seven hours");
  expect((await projectTitle(page).inputValue()) === `All day ${R}`, "the form is untouched");
});

await browser.close();
if (errors.length) {
  process.exitCode = 1;
  results.push("  FAIL script errors:", ...errors.map((e) => `       ${e}`));
}
console.log(results.join("\n"));
