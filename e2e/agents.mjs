// End-to-end test of the AI agents. A client opens a real Excel file and a real Word file (made with
// Office, e2e/fixtures): the browser reads them, the client sees the text, approves, and gets figures
// and requirements that are right. The report downloads as a spreadsheet; the requirements go on to the
// delivery checker; a file that can't be read is refused in words; unsent text survives a reload; the
// result fits a small phone in Arabic. Needs seeded demo data.
//   BASE_URL=http://localhost:5173 node e2e/agents.mjs
import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const { chromium } = createRequire(import.meta.url)("playwright");
const BASE = (process.env.BASE_URL || "http://localhost:5173").replace(/\/$/, "");
const CLIENT = { email: "client@demo.freelyslah.com", password: "password123" };
const fixture = (name) => fileURLToPath(new URL(`./fixtures/${name}`, import.meta.url));

const results = [];
const errors = [];
const expect = (cond, msg) => {
  if (!cond) throw new Error(msg);
};
const browser = await chromium.launch();
const context = await browser.newContext({ locale: "en-GB", acceptDownloads: true });
const page = await context.newPage();
page.setDefaultTimeout(20000);
page.on("pageerror", (e) => errors.push(`pageerror ${page.url()}: ${e.message}`));
const step = async (name, fn) => {
  try {
    await fn();
    results.push(`  ok   ${name}`);
  } catch (e) {
    results.push(`  FAIL ${name}: ${e.message.split("\n")[0]}`);
    process.exitCode = 1;
    if (process.env.SHOT_DIR) await page.screenshot({ path: `${process.env.SHOT_DIR}/agents-${results.length}.png`, fullPage: true }).catch(() => {});
  }
};

const text = () => page.locator("main").innerText();
const form = page.locator(".ag-form");
const choose = (file) => form.locator('input[type="file"]').setInputFiles(file);
const prepare = async () => {
  await form.getByRole("button", { name: "Prepare the run" }).click();
  await page.waitForURL(/\/agents\/runs\//);
  await page.getByRole("heading", { name: "Approve this run?" }).waitFor();
};
const approve = async () => {
  await page.getByRole("button", { name: "Approve and run" }).click();
  await page.getByRole("heading", { name: "Output" }).waitFor();
};
/** The cells of the row of a table that starts with this word. */
const row = async (first) => {
  const r = page.locator(".ag-table tr", { has: page.locator("th[scope=row]", { hasText: new RegExp(`^${first}$`) }) }).first();
  return (await r.locator("td.is-number").allInnerTexts()).map((c) => c.replace(/[\s  ,]/g, ""));
};

await step("sign in, and find the four agents with what each one needs", async () => {
  await page.goto(`${BASE}/login`);
  await page.locator('input[name="email"]').fill(CLIENT.email);
  await page.locator('input[name="password"]').fill(CLIENT.password);
  await page.locator('button[type="submit"]').click();
  await page.waitForURL((u) => !u.pathname.startsWith("/login"));
  await page.goto(`${BASE}/agents`);
  await page.locator(".ag-row").first().waitFor();
  expect((await page.locator(".ag-row").count()) === 4, "four agents should be listed");
  for (const name of ["Brief analyst", "Document reader", "Data analyst", "Delivery checker"]) await page.getByRole("link", { name, exact: true }).waitFor();
});

await step("an Excel file is read in the browser: dates, decimals, Arabic and the empty line are kept", async () => {
  await page.goto(`${BASE}/agents/data-analyst`);
  const sent = [];
  page.on("request", (r) => r.method() === "POST" && sent.push(r.url()));
  await choose(fixture("sales.xlsx"));
  await form.getByText("Read on your device from sales.xlsx").waitFor();
  const value = await form.locator("textarea").inputValue();
  expect(value.startsWith("Date,Wilaya,Quantity,Amount,Phone\n2026-03-01,Alger,2,12500.5,0550123456\n"), `read as ${value.slice(0, 90)}`);
  expect(value.includes("\n,,,,\n2026-05-20,قسنطينة,,1200,0770112233\n"), "the empty line or the Arabic name is lost");
  expect(!value.includes("Not read"), "the second sheet must not be read");
  expect((await form.innerText()).includes("This workbook has 2 sheets"), "the other sheet should be mentioned");
  expect(!sent.some((u) => /upload|agents/.test(u)), `nothing may be sent yet, but ${sent}`);
});

await step("nothing runs before approval; the client sees what will be read", async () => {
  await prepare();
  expect((await text()).includes("2026-03-01,Alger,2,12500.5,0550123456"), "the input should be shown");
  expect(!(await page.getByRole("heading", { name: "Output" }).count()), "no output before approval");
  await approve();
});

await step("the totals are right, spelling variants count together, and mistakes are listed with their row", async () => {
  // Alger 12500.50 + ALGER 3000.00; the empty cells never become zeros
  const alger = await row("Alger");
  expect(alger[0] === "15500.50", `Alger: ${alger}`);
  const oran = await row("Oran");
  expect(oran[0] === "14500.50", `Oran: ${oran}`);
  const seen = await text();
  for (const words of ["“Alger”, “ALGER”", "Rows that repeat an earlier one exactly: 1", "Row 5", "Empty cells: 1", "Row 7", "Nobody has reviewed this yet."]) expect(seen.includes(words), `"${words}" is not on the page`);
  expect((await page.locator(".ag-issues li").count()) === 3, `issues: ${await page.locator(".ag-issues").innerText()}`);
});

await step("the report opens in a spreadsheet, and prints without the site around it", async () => {
  const [download] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: "Download for Excel (CSV)" }).click()]);
  expect(/^FreelySlah-data-analyst-\w{6}\.csv$/.test(download.suggestedFilename()), download.suggestedFilename());
  const csv = readFileSync(await download.path(), "utf8");
  expect(csv.startsWith("﻿Amount by Wilaya\r\n") && csv.includes("\r\nAlger,15500.5,"), csv.slice(0, 200));
  await page.emulateMedia({ media: "print" });
  expect(!(await page.getByRole("button", { name: "Accept the output" }).isVisible()), "buttons must not print");
  expect(!(await page.locator("footer").first().isVisible().catch(() => false)), "the footer must not print");
  expect(await page.locator(".ag-bars").first().isVisible(), "the table must print");
  await page.emulateMedia({ media: "screen" });
  await page.getByRole("button", { name: "Accept the output" }).click();
  await page.getByText("You accepted this output.").waitFor();
});

