import i18n, { langInfo, N_ } from "../i18n";

// Formatting follows the interface language (Arabic keeps Latin digits, as is usual in Algeria).
const intl = () => langInfo(i18n.language).intl;

/** 12500 -> "12 500 DA" (French/English), "12.500 دج" (Arabic) */
export const formatDZD = (amount) => {
  const n = new Intl.NumberFormat(intl(), { maximumFractionDigits: 0 }).format(Math.round(Number(amount) || 0));
  return i18n.language === "ar" ? `${n}\u00a0دج` : `${n}\u00a0DA`;
};

export const formatCount = (n) => new Intl.NumberFormat(intl()).format(n);

export const formatDate = (d, opts = { year: "numeric", month: "short", day: "numeric" }) =>
  d ? new Date(d).toLocaleDateString(intl(), opts) : "";

export const formatDateTime = (d) =>
  d ? new Date(d).toLocaleString(intl(), { year: "numeric", month: "short", day: "numeric", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }) : "";

export const timeAgo = (d) => {
  if (!d) return "";
  const s = Math.floor((Date.now() - new Date(d).getTime()) / 1000);
  const rtf = new Intl.RelativeTimeFormat(intl(), { numeric: "auto" });
  if (s < 60) return rtf.format(0, "second");
  const units = [
    [31536000, "year"],
    [2592000, "month"],
    [604800, "week"],
    [86400, "day"],
    [3600, "hour"],
    [60, "minute"],
  ];
  for (const [secs, name] of units) {
    const v = Math.floor(s / secs);
    if (v >= 1) return rtf.format(-v, name);
  }
  return rtf.format(0, "second");
};

export const userName = (u) =>
  u ? u.displayName || [u.fname, u.lname].filter(Boolean).join(" ") || u.username || i18n.t("User") : i18n.t("User");

// Initials on the brand colours, drawn here: a name is never sent to an outside avatar service.
const initialsImage = (name) => {
  const words = name.trim().split(/\s+/).filter(Boolean);
  const first = (w) => Array.from(w || "")[0] || "";
  const letters = (first(words[0]) + (words.length > 1 ? first(words[words.length - 1]) : "")).toUpperCase().replace(/[<>&"']/g, "");
  return `data:image/svg+xml,${encodeURIComponent(
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 96 96"><rect width="96" height="96" fill="#00251E"/><text x="48" y="50" fill="#BEF264" font-family="system-ui,sans-serif" font-size="36" font-weight="600" text-anchor="middle" dominant-baseline="central">${letters}</text></svg>`
  )}`;
};

const photoOf = new Map(); // photo → whose it is, for the photos that turn out to be missing
export const avatar = (u) => {
  if (!u?.img || u.img === "null" || u.img === "undefined") return initialsImage(userName(u));
  photoOf.set(u.img, userName(u));
  return u.img;
};
export const initialsOfPhoto = (src) => (photoOf.has(src) ? initialsImage(photoOf.get(src)) : null);

export const rating = (totalStars, starNumber) =>
  starNumber ? Math.round((totalStars / starNumber) * 10) / 10 : 0;

export const budgetLabel = (p) => {
  if (!p) return "";
  if (p.budgetType === "hourly") return `${formatDZD(p.hourlyRateFrom)} – ${formatDZD(p.hourlyRateTo)} ${i18n.t("/hr")}`;
  return formatDZD(p.fixedPrice);
};

export const ORDER_STATUS = {
  pending_payment: { label: N_("Awaiting payment"), color: "bg-yellow-100 text-yellow-800" },
  active: { label: N_("In progress"), color: "bg-blue-100 text-blue-800" },
  delivered: { label: N_("Delivered"), color: "bg-purple-100 text-purple-800" },
  completed: { label: N_("Completed"), color: "bg-green-100 text-green-800" },
  disputed: { label: N_("Disputed"), color: "bg-red-100 text-red-800" },
  cancelled: { label: N_("Cancelled"), color: "bg-gray-200 text-gray-700" },
  refund_pending: { label: N_("Refund pending"), color: "bg-orange-100 text-orange-800" },
  refunded: { label: N_("Refunded"), color: "bg-gray-200 text-gray-700" },
};

export const BOOKING_STATUS = {
  requested: { label: N_("Waiting for the seller"), color: "bg-yellow-100 text-yellow-800" },
  confirmed: { label: N_("Confirmed"), color: "bg-blue-100 text-blue-800" },
  completed: { label: N_("Done"), color: "bg-green-100 text-green-800" },
  declined: { label: N_("Declined"), color: "bg-gray-200 text-gray-700" },
  cancelled: { label: N_("Cancelled"), color: "bg-gray-200 text-gray-700" },
  expired: { label: N_("Expired"), color: "bg-gray-200 text-gray-700" },
  no_show: { label: N_("No-show"), color: "bg-red-100 text-red-800" },
};

export const PROJECT_STATUS = {
  open: N_("open"),
  in_progress: N_("in progress"),
  completed: N_("completed"),
  closed: N_("closed"),
  cancelled: N_("cancelled"),
};

export const PAYMENT_LABELS = {
  chargily: N_("EDAHABIA / CIB (Chargily)"),
  stripe: N_("International card (Stripe)"),
  cod: N_("Cash on delivery"),
  mock: N_("Test payment (demo)"),
};

export const homePath = (u) => (!u ? "/" : u.role === "admin" ? "/admin" : u.isSeller ? "/homefreelancer" : "/homeclient");

/**
 * Only same-site paths are allowed as a redirect target after login: "/orders" is fine,
 * "//evil.com", "/\\evil.com" or paths with control characters are refused.
 */
// eslint-disable-next-line no-control-regex
export const safeNextPath = (next) => (typeof next === "string" && /^\/(?![/\\])[^\x00-\x1f\x7f\\]*$/.test(next) ? next : null);
