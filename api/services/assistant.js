// The site assistant: the help chat available on every page.
//
// It answers questions about FreelySlah and points to the right page. It never acts on the user's
// behalf (no orders, payments, messages or account changes). The AI model never sees private records:
// the only context it gets is the page path, the interface language and whether the visitor is signed
// in, buying or selling, plus their first name. Listings, project drafts and "what waits on me" are
// cards the site adds under the reply (assistantCards.js); the model only knows they are shown.
//
// Providers are OpenAI-compatible chat endpoints tried in order (env.ASSISTANT_PROVIDERS). A provider
// that fails before sending any text hands over to the next one; when all fail, or none is
// configured, the reply comes from the built-in help topics below, so the chat always answers.
import env from "../config/env.js";
import { log } from "./log.js";
import { cardIntro, cardNotes } from "./assistantCards.js";

/** Pages the assistant may link to. Any other link in a model's reply is shown as plain text. */
export const SITE_PAGES = [
  ["/createproject", "Post a project: describe it, get a team proposal of people and AI agents"],
  ["/findtalent", "Find freelancers by skill, wilaya, rating and price"],
  ["/services", "Every service category and trade"],
  ["/saved", "Saved services, products and professionals"],
  ["/findservice", "Browse fixed-price services (online or on site)"],
  ["/findservice?mode=onsite", "Local services that come to you (plumbing, tailoring, electrical, moving…)"],
  ["/agents", "AI agents catalog: what each agent does, its limits and price"],
  ["/supervisors", "Find a supervisor who reviews work and milestones for you"],
  ["/findjob", "Browse open projects to send proposals (freelancers)"],
  ["/findproduct", "Shop products from local sellers"],
  ["/become-seller", "Start selling: become a freelancer or a shop"],
  ["/createservice", "Publish a service (sellers)"],
  ["/manageprojects", "Your posted projects, proposals and teams (clients)"],
  ["/manageservices", "Your services (sellers)"],
  ["/orders", "Your orders, deliveries, revisions and disputes"],
  ["/appointments", "Visits and appointments"],
  ["/message", "Messages with clients, freelancers and teams"],
  ["/notifications", "Notifications"],
  ["/wallet", "Earnings and withdrawals (sellers)"],
  ["/settings", "Account settings"],
  ["/settings/password-security", "Password, two-factor authentication and email verification"],
  ["/settings/billing-payments", "Payment methods"],
  ["/shopcart", "Shopping cart"],
  ["/signup", "Create an account"],
  ["/login", "Sign in"],
  ["/forgot-password", "Reset a forgotten password"],
  ["/help", "Help centre and frequently asked questions"],
  ["/contactus", "Contact the FreelySlah team"],
  ["/aboutus", "About FreelySlah"],
  ["/terms", "Terms of use"],
  ["/privacy", "Privacy policy"],
];
const ALLOWED = new Set(SITE_PAGES.map(([p]) => p));

const LANG_NAMES = { en: "English", fr: "French", ar: "Arabic" };