await step("a Word file: requirements, date and amount with their line, and what is undecided", async () => {
  await page.goto(`${BASE}/agents/document-reader`);
  await choose(fixture("brief.docx"));
  await form.getByText("Read on your device from brief.docx").waitFor();
  await prepare();
  await approve();
  const kinds = await page.locator(".ag-checks li").evaluateAll((l) => l.map((x) => `${x.querySelector(".ag-check-state").textContent}: ${x.querySelector("p").textContent}`));
  expect(kinds.join("|") === ["Must: The bakery must be able to publish its menu.", "Listed: A home page with opening hours", "Listed: Online orders, paid on delivery", "Listed: Photos of twelve cakes", "Must not: The site must not ask customers to create an account.", "Should: It should also work in Arabic."].join("|"), kinds.join(" | "));
  const seen = await text();
  for (const words of ["15 Mar 2027", "The logo is to be confirmed."]) expect(seen.includes(words), `"${words}" is not on the page`);
  expect(/150[\s  ,]000/.test(seen), "the amount is not on the page");
});

await step("the requirements go on to the delivery checker", async () => {
  await page.getByRole("link", { name: "Check a delivery against these requirements" }).click();
  await page.waitForURL(/delivery-checker/);
  const [list, note] = [form.locator("textarea").nth(0), form.locator("textarea").nth(1)];
  expect((await list.inputValue()).split("\n").length === 6, `carried over: ${await list.inputValue()}`);
  await note.fill("The home page shows the opening hours. Online orders are paid on delivery.");
  await prepare();
  await approve();
  expect(/2 addressed/.test(await text()), "two requirements are covered by this note");
});

await step("text that would run as a formula is harmless in the spreadsheet, whichever separator it uses", async () => {
  await page.goto(`${BASE}/agents/delivery-checker`);
  await form.locator("textarea").nth(0).fill('=1+1\nLogo;=HYPERLINK("http://example.test")\nCards, @SUM(A1)');
  await form.locator("textarea").nth(1).fill("The logo is ready.");
  await prepare();
  await approve();
  const [download] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: "Download for Excel (CSV)" }).click()]);
  const csv = readFileSync(await download.path(), "utf8");
  expect(csv.includes("'=1+1") && csv.includes("Logo;'=HYPERLINK") && csv.includes("Cards, '@SUM"), csv.slice(0, 300));
  expect(!/(^|[,;\t\r\n])\s*"?[=+@-]/.test(csv.replace(/^\uFEFF/, "")), `a cell can still start a formula: ${csv.slice(0, 300)}`);
});

await step("a file that can't be read is refused in words, and too long a text is stopped before sending", async () => {
  await page.goto(`${BASE}/agents/document-reader`);
  await choose({ name: "plan.pdf", mimeType: "application/pdf", buffer: Buffer.from("%PDF-1.7") });
  await page.getByText("PDF files can't be read here yet.").waitFor();
  await form.locator("textarea").fill("The site must work. ".repeat(5001));
  await form.getByText(/^Too long: 100,020 characters/).waitFor();
  expect(await form.getByRole("button", { name: "Prepare the run" }).isDisabled(), "too long a text must not be sent");
});

await step("unsent text survives a reload", async () => {
  await form.locator("textarea").fill("The site must open before the summer, and nothing else is decided.");
  await page.waitForTimeout(400);
  await page.reload();
  await page.getByTestId("draft-notice").waitFor();
  expect((await form.locator("textarea").inputValue()).startsWith("The site must open"), "the text was lost");
});

await step("in Arabic on a small phone the result fits the screen", async () => {
  const runs = await page.evaluate(async () => (await fetch("/api/agents/runs", { credentials: "include" })).json());
  await page.evaluate(() => localStorage.setItem("lang", "ar"));
  await page.setViewportSize({ width: 360, height: 740 });
  for (const agent of ["data-analyst", "document-reader", "delivery-checker"]) {
    await page.goto(`${BASE}/agents/runs/${runs.find((r) => r.agent === agent)._id}`);
    await page.locator(".ag-out").waitFor();
    const wider = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
    expect(wider <= 0, `${agent} is ${wider} px wider than the screen`);
    expect(!/\b(Total|Average|Rows|Must|line)\b/.test(await page.locator(".ag-out").innerText()), `${agent} still shows English labels`);
  }
});

await step("no script errors on the way", async () => expect(!errors.length, errors.join(" | ")));

await browser.close();
console.log(results.join("\n"));
