// End-to-end test of what the assistant does beyond answering: it shows real listings, prepares a
// project draft, points to the AI agent for a task, and lists what waits on the person, with the same
// list as their home page. It never orders, publishes or runs anything itself.
//
// Through the API (disclosed): one project and one proposal, so that something waits. Everything else is
// done in the browser. Needs seeded demo data; works with or without an AI provider.
//   BASE_URL=http://localhost:5173 node e2e/assistant.mjs
import { createRequire } from "node:module";

const { chromium } = createRequire(import.meta.url)("playwright");
const BASE = (process.env.BASE_URL || "http://localhost:5173").replace(/\/$/, "");
const PASSWORD = "password123";
const R = Date.now().toString(36);

const results = [];
const errors = [];
let shown;
const expect = (cond, msg) => {
  if (!cond) throw new Error(msg);
};
const browser = await chromium.launch();
const visit = async (options = {}) => {
  const page = await (await browser.newContext({ locale: "en-GB", reducedMotion: "reduce", ...options })).newPage();
  page.setDefaultTimeout(20000);
  page.on("pageerror", (e) => errors.push(`pageerror ${page.url()}: ${e.message}`));
  await page.goto(BASE);
  shown = page;
  return page;
};
const signIn = async (page, key) => {
  await page.locator('input[name="email"]').fill(`${key}@demo.freelyslah.com`);
  await page.locator('input[name="password"]').fill(PASSWORD);
  await page.locator('button[type="submit"]').click();
  await page.waitForURL((u) => !u.pathname.startsWith("/login"));
};
const step = async (name, fn) => {
  try {
    await fn();
    results.push(`  ok   ${name}`);
  } catch (e) {
    results.push(`  FAIL ${name}: ${e.message.split("\n")[0]}`);
    process.exitCode = 1;
    if (process.env.SHOT_DIR) await shown?.screenshot({ path: `${process.env.SHOT_DIR}/assistant-${results.length}.png` }).catch(() => {});
  }
};
const panel = (page) => page.locator(".fs-assist-panel");
const card = (page, kind) => panel(page).locator(`[data-card="${kind}"]`).last();
const answered = (page) => page.locator('.fs-assist-log[aria-busy="false"]').waitFor();
const ask = async (page, question) => {
  if (!(await panel(page).count())) await page.locator(".fs-assist-launch").click();
  await page.locator("#fs-assist-input").fill(question);
  await page.keyboard.press("Enter");
  await panel(page).locator(".fs-assist-msg.is-me", { hasText: question.slice(0, 60) }).last().waitFor();
  await answered(page);
};
const lines = async (list) => (await list.allInnerTexts()).map((s) => s.trim());

const visitor = await visit();

await step("a trade and a place: real listings, with their price, that open the service", async () => {
  await ask(visitor, "Find a plumber in Algiers");
  const services = card(visitor, "services");
  expect((await services.locator("h3").innerText()) === "Plumbing in Algiers", "wrong title");
  const items = services.locator(".fs-card-list li");
  expect((await items.count()) >= 1, "no listing is shown");
  const title = await items.first().locator("a").innerText();
  expect(/DA|DZD/.test(await items.first().innerText()), "no price");
  await items.first().locator("a").click();
  await visitor.waitForURL(/\/service\/[a-f0-9]{24}/);
  await visitor.locator("main h1", { hasText: title }).waitFor();
});

await step("nobody there: the closest ones, and the title says so", async () => {
  await visitor.goto(BASE);
  await ask(visitor, "Find a plumber in Oran");
  const services = card(visitor, "services");
  expect((await services.locator("h3").innerText()) === "Plumbing: the closest to Oran", "the title promises a plumber in Oran");
  expect(/km/.test(await services.locator("li").first().innerText()), "no distance");
});

const need = `I need an online store for my perfume shop with a logo and photos of the products, budget 180000 DA. ${"The shop sells perfume, soap and gift boxes in three towns. ".repeat(6)}Reference ${R}`;
await step("a need told at length: a draft that is opened, not published, and survives signing in", async () => {
  await ask(visitor, need);
  const draft = card(visitor, "project");
  expect(/180.000/.test(await draft.innerText()), "the budget was not read");
  await draft.getByRole("link", { name: "Open the draft" }).click();
  await visitor.waitForURL(/\/login\?next=%2Fcreateproject/);
  await signIn(visitor, "client");
  await visitor.waitForURL(/\/createproject/);
  const words = visitor.locator("textarea").first();
  await words.waitFor();
  expect((await words.inputValue()) === need, "the draft lost some of the words");
});

