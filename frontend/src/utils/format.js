const dzd = new Intl.NumberFormat("fr-DZ", { maximumFractionDigits: 0 });

/** 12500 -> "12 500 DA" */
export const formatDZD = (amount) => `${dzd.format(Math.round(Number(amount) || 0))} DA`;

export const formatDate = (d, opts = { year: "numeric", month: "short", day: "numeric" }) =>
  d ? new Date(d).toLocaleDateString("en-GB", opts) : "";

export const formatDateTime = (d) =>
  d ? new Date(d).toLocaleString("en-GB", { year: "numeric", month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" }) : "";

export const timeAgo = (d) => {
  if (!d) return "";
  const s = Math.floor((Date.now() - new Date(d).getTime()) / 1000);
  if (s < 60) return "just now";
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
    if (v >= 1) return `${v} ${name}${v > 1 ? "s" : ""} ago`;
  }
  return "just now";
};

export const userName = (u) =>
  u ? u.displayName || [u.fname, u.lname].filter(Boolean).join(" ") || u.username || "User" : "User";

export const avatar = (u) =>
  u?.img && u.img !== "null" && u.img !== "undefined"
    ? u.img
    : `https://ui-avatars.com/api/?background=0E9F6E&color=fff&name=${encodeURIComponent(userName(u))}`;

export const rating = (totalStars, starNumber) =>
  starNumber ? Math.round((totalStars / starNumber) * 10) / 10 : 0;

export const budgetLabel = (p) => {
  if (!p) return "";
  if (p.budgetType === "hourly") return `${formatDZD(p.hourlyRateFrom)} – ${formatDZD(p.hourlyRateTo)} /hr`;
  return formatDZD(p.fixedPrice);
};

export const ORDER_STATUS = {
  pending_payment: { label: "Awaiting payment", color: "bg-yellow-100 text-yellow-800" },
  active: { label: "In progress", color: "bg-blue-100 text-blue-800" },
  delivered: { label: "Delivered", color: "bg-purple-100 text-purple-800" },
  completed: { label: "Completed", color: "bg-green-100 text-green-800" },
  disputed: { label: "Disputed", color: "bg-red-100 text-red-800" },
  cancelled: { label: "Cancelled", color: "bg-gray-200 text-gray-700" },
  refund_pending: { label: "Refund pending", color: "bg-orange-100 text-orange-800" },
  refunded: { label: "Refunded", color: "bg-gray-200 text-gray-700" },
};

export const PAYMENT_LABELS = {
  chargily: "EDAHABIA / CIB (Chargily)",
  stripe: "International card (Stripe)",
  cod: "Cash on delivery",
  mock: "Test payment (demo)",
};

export const homePath = (u) => (!u ? "/" : u.role === "admin" ? "/admin" : u.isSeller ? "/homefreelancer" : "/homeclient");

/**
 * Only same-site paths are allowed as a redirect target after login: "/orders" is fine,
 * "//evil.com", "/\\evil.com" or paths with control characters are refused.
 */
// eslint-disable-next-line no-control-regex
export const safeNextPath = (next) => (typeof next === "string" && /^\/(?![/\\])[^\x00-\x1f\x7f\\]*$/.test(next) ? next : null);
