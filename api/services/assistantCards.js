// What the site itself puts under the assistant's reply: real listings, a project draft, the agent
// that does the task, or what waits on the person. It is worked out here from the question, with or
// without an AI model, so nothing in a card can be invented; and a card only shows or prepares.
// Hiring, paying, publishing and running stay on their own pages, behind their own buttons.
//
// No card goes to the AI provider. The model is told which kinds of cards are shown (cardNotes),
// never what they hold: "what waits on you" is private, and the listings are the site's to show.
import env from "../config/env.js";
import { WILAYAS, slugify } from "../config/catalog.js";
import Gig from "../models/gig.model.js";
import { AGENTS } from "./agents/registry.js";
import { normalize } from "./ai/lexicon.js";
import { analyzeWithRules } from "./ai/requirements.js";
import { findNear } from "./geoSearch.js";
import { priceGuide } from "./landing.js";
import { namedIn } from "./search.js";
import { attachUsers } from "./users.js";
import { waitingFor } from "./waiting.js";

const SHOWN = 3;

// Read on normalised text: no accents, one form of alef and of ta marbuta (services/ai/lexicon.js).
const start = (list) => new RegExp(`(?<![\\p{L}])(${list})`, "u");
const word = (list) => new RegExp(`(?<![\\p{L}])(${list})(?![\\p{L}])`, "u");
const WANTS = start(
  "find|look(ing)? for|i need|we need|need an?|i want|we want|i('m| am) looking|search|hire|recommend|who (can|does|could)|(is|are) there|do you have|" +
  "(re)?cherch|j'ai besoin|besoin d|trouv|je veux|je voudrais|j'aimerais|nous voulons|engager|recommand|qui peut|y a-t-il|avez-vous|" +
  "ابحث|احتاج|نحتاج|اريد|نريد|بغيت|نبغي|حاب|حابه|نحوس|لقي|نلقي|من يستطيع|من يمكنه|شكون|هل يوجد|هل هناك|كاين"
);
const ASKS = start("how|what|why|when|where|which|can i|is|are|does|do|comment|pourquoi|quand|quel|combien|ou|est-ce|puis-je|que|qu'|كيف|ما|ماذا|لماذا|متي|هل|كم|وين|اين|شحال|علاش|كيفاش");
// The person wants to sell or publish. "A website to sell my products" is a need, not this.
const OFFERS = start(
  "(i want|i'd like|i would like|how (do|can|could) i|can i) (to )?(start )?(sell|offer|publish|becom)|start selling|becom\\w+ an? (seller|freelancer|supervisor)|^sell(ing)? my (services?|skills?|work)|publish (a|my) (services?|products?)|" +
  "(je veux|je voudrais|j'aimerais|je souhaite|comment|puis-je) (vendre|proposer|publier|devenir)|devenir (vendeu|freelance|supervis)|^(vendre|proposer) (mes|un) (services?|competences?)|publier (un|mon|mes) (services?|produits?)|" +
  "(اريد|كيف|هل يمكنني|حاب|بغيت|نحب|كيفاش) (ان )?(ا|ن)(بيع|نشر|عرض|قدم|صبح)|^(ا|ن)?بيع خدمات?ي|(ا|ن)صبح بائع"
);
const COST = word("how much|prices?|costs?|rates?|combien|prix|tarifs?|coute|cout|كم|بكم|سعر|اسعار|شحال|تكلفه|ثمن");
const HERE = word("near me|nearby|around here|pres de (moi|chez moi)|proche|dans mon quartier|قريب( مني)?|قريبه مني|حدايا");
const BOTH = /(?<!\p{L})(and|et|plus)(?!\p{L})| و/u;
const PROJECT = word("projects?|projets?|مشروع|team|equipe|فريق");
const MINE = new RegExp(
  "waiting (on|for) me|waits? (on|for) me|to.?do list|what (should|do|must) i (do|need to do|have to do)( now| next| today)?\\s*[?.!]*$|" +
  "\\bmy (orders?|projects?|tasks?|deliver\\w+|appointments?|bookings?|messages?|proposals?)\\b|" +
  "m'attend|en attente|\\b(mes|ma|mon) (commandes?|projets?|taches?|rendez|messages?|propositions?|livraisons?)|que (dois|faut|me reste)|" +
  "طلباتي|طلبيتي|مشاريعي|مشروعي|مواعيدي|رسائلي|مهامي|عروضي|ينتظرني|علي ان افعل|واش لازم|واش يستني",
  "u"
);

