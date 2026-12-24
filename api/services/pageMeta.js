/**
 * Title, description and picture of a public page, written into index.html before it is sent.
 * Search engines and link previews (WhatsApp, Facebook, Messenger) read the page without running
 * the app, so without this every shared service or profile looks the same.
 * Only what a visitor can already see is used: paused items and closed accounts get the default.
 */
import mongoose from "mongoose";
import env from "../config/env.js";
import Gig from "../models/gig.model.js";
import Product from "../models/product.model.js";
import Project, { RECRUITING } from "../models/project.model.js";
import User from "../models/user.model.js";
import News from "../models/news.model.js";
import { slugify } from "../config/catalog.js";
import { landingPaths, readLanding } from "./landing.js";

const SITE = "FreelySlah";
const LANGS = ["en", "fr", "ar"];
const IMAGE = "/scenes/team.webp";
/** Title and description of each fixed page. The browser app is translated; this is what search engines and previews read. */
const HOME = {
  en: [`${SITE}: freelancers, craftspeople and shops in Algeria`, "Find a freelancer, a craftsperson or a product in Algeria. Compare prices and reviews, follow the work, and approve it before the seller is paid."],
  fr: [`${SITE} : freelances, artisans et boutiques en Algérie`, "Trouvez un freelance, un artisan ou un produit en Algérie. Comparez les prix et les avis, suivez le travail et validez-le avant que le vendeur soit payé."],
  ar: [`${SITE}: مستقلون وحرفيون ومتاجر في الجزائر`, "اعثر على مستقل أو حرفي أو منتج في الجزائر. قارن الأسعار والتقييمات، وتابع العمل، ووافق عليه قبل أن يُدفع للبائع."],
};
const PAGES = {
  "/services": {
    en: ["All service categories", "Every trade on FreelySlah: home repairs, tutoring, design, web, events, transport and more, with prices and reviews."],
    fr: ["Toutes les catégories de services", "Tous les métiers sur FreelySlah : travaux, cours, design, web, événements, transport et plus, avec prix et avis."],
    ar: ["كل فئات الخدمات", "كل المهن على FreelySlah: أشغال المنزل والدروس والتصميم والويب والمناسبات والنقل وغيرها، مع الأسعار والتقييمات."],
  },
  "/findservice": {
    en: ["Services", "Services from independent professionals in Algeria: web, design, translation, plumbing, tailoring, moving and more."],
    fr: ["Services", "Des services de professionnels indépendants en Algérie : web, design, traduction, plomberie, couture, déménagement et plus."],
    ar: ["الخدمات", "خدمات من محترفين مستقلين في الجزائر: الويب والتصميم والترجمة والسباكة والخياطة ونقل الأثاث وغيرها."],
  },
  "/findjob": {
    en: ["Projects looking for a professional", "Open projects from clients in Algeria. Send a proposal with your price and your delay."],
    fr: ["Projets à la recherche d'un professionnel", "Des projets ouverts par des clients en Algérie. Envoyez une proposition avec votre prix et votre délai."],
    ar: ["مشاريع تبحث عن محترف", "مشاريع مفتوحة من عملاء في الجزائر. أرسل عرضًا بسعرك ومدة الإنجاز."],
  },
  "/findtalent": {
    en: ["Freelancers and craftspeople", "Profiles, skills, work and reviews of independent professionals in the 69 wilayas."],
    fr: ["Freelances et artisans", "Profils, compétences, réalisations et avis de professionnels indépendants dans les 69 wilayas."],
    ar: ["مستقلون وحرفيون", "ملفات ومهارات وأعمال وتقييمات محترفين مستقلين في 69 ولاية."],
  },
  "/findproduct": {
    en: ["Products from independent shops", "Bags, clothing, handmade work and electronics from independent shops, delivered in Algeria."],
    fr: ["Produits de boutiques indépendantes", "Sacs, vêtements, artisanat et électronique de boutiques indépendantes, livrés en Algérie."],
    ar: ["منتجات من متاجر مستقلة", "حقائب وملابس وأعمال يدوية وإلكترونيات من متاجر مستقلة، مع التوصيل في الجزائر."],
  },
  "/agents": {
    en: ["AI agents", "AI agents that plan, check and draft next to human professionals, with prices shown before you start."],
    fr: ["Agents IA", "Des agents IA qui planifient, vérifient et rédigent aux côtés de professionnels, avec le prix affiché avant de commencer."],
    ar: ["وكلاء الذكاء الاصطناعي", "وكلاء ذكاء اصطناعي يخططون ويراجعون ويكتبون إلى جانب المحترفين، مع عرض السعر قبل البدء."],
  },
  "/supervisors": {
    en: ["Project supervisors", "An experienced supervisor compares proposals and follows the work for you."],
    fr: ["Superviseurs de projet", "Un superviseur expérimenté compare les propositions et suit le travail pour vous."],
    ar: ["مشرفو المشاريع", "مشرف ذو خبرة يقارن العروض ويتابع العمل نيابة عنك."],
  },
  "/become-seller": {
    en: ["Sell your skills or products", "Open your profile for free, publish a service in three minutes and see what you earn on each order."],
    fr: ["Vendez vos compétences ou vos produits", "Ouvrez votre profil gratuitement, publiez un service en trois minutes et voyez ce que vous gagnez sur chaque commande."],
    ar: ["بع مهاراتك أو منتجاتك", "افتح ملفك مجانًا، وانشر خدمة في ثلاث دقائق، واعرف ما تكسبه من كل طلب."],
  },
  "/aboutus": {
    en: ["About us", "Why FreelySlah exists and how it works."],
    fr: ["À propos", "Pourquoi FreelySlah existe et comment ça marche."],
    ar: ["من نحن", "لماذا وُجد FreelySlah وكيف يعمل."],
  },
  "/help": {
    en: ["Help centre", "Answers about orders, payments, delivery, accounts and disputes."],
    fr: ["Centre d'aide", "Des réponses sur les commandes, paiements, livraisons, comptes et litiges."],
    ar: ["مركز المساعدة", "إجابات حول الطلبات والدفع والتوصيل والحسابات والنزاعات."],
  },
  "/news": {
    en: ["News", "What is new on FreelySlah, and advice for clients and sellers."],
    fr: ["Actualités", "Les nouveautés de FreelySlah et des conseils pour les clients et les vendeurs."],
    ar: ["الأخبار", "جديد FreelySlah ونصائح للعملاء والبائعين."],
  },
  "/contactus": {
    en: ["Contact us", "Write to the FreelySlah team."],
    fr: ["Contactez-nous", "Écrivez à l'équipe FreelySlah."],
    ar: ["اتصل بنا", "راسل فريق FreelySlah."],
  },
  "/terms": {
    en: ["Terms of use", "The rules of FreelySlah for clients, professionals and shops."],
    fr: ["Conditions d'utilisation", "Les règles de FreelySlah pour les clients, les professionnels et les boutiques."],
    ar: ["شروط الاستخدام", "قواعد FreelySlah للعملاء والمحترفين والمتاجر."],
  },
  "/privacy": {
    en: ["Privacy policy", "What FreelySlah stores about you, why, and how to export or delete it."],
    fr: ["Politique de confidentialité", "Ce que FreelySlah conserve sur vous, pourquoi, et comment l'exporter ou le supprimer."],
    ar: ["سياسة الخصوصية", "ما يحتفظ به FreelySlah عنك ولماذا وكيف تصدّره أو تحذفه."],
  },
};
/** Order of the sitemap: static pages first. */
export const PUBLIC_PATHS = ["/", ...Object.keys(PAGES)];