export function systemPrompt({ lang = "en", page = "/", user = null, cards = [] } = {}) {
  const who = !user
    ? "The visitor is not signed in."
    : `The visitor is signed in${user.fname ? ` as ${user.fname}` : ""}, currently in ${user.isSeller ? "selling (freelancer) mode" : "buying (client) mode"}${user.role === "admin" ? " and is an administrator" : ""}.`;
  return [
    "You are the FreelySlah assistant, the help chat on the FreelySlah website.",
    "FreelySlah is an Algerian-born marketplace where clients bring together human freelancers and AI agents on one project: they describe a project, receive a proposed team (people, and AI agents for the roles an agent fully covers; always at least one person) with a schedule and budget split, work in a shared workspace, review deliveries and pay per milestone. It also lists fixed-price services (online or on site, with distance), a products shop, supervisors who review work, and appointments for local visits.",
    `Facts you can rely on: payments are held by the platform and released when the client accepts a delivery; in this version payments run in test mode only, no real money moves. Payment methods offered are EDAHABIA/CIB cards and cash on delivery for products. ${env.EMAIL_VERIFICATION_REQUIRED ? "Accounts need a verified email to order, post projects or send proposals. " : ""}The interface is available in English, French and Arabic. The AI agents are labelled with what they can and cannot do; the requirements analysis can work with built-in rules when no model is connected.`,
    `Pages you may link to (use exactly these paths, as markdown links like [Find talent](/findtalent)):\n${SITE_PAGES.map(([p, d]) => `- ${p}: ${d}`).join("\n")}`,
    who,
    cards.length ? `Under your answer the site itself already shows: ${cardNotes(cards).join("; ")}. Refer to it in one short sentence ("see below"). Don't list, describe or guess what it holds.` : "",
    `The visitor is currently on the page ${String(page).slice(0, 120)}.`,
    `Answer in ${LANG_NAMES[lang] || "the visitor's language"} unless the visitor writes in another language, then use theirs (Algerian Darija is welcome).`,
    "Rules: be warm, concrete and brief (at most about 120 words; short steps or bullets when useful). Never invent prices, people, reviews, policies or features. If you don't know, say so and suggest the help centre or the contact page. You cannot take actions, see the visitor's orders, messages or account, or contact anyone: explain where they can do it themselves. Never say that you hired, ordered, paid, published or sent anything. Never ask for passwords, card numbers or one-time codes. Decline requests unrelated to FreelySlah, freelancing, hiring or the site, politely, in one sentence.",
  ].filter(Boolean).join("\n\n");
}

/** Keeps only links to known site pages; everything else becomes plain text. */
export function cleanLinks(text) {
  return String(text).replace(/\[([^\]]{1,80})\]\(([^)\s]{1,200})\)/g, (all, label, href) => (ALLOWED.has(href) ? all : label));
}

