// Requirements analysis: language detection, the multilingual lexicon, clarification questions and
// answers, and the provider path (with a fake provider, so no external calls and no key needed).
import { test, before, after, afterEach } from "node:test";
import assert from "node:assert/strict";
import { setupDb, teardownDb, newUser } from "./helpers.js";
import { detectLanguage, findAmounts, findConcepts, findWilaya, canonicalSkill } from "../services/ai/lexicon.js";
import { analyzeRequirements } from "../services/ai/index.js";
import { setProviderForTests } from "../services/ai/providers.js";

before(setupDb);
after(teardownDb);
afterEach(() => setProviderForTests(undefined));

test("language detection: English, French, Arabic, Darija in Arabic script and in arabizi", () => {
  assert.equal(detectLanguage("We need a website for our bakery").language, "en");
  assert.equal(detectLanguage("Je veux un site pour ma boutique avec paiement à la livraison").language, "fr");
  assert.equal(detectLanguage("أحتاج إلى موقع إلكتروني لمتجري").language, "ar");
  assert.deepEqual(detectLanguage("بغيت سيت ويب للحانوت تاعي"), { language: "darija", script: "arab" });
  assert.deepEqual(detectLanguage("salam, n7eb site ta3 vente l7wayej, chhal?"), { language: "darija", script: "latn" });
});

test("the same need is recognised in every language", () => {
  for (const text of ["I need a plumber for a leak", "Je cherche un plombier pour une fuite", "أحتاج سباكاً لإصلاح تسرب", "نحوس على بلومبي", "n7eb plombi"]) {
    assert.ok(findConcepts(text).some((c) => c.id === "plumbing"), text);
  }
  // A store is also a website: one developer role, not two
  const ids = findConcepts("Je veux un site e-commerce").map((c) => c.id);
  assert.ok(ids.includes("ecommerce") && !ids.includes("web"));
  // "kitchen" alone isn't carpentry; "app" inside a French word isn't a mobile app
  assert.equal(findConcepts("تسرب الماء في المطبخ").some((c) => c.id === "carpentry"), false);
  assert.equal(findConcepts("un appartement à repeindre").some((c) => c.id === "mobile"), false);
  assert.equal(canonicalSkill("ReactJS"), "React");
  assert.equal(canonicalSkill("ترجمة"), "Translation");
});

test("wilayas and amounts, including the colloquial million", () => {
  assert.equal(findWilaya("بغيت دهان في وهران"), "Oran");
  assert.equal(findWilaya("à Béjaïa centre"), "Béjaïa");
  assert.equal(findWilaya("travail à Alger"), "Algiers");
  assert.equal(findWilaya("خدمة في الجزائر"), null); // the country, not the capital
  assert.deepEqual(findAmounts("budget 150 000 DA").map((a) => a.amount), [150000]);
  assert.deepEqual(findAmounts("80k").map((a) => a.amount), [80000]);
  assert.deepEqual(findAmounts("ميزانية 2 مليون دج").map((a) => a.amount), [2000000]);
  const [m] = findAmounts("budget 15 melyoun");
  assert.equal(m.ambiguous, true);
  assert.equal(m.amount, 150000); // million centimes
  assert.equal(m.alternative, 15000000);
});

test("analysis asks in the client's language and answers remove the questions", async () => {
  const client = await newUser();
  const brief = {
    title: "Boutique en ligne pour mes caftans",
    description: "Je veux un site e-commerce pour vendre mes caftans à Oran. Budget 15 millions.",
  };
  assert.equal((await client.agent.post("/api/ai/analyze").send({ title: "x" })).status, 400);
  const r1 = await client.agent.post("/api/ai/analyze").send(brief);
  assert.equal(r1.status, 200, JSON.stringify(r1.body));
  const a = r1.body;
  assert.equal(a.language, "fr");
  assert.equal(a.source, "rules");
  assert.equal(a.constraints.budget, null);
  assert.deepEqual(a.constraints.budgetOptions, [150000, 15000000]);
  assert.equal(a.constraints.location, "Oran");
  assert.equal(a.questions[0].id, "budget_unit");
  assert.equal(a.questions[0].options.length, 2);
  assert.match(a.questions[0].question, /Voulez-vous dire/);
  assert.ok(a.questions.some((q) => q.id === "payments"));
  assert.ok(a.questions.length <= 5);
  assert.ok(a.checklist.find((c) => c.id === "budget").ok === false);

  const r2 = await client.agent.post("/api/ai/analyze").send({
    ...brief,
    answers: [
      { id: "budget_unit", answer: a.questions[0].options[0] },
      { id: "payments", answer: "Paiement à la livraison" },
    ],
  });
  const b = r2.body;
  assert.equal(b.constraints.budget, 150000);
  assert.equal(b.questions.some((q) => ["budget_unit", "payments", "budget"].includes(q.id)), false);
  assert.ok(b.roles.reduce((s, r) => s + r.budget, 0) <= 150000);
  assert.equal(b.roles.reduce((s, r) => s + r.budgetShare, 0), 100);
});