/** The web app's other addresses (frontend/src/routes/Router.jsx). They answer 200 but stay out of search results. */
const APP_ONLY = new RegExp(`^/(${[
  "home", "contact", "about", "legal", "shopcart", "saved", "homeclient", "homefreelancer", "createproject", "updateproject/[^/]+",
  "manageprojects(/[^/]+)?", "project/[^/]+/workspace", "shopcheckout", "checkout/service/[^/]+", "payment/(result|mock)", "orders(/[^/]+)?",
  "appointments", "notifications", "editmyprofile", "settings(/[a-z-]+)?", "createservice", "updateservice/[^/]+", "manageservices", "manageproducts",
  "createproduct", "updateproduct/[^/]+", "savedprojects", "proposals", "wallet", "admin(/.*)?", "message(/[^/]+)?", "agents/runs/[^/]+",
  "login", "signup", "forgot-password", "reset-password", "verify-email", "stop-emails", "welcome", "invoice/[^/]+",
].join("|")})/?$`);
/** Public pages whose content the app loads by itself; no description of their own here. */
const APP_PUBLIC = /^\/(agents|supervisors)\/[^/]+\/?$/;

const plain = (html = "") => String(html).replace(/<[^>]*>/g, " ").replace(/&nbsp;/g, " ").replace(/\s+/g, " ").trim();
const cut = (s, n = 180) => (s.length > n ? `${s.slice(0, n - 1).replace(/\s\S*$/, "")}…` : s);
const money = (n) => `${Number(n).toLocaleString("en-GB")} DA`;
const openAccount = (id) => User.findOne({ _id: id, deletedAt: null, isSuspended: { $ne: true } }).select("fname lname displayName profileTitle userOccupation desc img state userStore.storeName userStore.storeDesc userStore.storeImg").lean();