// ---------- built-in help topics (no provider, or every provider failed) ----------
const TOPICS = [
  {
    rx: /(post|create|start|publish|new).{0,20}(project|job|mission)|projet|مشروع|team|équipe|فريق/i,
    en: "To start a project, open [Post a project](/createproject). Describe what you need in your own words: FreelySlah proposes a team, with a schedule and a budget split. An AI agent can take a role it fully covers; the others go to people. You can adjust it before inviting anyone.",
    fr: "Pour démarrer un projet, ouvrez [Publier un projet](/createproject). Décrivez votre besoin avec vos mots : FreelySlah propose une équipe, avec un planning et un budget réparti. Un agent IA peut prendre un rôle qu’il couvre entièrement ; les autres vont à des personnes. Vous pouvez l’ajuster avant d’inviter qui que ce soit.",
    ar: "لبدء مشروع، افتح [نشر مشروع](/createproject). صِف ما تحتاجه بكلماتك، وسيقترح عليك FreelySlah فريقًا مع جدول زمني وتقسيم للميزانية. يمكن لوكيل ذكاء اصطناعي أن يتولى دورًا يغطيه بالكامل، وتبقى الأدوار الأخرى للمستقلين. يمكنك تعديله قبل دعوة أي شخص.",
  },
  {
    rx: /pay|payment|escrow|money|refund|paiement|rembours|argent|دفع|الدفع|فلوس|استرجاع/i,
    en: "Payments are held by the platform and released to the freelancer only when you accept the delivery, milestone by milestone. In this version payments run in test mode: no real money moves. Your orders and any dispute are in [Orders](/orders).",
    fr: "Les paiements sont conservés par la plateforme et versés au freelance seulement quand vous acceptez la livraison, jalon par jalon. Dans cette version, les paiements sont en mode test : aucun argent réel ne circule. Vos commandes et litiges sont dans [Commandes](/orders).",
    ar: "تحتفظ المنصة بالمدفوعات ولا تُحوَّل إلى المستقل إلا عند قبولك للتسليم، مرحلةً بمرحلة. في هذه النسخة تعمل المدفوعات في وضع الاختبار ولا تُنقل أموال حقيقية. طلباتك وأي نزاع تجدها في [الطلبات](/orders).",
  },
  {
    rx: /sell|freelanc|seller|earn|work|vendre|vendeur|travail|بيع|بائع|مستقل|خدمة/i,
    en: "To offer your skills, open [Become a seller](/become-seller) and complete your profile. Then [publish a service](/createservice) or browse [open projects](/findjob) and send proposals. Your earnings are in [Earnings](/wallet).",
    fr: "Pour proposer vos compétences, ouvrez [Devenir vendeur](/become-seller) et complétez votre profil. Ensuite [publiez un service](/createservice) ou parcourez les [projets ouverts](/findjob) pour envoyer des propositions. Vos revenus sont dans [Revenus](/wallet).",
    ar: "لعرض مهاراتك، افتح [كن بائعًا](/become-seller) وأكمل ملفك الشخصي. ثم [انشر خدمة](/createservice) أو تصفّح [المشاريع المفتوحة](/findjob) وأرسل عروضك. أرباحك في [الأرباح](/wallet).",
  },
  {
    rx: /agent|ai\b|ia\b|ذكاء|robot/i,
    en: "The AI agents do four well-defined tasks: turn a brief into a plan, read a specification for its requirements, dates and amounts, add up and check a table (Excel or CSV), and compare a delivery with your requirements. The [AI agents catalog](/agents) says what each one can and cannot do. Nothing runs before you approve it, and you review every result.",
    fr: "Les agents IA font quatre tâches bien définies : transformer un brief en plan, relever les exigences, dates et montants d’un cahier des charges, vérifier et additionner un tableau (Excel ou CSV), et comparer une livraison à vos exigences. Le [catalogue des agents IA](/agents) indique ce que chacun sait faire et ses limites. Rien ne s’exécute sans votre accord, et vous vérifiez chaque résultat.",
    ar: "يؤدي وكلاء الذكاء الاصطناعي أربع مهام محددة: تحويل الموجز إلى خطة، واستخراج المتطلبات والتواريخ والمبالغ من دفتر الشروط، وفحص جدول وحساب مجاميعه (Excel أو CSV)، ومقارنة التسليم بمتطلباتك. يوضح [دليل الوكلاء](/agents) ما يستطيعه كل وكيل وحدوده. لا يعمل أي وكيل قبل موافقتك، وأنت تراجع كل نتيجة.",
  },
  {
    rx: /password|login|sign ?in|account|verify|mot de passe|connexion|compte|كلمة|حساب|دخول/i,
    en: "Forgot your password? Use [Reset password](/forgot-password). Email verification, password and two-factor settings are in [Password and security](/settings/password-security).",
    fr: "Mot de passe oublié ? Utilisez [Réinitialiser le mot de passe](/forgot-password). La vérification de l’e-mail, le mot de passe et la double authentification sont dans [Mot de passe et sécurité](/settings/password-security).",
    ar: "نسيت كلمة المرور؟ استخدم [استعادة كلمة المرور](/forgot-password). التحقق من البريد وكلمة المرور والمصادقة الثنائية في [كلمة المرور والأمان](/settings/password-security).",
  },
  {
    rx: /near|local|plumb|electric|tailor|visit|proche|plombier|خياط|سباك|كهرباء|قريب/i,
    en: "For work at your place, browse [services near you](/findservice?mode=onsite): each listing shows how far the professional travels. You can book a visit and follow it in [Appointments](/appointments).",
    fr: "Pour un travail chez vous, parcourez les [services près de chez vous](/findservice?mode=onsite) : chaque annonce indique la distance de déplacement. Vous pouvez réserver une visite et la suivre dans [Rendez-vous](/appointments).",
    ar: "للأعمال في منزلك، تصفّح [الخدمات القريبة منك](/findservice?mode=onsite): تُظهر كل خدمة المسافة التي يتنقل إليها المحترف. يمكنك حجز زيارة ومتابعتها في [المواعيد](/appointments).",
  },
];
const FALLBACK = {
  en: "I can help you post a project, find freelancers or AI agents, understand payments, or start selling. Try asking one of those, or see the [help centre](/help). For anything about your account, the team is on the [contact page](/contactus).",
  fr: "Je peux vous aider à publier un projet, trouver des freelances ou des agents IA, comprendre les paiements ou commencer à vendre. Posez une de ces questions, ou consultez le [centre d’aide](/help). Pour votre compte, l’équipe est sur la [page contact](/contactus).",
  ar: "يمكنني مساعدتك في نشر مشروع، أو إيجاد مستقلين أو وكلاء ذكاء اصطناعي، أو فهم المدفوعات، أو البدء في البيع. اسألني عن أحدها أو زر [مركز المساعدة](/help). ولأي أمر يخص حسابك، الفريق في [صفحة التواصل](/contactus).",
};

