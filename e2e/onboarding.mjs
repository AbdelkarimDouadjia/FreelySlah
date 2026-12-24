// First-visit journeys, driven entirely through the browser with new accounts:
//   1. a professional signs up from the "work" link, sets up, publishes a first service, edits it,
//      then completes the profile and the contact details;
//   2. a client signs up from the "hire" link and lands on the project form;
//   3. a maker opens a shop;
//   4. someone skips every question;
//   5. the professional's path again in Arabic on a phone.
// Every page is checked for script errors and sideways scrolling, and no step may ask for a
// username, a birth date, a gender or an identity number.
//
//   BASE_URL=http://localhost:5173 node e2e/onboarding.mjs
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

const { chromium } = createRequire(import.meta.url)("playwright");
const BASE = (process.env.BASE_URL || "http://localhost:5173").replace(/\/$/, "");
const API = (process.env.API_URL || `${BASE}/api`).replace(/\/$/, "");
const SHOTS = process.env.SHOT_DIR;
const PHOTO = fileURLToPath(new URL("../frontend/public/scenes/tailor.webp", import.meta.url));
const R = Date.now().toString(36);
const PASSWORD = `Tz8!${R}-qWvLm#`;

const expect = (ok, what) => {
  if (!ok) throw new Error(`expected: ${what}`);
};
const verify = async (email) => {
  for (let i = 0; i < 40; i++) {
    const mails = await (await fetch(`${API}/dev/mail?to=${encodeURIComponent(email)}`)).json();
    const token = mails.map((m) => m.text.match(/token=([a-f0-9]{64})/)?.[1]).find(Boolean);
    if (token) return token;
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error(`no verification email for ${email}`);
};

const browser = await chromium.launch();
const errors = [];
const visit = async (viewport = { width: 1280, height: 800 }) => {
  const page = await (await browser.newContext({ viewport })).newPage();
  page.setDefaultTimeout(15000);
  page.on("pageerror", (e) => errors.push(`${page.url()}: ${e.message}`));
  return page;
};
const check = async (page, name) => {
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/onboarding-${name}.png`, fullPage: true });
  const wide = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(wide <= 1, `${name} fits the screen (${wide}px too wide)`);
};
const askedForTooMuch = (page) =>
  page.locator('[name=username], [name=birthdate], [name=birthday], [name=gender], input[type=date], [autocomplete=username]:not([type=email])').count();

const signUp = async (page, as, who, lang) => {
  await page.goto(`${BASE}/signup?as=${as}`);
  if (lang) {
    await page.getByTestId("language").first().selectOption(lang);
    await page.locator(`html[lang="${lang}"]`).waitFor({ state: "attached" }); // its texts are loaded first
  }
  const email = `${who.toLowerCase()}.${R}@e2e.test`;
  await page.locator("#fname").fill(who);
  await page.locator("#lname").fill("Haddad");
  await page.locator("#email").fill(email);
  await page.locator("#password").fill(PASSWORD);
  await page.locator("#terms").check();
  expect((await askedForTooMuch(page)) === 0, "sign-up asks only for a name, an email and a password");
  await page.locator("form button[type=submit]").click();
  await page.waitForURL("**/welcome");
  await page.locator("h1").waitFor();
  expect((await askedForTooMuch(page)) === 0, "the welcome step asks for no username, birth date or gender");
  return email;
};
const step = async (name, run) => {
  try {
    await run();
    console.log(`ok   ${name}`);
  } catch (err) {
    console.error(`FAIL ${name}\n${err.stack}`);
    await browser.close();
    process.exit(1);
  }
};
const describeTrade = async (page) => {
  await page.locator("#title").fill("Tile setter");
  await page.locator("#category").selectOption("Construction & Crafts");
  await page.locator(".fx-suggest button", { hasText: /Tiling|تبليط|البلاط/ }).first().click();
  await page.locator("#skills").fill("Mosaic");
  await page.locator("#skills").press("Enter");
};

const pro = await visit();
await step("a professional sets up: the role picked at sign-up is kept, photo and skills are saved", async () => {
  const email = await signUp(pro, "work", "Lina");
  // an empty job title is explained, not silently refused
  await pro.locator("form button[type=submit]").click();
  await pro.locator("#title[aria-invalid=true]").waitFor();
  await describeTrade(pro);
  await check(pro, "offer");
  await pro.locator("form button[type=submit]").click();
  await pro.locator("#place").selectOption("Oran");
  // a slow upload holds the finish buttons, so the photo is never lost
  await pro.route("**/api/uploads**", async (route) => {
    await new Promise((r) => setTimeout(r, 1500));
    await route.continue();
  });
  await pro.locator("input[type=file]").setInputFiles(PHOTO);
  await pro.locator("form button[type=submit]:disabled").waitFor();
  expect(await pro.getByRole("button", { name: "Finish and go to my dashboard" }).isDisabled(), "finishing waits for the photo");
  await pro.getByText("Change photo").waitFor();
  await pro.unroute("**/api/uploads**");
  await check(pro, "introduce");
  await pro.locator("form button[type=submit]").click();
  await pro.waitForURL("**/createservice");
  const me = await (await pro.request.get(`${API}/auth/me`)).json();
  expect(me.isSeller && me.profileTitle === "Tile setter" && me.state === "Oran" && me.img, "the profile holds the answers");
  expect(me.userProfile[0].userSkills.map((s) => s.skill).join() === "Tiling,Mosaic", "the skills are saved");
  await pro.goto(`${BASE}/verify-email?token=${await verify(email)}`);
  await pro.getByText(/verified/i).first().waitFor();
});

await step("they publish a first service on one page, then change its price", async () => {
  await pro.goto(`${BASE}/createservice`);
  await pro.getByLabel("Title", { exact: true }).fill(`I will tile your bathroom ${R}`);
  await pro.getByLabel("Category").selectOption("Construction & Crafts");
  await pro.getByLabel("Speciality").selectOption("Tiling");
  await pro.getByLabel("Description", { exact: true }).fill("Surface preparation, tiling and grouting, with a clean finish and a written quote before starting.");
  await pro.getByLabel("Price (DA)").fill("12000");
  await pro.getByText(/You receive .*10.800/).waitFor(); // the seller sees the amount after the fee
  await pro.getByRole("button", { name: "Publish my service" }).click();
  await pro.getByText("Add at least one photo of your work.").waitFor();
  await pro.locator("#sf-photos input[type=file]").setInputFiles(PHOTO);
  await pro.locator(".sf-photo").waitFor();
  await check(pro, "service-form");
  await pro.getByRole("button", { name: "Publish my service" }).click();
  await pro.waitForURL("**/service/*");
  const id = pro.url().split("/").pop();
  await pro.getByText(`I will tile your bathroom ${R}`).first().waitFor();
  await check(pro, "service");
  await pro.goto(`${BASE}/updateservice/${id}`);
  await pro.waitForFunction(() => document.querySelector(".sf input")?.value.startsWith("I will tile"));
  await pro.getByLabel("Price (DA)").fill("13500");
  await pro.getByRole("button", { name: "Save changes" }).click();
  await pro.waitForURL(`**/service/${id}`);
  const gig = await (await pro.request.get(`${API}/gigs/single/${id}`)).json();
  expect(gig.pricingTiers[0].price === 13500 && gig.serviceImages.length === 1, "the new price is saved and the photo kept");
});

await step("a description from the former rich text editor is edited as plain text", async () => {
  const id = pro.url().split("/").pop();
  const old = "<p>I come to your home &amp; give a quote.</p><ul><li><strong>Basic</strong>: one room</li><li>I explain &lt;strong&gt; tags</li></ul>";
  const put = await pro.request.put(`${API}/gigs/${id}`, { data: { serviceDescription: old } });
  expect(put.ok(), `the old description is stored (${put.status()})`);
  await pro.goto(`${BASE}/updateservice/${id}`);
  await pro.waitForFunction(() => document.querySelector(".sf input")?.value.startsWith("I will tile"));
  const shown = await pro.locator(".sf textarea.fx-area").first().inputValue();
  expect(shown === "I come to your home & give a quote.\n\n- Basic: one room\n- I explain <strong> tags", `no tags in the box: ${JSON.stringify(shown)}`);
  // once saved, the example is still an example, not formatting
  await pro.getByRole("button", { name: "Save changes" }).click();
  await pro.waitForURL(`**/service/${id}`);
  await pro.getByText("I explain <strong> tags").waitFor();
});

await step("a connection lost for a moment doesn't reset the service being edited", async () => {
  const page = await pro.context().newPage();
  await page.clock.install(); // data older than 30 s is read again when the connection comes back
  await page.goto(`${BASE}/updateservice/${pro.url().split("/").pop()}`);
  await page.waitForFunction(() => document.querySelector(".sf input")?.value.startsWith("I will tile"));
  await page.getByLabel("Price (DA)").fill("14250");
  await page.clock.fastForward(60_000);
  await page.context().setOffline(true);
  await page.waitForTimeout(300);
  await page.context().setOffline(false);
  await page.waitForTimeout(1500);
  expect((await page.getByLabel("Price (DA)").inputValue()) === "14250", "the new price typed is still there");
  await page.close();
});

await step("on a slow connection, the saved payout method doesn't replace what is being typed", async () => {
  const back = pro.url();
  const saved = await pro.request.put(`${API}/wallet/payout-method`, { data: { method: "ccp", accountName: "Old name", accountNumber: "0012345678 90" } });
  expect(saved.ok(), `a payout method is saved (${saved.status()})`);
  await pro.route("**/api/wallet", async (route) => {
    await new Promise((r) => setTimeout(r, 2000));
    await route.continue();
  });
  const arrived = pro.waitForResponse("**/api/wallet");
  await pro.goto(`${BASE}/settings/get-paid`);
  const name = pro.getByLabel("Account holder name");
  await name.fill("New name");
  await arrived;
  await pro.waitForTimeout(500);
  expect((await name.inputValue()) === "New name", `the name typed is still there: ${await name.inputValue()}`);
  await pro.unroute("**/api/wallet");
  await pro.goto(back);
});

await step("the checklist shows what is left; profile and contact details are saved", async () => {
  await pro.goto(`${BASE}/homefreelancer`);
  await pro.getByText("Get ready for your first order").waitFor();
  await check(pro, "dashboard");
  await pro.goto(`${BASE}/editmyprofile`); // the old address still works
  await pro.waitForURL("**/settings/profile");
  await pro.getByLabel("About you").fill("Tile setter for eight years: bathrooms, kitchens and terraces.");
  await pro.getByRole("button", { name: "Save profile" }).click();
  await pro.getByText("Your profile is saved.").waitFor();
  await check(pro, "profile");
  await pro.goto(`${BASE}/settings/contact-info`);
  await pro.getByLabel("Street address").fill("12 rue des Oliviers");
  expect(!(await pro.getByText("N/A").count()), "empty fields are not filled with N/A");
  await pro.getByRole("button", { name: "Save changes" }).click();
  await pro.getByText("Saved.").first().waitFor();
  await check(pro, "contact");
  const me = await (await pro.request.get(`${API}/auth/me`)).json();
  expect(me.desc.startsWith("Tile setter for eight") && me.profileTitle === "Tile setter", "the profile kept its job title");
  await pro.goto(`${BASE}/profile/${me._id}`);
  await pro.getByText("Tile setter for eight years").first().waitFor();
  expect(!(await pro.getByText("12 rue des Oliviers").count()), "the street address stays private");
  await check(pro, "public-profile");
});

await step("a client answers one question and starts a project", async () => {
  const page = await visit();
  await signUp(page, "hire", "Nadia");
  await page.locator("#place").selectOption("Blida");
  await check(page, "client");
  await page.locator("form button[type=submit]").click();
  await page.waitForURL("**/createproject");
  await page.goto(`${BASE}/welcome`); // done once: it does not ask again
  await page.waitForURL("**/homeclient");
  await page.context().close();
});

await step("a maker opens a shop", async () => {
  const page = await visit();
  await signUp(page, "work", "Amine");
  await page.locator("input[name=kind][value=product]").check({ force: true });
  await page.locator("#shop").fill(`Atelier ${R}`);
  await page.locator("#shopCategory").selectOption({ index: 1 });
  await page.locator("form button[type=submit]").click();
  await page.locator("#place").selectOption("Algiers");
  await page.locator("form button[type=submit]").click();
  await page.waitForURL("**/createproduct");
  const me = await (await page.request.get(`${API}/auth/me`)).json();
  expect(me.userStore.storeName === `Atelier ${R}` && me.freelancerType === "product", "the shop is saved");
  await check(page, "product-form");
  await page.context().close();
});

await step("every question can be skipped", async () => {
  const page = await visit();
  await signUp(page, "work", "Yanis");
  await page.getByRole("button", { name: "Skip for now" }).click();
  await page.waitForURL("**/homefreelancer");
  const me = await (await page.request.get(`${API}/auth/me`)).json();
  const listed = await (await page.request.get(`${API}/users?search=Yanis`)).json();
  expect(!JSON.stringify(listed).includes(me._id), "an empty profile is not shown to clients");
  await page.context().close();
});

await step("the same path works in Arabic on a phone", async () => {
  const page = await visit({ width: 390, height: 844 });
  await signUp(page, "work", "Samir", "ar");
  expect((await page.evaluate(() => document.documentElement.dir)) === "rtl", "the page reads right to left");
  await describeTrade(page);
  await check(page, "ar-offer");
  await page.locator("form button[type=submit]").click();
  await page.locator("#place").selectOption("Oran");
  await check(page, "ar-introduce");
  await page.locator("form button[type=submit]").click();
  await page.waitForURL("**/createservice");
  await page.locator(".sf select").first().waitFor();
  expect((await page.locator(".sf select").first().inputValue()) === "Construction & Crafts", "the service form starts from the field already given");
  await check(page, "ar-service-form");
  await page.context().close();
});

await browser.close();
if (errors.length) {
  console.error(`script errors:\n${errors.join("\n")}`);
  process.exit(1);
}
console.log("Onboarding: all journeys passed");
