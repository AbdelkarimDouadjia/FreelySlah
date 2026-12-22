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
import Project from "../models/project.model.js";
import User from "../models/user.model.js";

const SITE = "FreelySlah";
const DEFAULT = {
  title: `${SITE}: freelancers, craftspeople and shops in Algeria`,
  description: "Find a freelancer, a craftsperson or a product in Algeria. Compare prices and reviews, follow the work, and approve it before the seller is paid.",
  image: "/scenes/team.webp",
};
const PAGES = {
  "/findservice": ["Services", "Services from independent professionals in Algeria: web, design, translation, plumbing, tailoring, moving and more."],
  "/findjob": ["Projects looking for a professional", "Open projects from clients in Algeria. Send a proposal with your price and your delay."],
  "/findtalent": ["Freelancers and craftspeople", "Profiles, skills, work and reviews of independent professionals in the 58 wilayas."],
  "/findproduct": ["Products from independent shops", "Bags, clothing, handmade work and electronics from independent shops, delivered in Algeria."],
  "/agents": ["AI agents", "AI agents that plan, check and draft next to human professionals, with prices shown before you start."],
  "/supervisors": ["Project supervisors", "An experienced supervisor compares proposals and follows the work for you."],
  "/become-seller": ["Sell your skills or products", "Open your profile for free, publish a service in three minutes and see what you earn on each order."],
  "/aboutus": ["About us", "Why FreelySlah exists and how it works."],
  "/help": ["Help centre", "Answers about orders, payments, delivery, accounts and disputes."],
  "/news": ["News", "What is new on FreelySlah, and advice for clients and sellers."],
  "/contactus": ["Contact us", "Write to the FreelySlah team."],
};
/** Order of the sitemap: static pages first. */
export const PUBLIC_PATHS = ["/", ...Object.keys(PAGES), "/terms", "/privacy"];

const plain = (html = "") => String(html).replace(/<[^>]*>/g, " ").replace(/&nbsp;/g, " ").replace(/\s+/g, " ").trim();
const cut = (s, n = 180) => (s.length > n ? `${s.slice(0, n - 1).replace(/\s\S*$/, "")}…` : s);
const money = (n) => `${Number(n).toLocaleString("en-GB")} DA`;
const openAccount = (id) => User.findOne({ _id: id, deletedAt: null, isSuspended: { $ne: true } }).select("fname lname displayName profileTitle userOccupation desc img state userStore.storeName userStore.storeDesc userStore.storeImg").lean();

const FINDERS = {
  service: async (id) => {
    const g = await Gig.findOne({ _id: id, isActive: true }).select("title serviceDescription serviceImages coverImage pricingTiers userId").lean();
    if (!g || !(await openAccount(g.userId))) return null;
    const price = Math.min(...(g.pricingTiers || []).map((x) => x.price).filter(Number.isFinite));
    return { title: g.title, description: `${Number.isFinite(price) ? `From ${money(price)}. ` : ""}${plain(g.serviceDescription)}`, image: g.serviceImages?.[g.coverImage || 0] };
  },
  product: async (id) => {
    const p = await Product.findOne({ _id: id, isActive: true }).select("title description images price userId").lean();
    if (!p || !(await openAccount(p.userId))) return null;
    return { title: p.title, description: `${money(p.price)}. ${plain(p.description)}`, image: p.images?.[0] };
  },
  project: async (id) => {
    const p = await Project.findOne({ _id: id, status: "open" }).select("title description userId").lean();
    if (!p || !(await openAccount(p.userId))) return null;
    return { title: p.title, description: plain(p.description) };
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

export async function pageMeta(pathname) {
  const [, kind, id, extra] = pathname.split("/");
  let found = null;
  if (FINDERS[kind] && id && !extra && mongoose.isValidObjectId(id)) found = await FINDERS[kind](id);
  else if (PAGES[pathname]) found = { title: PAGES[pathname][0], description: PAGES[pathname][1] };
  if (!found) return DEFAULT;
  return { title: `${cut(found.title, 90)} · ${SITE}`, description: cut(found.description || DEFAULT.description), image: found.image || DEFAULT.image };
}

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const absolute = (src) => (/^https?:\/\//.test(src) ? src : /^\//.test(src) ? `${env.FRONTEND_URL}${src}` : `${env.FRONTEND_URL}${DEFAULT.image}`);

/** index.html with the page's own <title>, description and preview tags. */
export async function renderPage(html, pathname) {
  let meta = DEFAULT;
  try {
    meta = await pageMeta(pathname);
  } catch (err) {
    console.error("page meta:", err.message); // the page itself must still open
  }
  const url = `${env.FRONTEND_URL}${pathname}`;
  const image = absolute(meta.image);
  const tags = [
    `<title>${esc(meta.title)}</title>`,
    `<meta name="description" content="${esc(meta.description)}" />`,
    `<link rel="canonical" href="${esc(url)}" />`,
    `<meta property="og:site_name" content="${SITE}" />`,
    `<meta property="og:type" content="website" />`,
    `<meta property="og:title" content="${esc(meta.title)}" />`,
    `<meta property="og:description" content="${esc(meta.description)}" />`,
    `<meta property="og:url" content="${esc(url)}" />`,
    `<meta property="og:image" content="${esc(image)}" />`,
    `<meta name="twitter:card" content="summary_large_image" />`,
  ].join("\n  ");
  // the static description is replaced; functions keep "$" in titles from being read as a pattern
  return html.replace(/\s*<meta name="description"[^>]*>/, "").replace(/<title>[^<]*<\/title>/, () => tags);
}

export const robots = () =>
  ["User-agent: *", "Disallow: /api/", "Disallow: /settings", "Disallow: /orders", "Disallow: /message", "Disallow: /admin", "Disallow: /checkout", `Sitemap: ${env.FRONTEND_URL}/sitemap.xml`, ""].join("\n");

export async function sitemap() {
  const closed = (await User.find({ $or: [{ isSuspended: true }, { deletedAt: { $ne: null } }] }).select("_id").lean()).map((u) => String(u._id));
  const live = { isActive: true, userId: { $nin: closed } };
  const pick = (q) => q.select("_id updatedAt").sort({ updatedAt: -1 }).limit(5000).lean();
  const [gigs, products, projects] = await Promise.all([
    pick(Gig.find(live)), pick(Product.find(live)), pick(Project.find({ status: "open", userId: { $nin: closed } })),
  ]);
  const row = (loc, at) => `<url><loc>${esc(env.FRONTEND_URL + loc)}</loc>${at ? `<lastmod>${new Date(at).toISOString().slice(0, 10)}</lastmod>` : ""}</url>`;
  return [
    '<?xml version="1.0" encoding="UTF-8"?>', '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
    ...PUBLIC_PATHS.map((p) => row(p)),
    ...gigs.map((x) => row(`/service/${x._id}`, x.updatedAt)),
    ...products.map((x) => row(`/product/${x._id}`, x.updatedAt)),
    ...projects.map((x) => row(`/project/${x._id}`, x.updatedAt)),
    "</urlset>",
  ].join("\n");
}