export function ruleReply(question, lang = "en") {
  const l = ["en", "fr", "ar"].includes(lang) ? lang : "en";
  const topic = TOPICS.find((x) => x.rx.test(question || ""));
  return (topic || FALLBACK)[l] || (topic || FALLBACK).en;
}

// ---------- providers ----------
const PROVIDERS = {
  inception: () =>
    env.INCEPTION_API_KEY && {
      name: "inception",
      url: `${env.INCEPTION_BASE_URL}/chat/completions`,
      key: env.INCEPTION_API_KEY,
      body: { model: env.INCEPTION_MODEL, reasoning_effort: "instant" },
    },
  nvidia: () =>
    env.NVIDIA_API_KEY && {
      name: "nvidia",
      url: `${env.NVIDIA_BASE_URL}/chat/completions`,
      key: env.NVIDIA_API_KEY,
      body: { model: env.NVIDIA_MODEL, chat_template_kwargs: { enable_thinking: false } },
    },
};

let override;
/** Tests inject fake providers: [{ name, stream: async function*(messages) }] or []. undefined restores. */
export const setAssistantProvidersForTests = (list) => {
  override = list;
};

const configured = () => {
  if (override !== undefined) return override;
  return env.ASSISTANT_PROVIDERS.filter((n) => n !== "rules").map((n) => PROVIDERS[n]?.()).filter(Boolean);
};

export const assistantStatus = () => {
  const list = configured();
  return { enabled: true, model: list.length ? "live" : "help-topics", providers: list.map((p) => p.name) };
};

/** Streams an OpenAI-compatible chat completion, yielding text pieces. */
async function* openAiStream(p, messages, signal) {
  const res = await fetch(p.url, {
    method: "POST",
    headers: { Authorization: `Bearer ${p.key}`, "Content-Type": "application/json", Accept: "text/event-stream" },
    body: JSON.stringify({ ...p.body, messages, stream: true, max_tokens: 700, temperature: 0.4 }),
    signal,
  });
  if (!res.ok || !res.body) throw new Error(`${p.name} answered ${res.status}`);
  const decoder = new TextDecoder();
  let buffer = "";
  for await (const chunk of res.body) {
    buffer += decoder.decode(chunk, { stream: true });
    let nl;
    while ((nl = buffer.indexOf("\n")) >= 0) {
      const line = buffer.slice(0, nl).trim();
      buffer = buffer.slice(nl + 1);
      if (!line.startsWith("data:")) continue;
      const data = line.slice(5).trim();
      if (data === "[DONE]") return;
      try {
        const piece = JSON.parse(data).choices?.[0]?.delta?.content;
        if (piece) yield piece;
      } catch {
        /* keep-alive or partial line */
      }
    }
  }
}

/**
 * Answers the conversation, calling onDelta(text) as the reply arrives.
 * Returns { provider, text }. Never throws for provider problems: it falls back to the help topics.
 */
export async function reply({ messages, lang, page, user, cards = [] }, onDelta, { signal } = {}) {
  const system = { role: "system", content: systemPrompt({ lang, page, user, cards }) };
  const convo = [system, ...messages];
  for (const p of configured()) {
    let sent = "";
    const timeout = AbortSignal.timeout(env.ASSISTANT_TIMEOUT_MS);
    const combined = signal ? AbortSignal.any([signal, timeout]) : timeout;
    try {
      const stream = p.stream ? p.stream(convo) : openAiStream(p, convo, combined);
      for await (const piece of stream) {
        sent += piece;
        onDelta(piece);
      }
      if (sent.trim()) return { provider: p.name, text: sent };
    } catch (err) {
      if (signal?.aborted) return { provider: p.name, text: sent };
      log.warn("assistant provider failed", { provider: p.name, err: err.message });
      // Text already shown can't be taken back: finish with what was sent
      if (sent.trim()) return { provider: p.name, text: sent };
    }
  }
  const last = [...messages].reverse().find((m) => m.role === "user")?.content || "";
  const text = cardIntro(cards, lang) || ruleReply(last, lang);
  onDelta(text);
  return { provider: "help-topics", text };
}