await step("a task an AI agent does: the agent, with the way to prepare a run", async () => {
  await visitor.goto(BASE);
  await ask(visitor, "I have an Excel file of sales to analyse");
  await card(visitor, "agent").getByRole("link", { name: "Prepare a run" }).click();
  await visitor.waitForURL(/\/agents\/data-analyst$/);
});

await step("a question about the site gets an answer and no card", async () => {
  const before = await panel(visitor).locator("[data-card]").count();
  await ask(visitor, "How do payments work?");
  expect((await panel(visitor).locator("[data-card]").count()) === before, "a card was added");
  expect((await panel(visitor).locator(".fs-assist-msg.is-bot").last().innerText()).length > 40, "no answer");
});

await step("something to decide on, for the next two", async () => {
  const [client, leila] = [await visit(), await visit()];
  for (const [page, key] of [[client, "client"], [leila, "leila"]]) {
    await page.goto(`${BASE}/login`);
    await signIn(page, key);
  }
  const post = (page, path, body) =>
    page.evaluate(async ([p, b]) => {
      const r = await fetch(`/api${p}`, { method: "POST", credentials: "include", headers: { "Content-Type": "application/json" }, body: JSON.stringify(b) });
      return { status: r.status, body: await r.json().catch(() => null) };
    }, [path, body]);
  const project = await post(client, "/projects", { title: `Sales lists of a shop ${R}`, description: "Put the sales lists of the year together in one clean table.", category: "Programming & Tech", budgetType: "fixed", fixedPrice: 20000 });
  expect(project.status === 201, `project ${project.status} ${JSON.stringify(project.body)}`);
  const proposal = await post(leila, "/proposals", { projectId: project.body._id, coverLetter: "I have done this for several shops before.", hourlyPrice: 18000 });
  expect(proposal.status === 201, `proposal ${proposal.status} ${JSON.stringify(proposal.body)}`);
  await client.context().close();
  await leila.context().close();
});

for (const [key, home] of [["client", "/homeclient"], ["leila", "/homefreelancer"]]) {
  await step(`what waits on ${key}: the assistant and the home page say the same thing`, async () => {
    const page = await visit();
    await page.goto(`${BASE}/login`);
    await signIn(page, key);
    await page.goto(BASE + home);
    const queue = page.locator(".desk-queue");
    await queue.waitFor();
    const there = await lines(queue.locator("li > span"));
    await page.locator(".fs-assist-launch").click();
    await panel(page).getByRole("button", { name: "What is waiting for me?" }).click();
    const waiting = card(page, "waiting");
    await waiting.waitFor();
    await answered(page);
    await waiting.locator("p", { hasText: "Loading" }).waitFor({ state: "detached" }).catch(() => {});
    const savedChat = await page.evaluate(() => sessionStorage.getItem("fs-assistant") || "");
    expect(!savedChat.includes('"items"'), "waiting items leaked into sessionStorage");
    const here = await lines(waiting.locator("li > span"));
    expect(here.join("|") === there.join("|"), `assistant: ${here.join(", ")} / home: ${there.join(", ")}`);
    expect(key !== "client" || here.some((s) => /proposals? to compare/.test(s)), "the proposal is missing");
    expect(here.length > 0 || /Nothing waits/.test(await waiting.innerText()), "an empty list says nothing");
    for (const href of await waiting.locator("li a").evaluateAll((all) => all.map((a) => a.getAttribute("href")))) {
      await page.goto(BASE + href);
      await page.locator("main h1").first().waitFor();
      expect(!/not found|introuvable/i.test(await page.locator("main h1").first().innerText()), `${href} opens nothing`);
    }
  });
}

await step("in Arabic on a small phone: translated cards inside the screen, and a link closes the panel", async () => {
  const phone = await visit({ viewport: { width: 360, height: 740 } });
  await phone.evaluate(() => localStorage.setItem("lang", "ar"));
  await phone.reload();
  await ask(phone, "سباك في وهران");
  const services = card(phone, "services");
  const text = await services.locator("h3, .fs-card-price, .fs-card-end").allInnerTexts();
  expect(!/[a-z]{3,}/i.test(text.join(" ")), `English is left: ${text.join(" ")}`);
  expect((await panel(phone).evaluate((e) => Math.max(...[...e.querySelectorAll("*")].map((x) => x.getBoundingClientRect().right)) - innerWidth)) <= 0, "wider than the screen");
  await services.locator(".fs-card-end a").first().click();
  await panel(phone).waitFor({ state: "detached" });
});

await step("no script errors on the way", async () => expect(!errors.length, errors.join(" | ")));

await browser.close();
console.log(results.join("\n"));