test("answers appended to the brief: our question counts only after a yes", async () => {
  const brief = "Je veux la boutique en ligne de mon magasin de vêtements : site e-commerce, logo et photos des produits. Budget 150 000 DA.";
  const q = "Avez-vous besoin d'hébergement et de maintenance après la livraison ?";
  const roles = async (answer) =>
    (await analyzeRequirements({ title: "Boutique en ligne", description: `${brief}\n\n${q}\n→ ${answer}` })).roles.map((r) => r.title);
  const devops = (titles) => titles.some((t) => /DevOps/.test(t));
  assert.ok(!devops(await roles("Non, nous avons déjà un hébergeur")), "a no doesn't add a hosting role");
  assert.ok(!devops(await roles("Français et arabe")), "another answer only counts for itself");
  assert.ok(devops(await roles("Oui")), "a yes means the question's subject is needed");
  const ar = await analyzeRequirements({ title: "متجر", description: "بغيت متجر الكتروني للملابس مع الدفع عند الاستلام.\nهل تحتاج إلى استضافة وصيانة؟\n→ لا" });
  assert.ok(!devops(ar.roles.map((r) => r.title)) && !ar.roles.some((r) => /استضافة/.test(r.title)), "the same in Arabic");
});

test("Darija briefs get Darija questions; on-site work asks for the wilaya", async () => {
  const arab = await analyzeRequirements({ title: "دهان", description: "بغيت دهان يصبغلي الدار، شحال يخلص؟" });
  assert.equal(arab.language, "darija");
  assert.equal(arab.constraints.onSite, true);
  const loc = arab.questions.find((q) => q.id === "location");
  assert.match(loc.question, /أنهي ولاية/);
  const after = await analyzeRequirements({ title: "دهان", description: "بغيت دهان يصبغلي الدار، شحال يخلص؟", answers: [{ id: "location", answer: "وهران" }] });
  assert.equal(after.constraints.location, "Oran");
  assert.equal(after.questions.some((q) => q.id === "location"), false);

  const latn = await analyzeRequirements({ title: "site", description: "salam n7eb site ta3 vente online l les robes kabyles" });
  assert.deepEqual([latn.language, latn.script], ["darija", "latn"]);
  assert.match(latn.questions.find((q) => q.id === "budget").question, /Ch7al/);
});

test("a provider's output is validated and clamped; the facts' questions can't be skipped", async () => {
  let seen;
  setProviderForTests({
    name: "fake",
    structured: async (req) => {
      seen = req;
      return {
        summary: "Store",
        deliverables: ["Online store"],
        skills: ["reactjs", "node.js", "Logo Design"],
        category: "Not a category",
        subCategory: "x",
        scopeLevel: "expert",
        teamRecommended: true,
        roles: Array.from({ length: 9 }, (_, i) => ({ title: `Role ${i}`, skills: ["reactjs"], budgetShare: 50, description: "" })),
        supervisorRecommended: true,
        onSite: true,
        location: "Atlantis",
        deadline: "",
        questions: [
          { id: "payments", question: "How will customers pay?", why: "", options: [] },
          { id: "content", question: "Do you have photos?", why: "", options: [] },
        ],
        risks: ["r1"],
      };
    },
  });
  const r = await analyzeRequirements({
    title: "Store",
    description: "I want an online store and a photographer for the products.",
    budget: 99999,
    answers: [{ id: "payments", answer: "Cash on delivery" }],
  });
  assert.equal(r.source, "ai");
  assert.equal(r.provider, "fake");
  assert.equal(r.category, "");
  assert.deepEqual(r.skills.slice(0, 2), ["React", "Node.js"]);
  assert.equal(r.roles.length, 6);
  assert.equal(r.roles.reduce((s, x) => s + x.budgetShare, 0), 100);
  assert.ok(r.roles.reduce((s, x) => s + x.budget, 0) <= 99999);
  assert.equal(r.constraints.location, null); // not a wilaya
  assert.equal(r.questions.some((q) => q.id === "payments"), false); // already answered
  assert.ok(r.questions.some((q) => q.id === "location")); // on-site, no wilaya: always asked
  // The prompt carries the brief and the answers, and asks for the client's language
  assert.match(seen.prompt, /online store/);
  assert.match(seen.prompt, /payments: Cash on delivery/);
  assert.match(seen.system, /English/);
});

test("any provider failure falls back to the rules", async () => {
  const brief = { title: "Logo", description: "I need a logo for my bakery in Blida." };
  for (const structured of [async () => null, async () => ({ summary: 3 }), async () => Promise.reject(new Error("timeout"))]) {
    setProviderForTests({ name: "fake", structured });
    const r = await analyzeRequirements(brief);
    assert.equal(r.source, "rules");
    assert.ok(r.skills.includes("Logo Design"));
  }
});

test("the interface language decides only when the brief gives no signal", async () => {
  assert.equal(detectLanguage("Logo 2025", "fr").language, "fr");
  assert.equal(detectLanguage("Logo 2025", "ar").language, "en"); // Latin text: stays Latin-script
  assert.equal(detectLanguage("I need a logo for my shop", "fr").language, "en"); // the text wins
  assert.equal(detectLanguage("Je veux un logo", "en").language, "fr");
  const r = await analyzeRequirements({ title: "Logo", description: "Logo Bakery 2025", uiLanguage: "fr" });
  assert.equal(r.language, "fr");
});