const FINDERS = {
  service: async (id) => {
    const g = await Gig.findOne({ _id: id, isActive: true }).select("title serviceDescription serviceImages coverImage pricingTiers userId category subCategory totalStars starNumber").lean();
    if (!g || !(await openAccount(g.userId))) return null;
    const price = Math.min(...(g.pricingTiers || []).map((x) => x.price).filter(Number.isFinite));
    return {
      title: g.title, description: `${Number.isFinite(price) ? `From ${money(price)}. ` : ""}${plain(g.serviceDescription)}`, image: g.serviceImages?.[g.coverImage || 0],
      type: "Service", price: Number.isFinite(price) ? price : null, stars: g.totalStars, reviews: g.starNumber,
      trail: [["Services", "/services"], ...[g.category, g.subCategory].filter(Boolean).map((name) => [name, `/services/${slugify(name)}`])],
    };
  },
  product: async (id) => {
    const p = await Product.findOne({ _id: id, isActive: true }).select("title description images price userId category stock totalStars starNumber").lean();
    if (!p || !(await openAccount(p.userId))) return null;
    return {
      title: p.title, description: `${money(p.price)}. ${plain(p.description)}`, image: p.images?.[0],
      type: "Product", price: p.price, inStock: p.stock > 0, stars: p.totalStars, reviews: p.starNumber,
      trail: [["Products", "/findproduct"], [p.category, `/findproduct?category=${encodeURIComponent(p.category)}`]],
    };
  },
  project: async (id) => {
    const p = await Project.findById(id).select("title description userId").lean();
    if (!p || !(await openAccount(p.userId))) return null;
    // a filled or finished project still opens from its link, but no longer belongs in search results
    return { title: p.title, description: plain(p.description), noindex: !(await Project.exists({ _id: id, ...RECRUITING })) };
  },
  profile: async (id) => {
    const u = await openAccount(id);
    if (!u) return null;
    const job = u.profileTitle || u.userOccupation;
    return { title: [u.displayName || `${u.fname} ${u.lname}`, job].filter(Boolean).join(", "), description: plain(u.desc) || [job, u.state].filter(Boolean).join(", "), image: u.img };
  },
  store: async (id) => {
    const u = await openAccount(id);
    if (!u?.userStore?.storeName) return null;
    return { title: u.userStore.storeName, description: plain(u.userStore.storeDesc), image: u.userStore.storeImg || u.img };
  },
};

const newsItem = async (id) => {
  const n = await News.findOne({ _id: id, isPublished: { $ne: false } }).select("title content image").lean();
  return n && { title: n.title, description: plain(n.content), image: n.image };
};

const landing = ({ trade, wilaya }, lang) => {
  const name = trade[lang];
  const text = {
    en: [`${name} in ${wilaya ? wilaya.en : "Algeria"}: prices and reviews`, `Compare ${name} professionals ${wilaya ? `in ${wilaya.en}` : "across Algeria"}: prices, work and reviews. Order or book online, and approve the work before it is paid out.`],
    fr: [`${name} ${wilaya ? `à ${wilaya.fr}` : "en Algérie"} : prix et avis`, `Comparez les professionnels « ${name} » ${wilaya ? `à ${wilaya.fr}` : "partout en Algérie"} : prix, réalisations et avis. Commandez ou réservez en ligne et validez le travail avant le paiement au vendeur.`],
    ar: [`${name} في ${wilaya ? wilaya.ar : "الجزائر"}: الأسعار والتقييمات`, `قارن محترفي «${name}» ${wilaya ? `في ${wilaya.ar}` : "في كل الجزائر"}: الأسعار والأعمال والتقييمات. اطلب أو احجز عبر الإنترنت، ووافق على العمل قبل الدفع للبائع.`],
  }[lang];
  const parent = trade.subCategory ? [[trade.category, `/services/${slugify(trade.category)}`]] : [];
  return { title: text[0], description: text[1], trail: [["Services", "/services"], ...parent, [trade.en, `/services/${slugify(trade.en)}`]] };
};