/** Which agent does the task the question describes. */
const AGENT_TASKS = [
  ["data-analyst", /\b(excel|csv|spreadsheet|tableur)\b|sales (list|table|report|data|figures)|(liste|rapport|tableau|fichier) (des|de) ventes|جدول (ال)?مبيعات|تقرير (ال)?مبيعات|اكسل|تحليل (ال)?(بيانات|مبيعات)/u],
  ["document-reader", /cahier des charges|specifications? (document|sheet)|tender|appels? d'offres?|requirements? (from|in|of|out)|extrai\w+ .{0,20}exigences|دفتر (ال)?شروط|استخراج (ال)?متطلبات/u],
  ["delivery-checker", /(check|compare|verif\w*|control\w*) .{0,30}(delivery|deliverable|livraison|livrable|what (i|we) (got|received))|(تحقق|قارن|مقارنه|افحص).{0,30}تسليم/u],
];

const service = (g) => ({
  _id: String(g._id), title: g.title, price: g.startingPrice || null, onQuote: Boolean(g.priceOnQuote), location: g.location || "",
  distanceKm: g.distanceKm ?? null, rating: g.starNumber ? Math.round((g.totalStars / g.starNumber) * 10) / 10 : null, reviews: g.starNumber || 0,
  seller: g.seller ? { fname: g.seller.fname, img: g.seller.img || "" } : null,
});

const servicesCard = async (trade, wilaya, withPrices) => {
  const filter = { isActive: true, category: trade.category, subCategory: trade.subCategory };
  const sort = { starNumber: -1, createdAt: -1 };
  const near = wilaya && (await findNear(Gig, filter, { near: wilaya }, { fields: "location", sort, skip: 0, limit: SHOWN }));
  const [docs, total, guide] = await Promise.all([
    near ? near.docs : Gig.find(filter).sort(sort).limit(SHOWN),
    near ? near.total : Gig.countDocuments(filter),
    withPrices ? priceGuide({ category: trade.category, subCategory: trade.subCategory }) : null,
  ]);
  return {
    kind: "services",
    trade: { category: trade.category, subCategory: trade.subCategory },
    wilaya: wilaya || "",
    total,
    items: (await attachUsers(docs)).map(service),
    prices: guide?.prices || null,
    to: `/services/${slugify(trade.subCategory)}${wilaya ? `/${slugify(wilaya)}` : ""}`,
  };
};

/** The words as the person wrote them, for a phrase that was found in the normalised text. */
const asWritten = (question, phrase) => {
  if (!phrase) return "";
  const words = question.trim().split(/\s+/);
  for (let size = 1; size <= Math.min(words.length, 12); size++)
    for (let i = 0; i + size <= words.length; i++) {
      const part = words.slice(i, i + size).join(" ");
      if (normalize(part).includes(phrase)) return part.replace(/^[\p{P}\s]+|[\p{P}\s]+$/gu, "");
    }
  return phrase;
};

const draftCard = (question, lang) => {
  const { facts, draft } = analyzeWithRules({ title: "", description: question, uiLanguage: lang });
  if (!draft.category) return null;
  return {
    kind: "project",
    text: question,
    category: draft.category,
    subCategory: draft.subCategory,
    roles: draft.roles.map((r) => r.title),
    budget: facts.budget,
    deadline: asWritten(question, draft.deadline || facts.deadline),
    wilaya: draft.location,
  };
};

/** The cards for one question; none when the question is about something else. `home`: the person's own wilaya. */
export const cardsFor = async ({ question, lang = "en", userId = null, home = "" }) => {
  const text = normalize(question);
  if (userId && MINE.test(text)) return [{ kind: "waiting", items: await waitingFor(userId) }];

  const cards = [];
  if (env.AGENTS_ENABLED) {
    const code = AGENT_TASKS.find(([, rx]) => rx.test(text))?.[0];
    const agent = code && AGENTS.find((a) => a.code === code);
    if (agent) cards.push({ kind: "agent", code, name: agent.name, summary: agent.summary });
  }

  const { trades, wilaya: named } = namedIn(question);
  const wilaya = named || (HERE.test(text) && WILAYAS.includes(home) ? home : "");
  const wants = WANTS.test(text);
  const cost = COST.test(text);
  const short = text.split(" ").length <= 6;
  if (cards.length && !wants) return cards;
  if (!trades.length || OFFERS.test(text) || !(wants || cost || (short && !ASKS.test(text)))) return cards;
  // Several trades, or a need told at length, is a project; one trade is a service to choose
  if (wants && text.length >= 30 && (PROJECT.test(text) || text.length > (trades.length > 1 ? 45 : 90))) {
    const draft = draftCard(question, lang);
    if (draft) cards.push(draft);
  }
  if (trades.length > 1 && cards.some((c) => c.kind === "project")) return cards;
  const [first, second] = await Promise.all(trades.slice(0, 2).map((trade) => servicesCard(trade, wilaya, cost)));
  // "a plumber and an electrician" are two needs; "wedding photographer" is one that names two trades,
  // and the trade people offer here is the useful one
  if (second && BOTH.test(text)) cards.push(first, second);
  else cards.push(!first.total && second?.total ? second : first);
  return cards;
};

/** What the model is told about them: kinds only, so it can point at them without repeating or guessing. */
export const cardNotes = (cards) =>
  cards.map((c) => ({
    services: `a list of the ${c.trade?.subCategory} services published on the site${c.wilaya ? `, nearest to ${c.wilaya} first` : ""} (${c.total ? "there are some" : "there are none yet; suggest posting a project"})`,
    project: "a project draft made from the visitor's own words, with a button that opens it in the project form",
    agent: `the ${c.name} AI agent, with a button to prepare a run`,
    waiting: "the list of what waits on this person in their account, which you cannot see",
  })[c.kind]);

// The reply when no model answers: one sentence for the first card
const INTRO = {
  services: {
    some: { en: "Here is what is published for this on FreelySlah.", fr: "Voici ce qui est publié pour cela sur FreelySlah.", ar: "هذا ما هو منشور لهذا الطلب على FreelySlah." },
    none: { en: "Nobody offers this here yet. You can post what you need, and people who do it can answer.", fr: "Personne ne propose encore cela ici. Vous pouvez publier votre besoin : les personnes qui le font pourront répondre.", ar: "لا أحد يعرض هذه الخدمة هنا بعد. يمكنك نشر ما تحتاجه ليجيبك من يقدّمها." },
  },
  project: { en: "This looks like a project. I prepared a draft from your words; you check it, change it and publish it yourself.", fr: "Cela ressemble à un projet. J’ai préparé un brouillon à partir de vos mots : vous le vérifiez, le modifiez et le publiez vous-même.", ar: "يبدو هذا مشروعًا. أعددت مسودة من كلماتك: تراجعها وتعدّلها وتنشرها بنفسك." },
  agent: { en: "An AI agent does this. You see exactly what it will read, and nothing runs before you approve it.", fr: "Un agent IA fait cela. Vous voyez exactement ce qu’il va lire, et rien ne s’exécute avant votre accord.", ar: "يوجد وكيل ذكاء اصطناعي يقوم بهذا. ترى بالضبط ما سيقرؤه، ولا يعمل شيء قبل موافقتك." },
  waiting: {
    some: { en: "Here is what waits on you right now.", fr: "Voici ce qui vous attend en ce moment.", ar: "هذا ما ينتظرك الآن." },
    none: { en: "Nothing waits on you right now.", fr: "Rien ne vous attend en ce moment.", ar: "لا شيء ينتظرك الآن." },
  },
};
export const cardIntro = (cards, lang = "en") => {
  const [first] = cards;
  if (!first) return null;
  const say = INTRO[first.kind];
  const text = say.some ? (first.items.length ? say.some : say.none) : say;
  return text[lang] || text.en;
};