/**
 * What to say about an address: { status, title, description, image, … }.
 * status is 404 for an address the app doesn't have, or an item a visitor can't see: the page still
 * opens (the app explains), but search engines don't index it.
 */
export async function pageMeta(pathname, lang = "en") {
  const clean = pathname.length > 1 ? pathname.replace(/\/+$/, "") : pathname;
  const [home, homeText] = HOME[lang];
  const base = { status: 200, title: home, description: homeText, image: IMAGE, path: clean };
  if (clean === "/") return { ...base, translated: true, type: "WebSite" };
  if (PAGES[clean]) return { ...base, title: `${PAGES[clean][lang][0]} · ${SITE}`, description: PAGES[clean][lang][1], translated: true };
  if (APP_ONLY.test(clean)) return { ...base, noindex: true };
  if (APP_PUBLIC.test(clean)) return base;
  const [, kind, id, extra, more] = clean.split("/");
  let found = null;
  if (kind === "services" && id && more === undefined) {
    const place = readLanding(id, extra);
    if (place) found = { ...landing(place, lang), translated: true };
  } else if (id && extra === undefined && mongoose.isValidObjectId(id)) {
    if (Object.hasOwn(FINDERS, kind)) found = await FINDERS[kind](id);
    else if (kind === "news") found = await newsItem(id);
  }
  if (!found) return { ...base, status: 404, noindex: true };
  return { ...base, ...found, title: `${cut(found.title, 90)} · ${SITE}`, name: found.title, description: cut(found.description || homeText), image: found.image || IMAGE };
}

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const absolute = (src) => (/^https?:\/\//.test(src) ? src : /^\//.test(src) ? `${env.FRONTEND_URL}${src}` : `${env.FRONTEND_URL}${IMAGE}`);
/** JSON inside a <script>: "<" is escaped so that text can never close the tag. */
const jsonLd = (data) => `<script type="application/ld+json">${JSON.stringify({ "@context": "https://schema.org", ...data }).replace(/</g, "\\u003c")}</script>`;

/** Structured data for search results. Prices and ratings of sample listings (DEMO_MODE) are never declared as real offers. */
function structured(meta, url) {
  const out = [];
  if (meta.type === "WebSite") {
    out.push({ "@type": "Organization", name: SITE, url: `${env.FRONTEND_URL}/`, logo: `${env.FRONTEND_URL}/logo.png`, areaServed: "DZ" });
    out.push({ "@type": "WebSite", name: SITE, url: `${env.FRONTEND_URL}/`, inLanguage: LANGS, potentialAction: { "@type": "SearchAction", target: { "@type": "EntryPoint", urlTemplate: `${env.FRONTEND_URL}/findservice?search={search_term_string}` }, "query-input": "required name=search_term_string" } });
  }
  if (meta.trail) {
    const steps = meta.type ? [...meta.trail, [meta.name, meta.path]] : meta.trail;
    out.push({ "@type": "BreadcrumbList", itemListElement: steps.map(([name, at], i) => ({ "@type": "ListItem", position: i + 1, name, item: `${env.FRONTEND_URL}${at}` })) });
  }
  if ((meta.type === "Product" || meta.type === "Service") && meta.price && !env.DEMO_MODE) {
    out.push({
      "@type": meta.type, name: meta.name, description: meta.description, image: absolute(meta.image), url,
      ...(meta.reviews > 0 && { aggregateRating: { "@type": "AggregateRating", ratingValue: Math.round((meta.stars / meta.reviews) * 10) / 10, reviewCount: meta.reviews } }),
      offers: { "@type": "Offer", priceCurrency: "DZD", price: meta.price, url, ...(meta.type === "Product" && { availability: `https://schema.org/${meta.inStock ? "InStock" : "OutOfStock"}` }) },
    });
  }
  return out.map(jsonLd);
}

/** { html, status }: index.html with the page's own <title>, description, preview tags and structured data. `lang` comes from ?lang=. */
export async function renderPage(html, pathname, asked) {
  const lang = LANGS.includes(asked) ? asked : "en";
  let meta;
  try {
    meta = await pageMeta(pathname, lang);
  } catch (err) {
    console.error("page meta:", err.message); // the page itself must still open
    meta = { status: 200, title: HOME[lang][0], description: HOME[lang][1], image: IMAGE, path: pathname };
  }
  const page = `${env.FRONTEND_URL}${meta.path}`;
  const url = meta.translated && lang === asked ? `${page}?lang=${lang}` : page;
  const image = absolute(meta.image);
  const tags = [
    `<title>${esc(meta.title)}</title>`,
    `<meta name="description" content="${esc(meta.description)}" />`,
    ...(meta.noindex ? ['<meta name="robots" content="noindex" />'] : [`<link rel="canonical" href="${esc(url)}" />`]),
    ...(meta.translated ? [...LANGS.map((l) => `<link rel="alternate" hreflang="${l}" href="${esc(`${page}?lang=${l}`)}" />`), `<link rel="alternate" hreflang="x-default" href="${esc(page)}" />`] : []),
    `<meta property="og:site_name" content="${SITE}" />`,
    `<meta property="og:type" content="website" />`,
    `<meta property="og:title" content="${esc(meta.title)}" />`,
    `<meta property="og:description" content="${esc(meta.description)}" />`,
    `<meta property="og:url" content="${esc(url)}" />`,
    `<meta property="og:image" content="${esc(image)}" />`,
    `<meta name="twitter:card" content="summary_large_image" />`,
    ...structured(meta, url),
  ].join("\n  ");
  // the static description is replaced; functions keep "$" in titles from being read as a pattern
  const out = html
    .replace(/\s*<meta name="description"[^>]*>/, "")
    .replace(/<title>[^<]*<\/title>/, () => tags)
    .replace(/<html lang="en"/, lang === "ar" ? '<html lang="ar" dir="rtl"' : `<html lang="${lang}"`);
  return { html: out, status: meta.status };
}

export const robots = () =>
  ["User-agent: *", "Disallow: /api/", "Disallow: /settings", "Disallow: /orders", "Disallow: /message", "Disallow: /admin", "Disallow: /checkout", "Disallow: /wallet", `Sitemap: ${env.FRONTEND_URL}/sitemap.xml`, ""].join("\n");

export async function sitemap() {
  const closed = (await User.find({ $or: [{ isSuspended: true }, { deletedAt: { $ne: null } }] }).select("_id").lean()).map((u) => String(u._id));
  const live = { isActive: true, userId: { $nin: closed } };
  const pick = (q) => q.select("_id updatedAt").sort({ updatedAt: -1 }).limit(5000).lean();
  const [gigs, products, projects, people, trades, news] = await Promise.all([
    pick(Gig.find(live)), pick(Product.find(live)), pick(Project.find({ ...RECRUITING, userId: { $nin: closed } })),
    // the same people the talent directory lists
    pick(User.find({ isSeller: true, role: { $ne: "admin" }, isSuspended: { $ne: true }, deletedAt: null, $or: [{ profileTitle: { $nin: [null, ""] } }, { userOccupation: { $nin: [null, ""] } }] })),
    landingPaths(closed), pick(News.find({ isPublished: { $ne: false } })),
  ]);
  const row = (loc, at) => `<url><loc>${esc(env.FRONTEND_URL + loc)}</loc>${at ? `<lastmod>${new Date(at).toISOString().slice(0, 10)}</lastmod>` : ""}</url>`;
  return [
    '<?xml version="1.0" encoding="UTF-8"?>', '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
    ...PUBLIC_PATHS.map((p) => row(p)),
    ...trades.map((p) => row(p)),
    ...news.map((x) => row(`/news/${x._id}`, x.updatedAt)),
    ...people.map((x) => row(`/profile/${x._id}`)), // the date would tell when someone was last active
    ...gigs.map((x) => row(`/service/${x._id}`, x.updatedAt)),
    ...products.map((x) => row(`/product/${x._id}`, x.updatedAt)),
    ...projects.map((x) => row(`/project/${x._id}`, x.updatedAt)),
    "</urlset>",
  ].join("\n");
}
