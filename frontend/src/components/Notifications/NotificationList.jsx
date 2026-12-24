// One notification row, shared by the header bell and the notifications page, plus the
// helpers both use: an icon per kind, filter groups and Today / Yesterday / Earlier sections.
import PropTypes from "prop-types";
import {
  FiBell, FiCreditCard, FiDollarSign, FiFileText, FiLayers, FiMessageCircle, FiPackage, FiRss, FiStar, FiX,
} from "react-icons/fi";
import { timeAgo } from "../../utils/format";
import { t, N_ } from "../../i18n";
import { useServerText } from "../../i18n/serverText";
import "./notifications.css";

const KINDS = {
  order: { icon: FiPackage, tone: "order" },
  payment: { icon: FiCreditCard, tone: "money" },
  withdrawal: { icon: FiDollarSign, tone: "money" },
  project: { icon: FiLayers, tone: "project" },
  proposal: { icon: FiFileText, tone: "project" },
  message: { icon: FiMessageCircle, tone: "talk" },
  review: { icon: FiStar, tone: "talk" },
  news: { icon: FiRss, tone: "news" },
};
export const kindOf = (type) => KINDS[type] || { icon: FiBell, tone: "news" };

export const FILTERS = [
  { id: "all", label: N_("All"), test: () => true },
  { id: "unread", label: N_("Unread"), test: (n) => !n.read },
  { id: "orders", label: N_("Orders and payments"), test: (n) => ["order", "payment", "withdrawal"].includes(n.type) },
  { id: "projects", label: N_("Projects"), test: (n) => ["project", "proposal"].includes(n.type) },
  { id: "talk", label: N_("Messages and reviews"), test: (n) => ["message", "review"].includes(n.type) },
  { id: "updates", label: N_("Updates"), test: (n) => !KINDS[n.type] || n.type === "news" },
];

const startOfDay = (d) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
/** [{ key, label, items }] in display order, empty sections dropped */
export function groupByDay(list, now = new Date()) {
  const today = startOfDay(now);
  const sections = [
    { key: "today", label: t("Today"), items: [] },
    { key: "yesterday", label: t("Yesterday"), items: [] },
    { key: "earlier", label: t("Earlier"), items: [] },
  ];
  for (const n of list) {
    const day = startOfDay(new Date(n.createdAt));
    sections[day >= today ? 0 : day >= today - 864e5 ? 1 : 2].items.push(n);
  }
  return sections.filter((s) => s.items.length);
}

export function NotificationRow({ n, onOpen, onRemove, compact = false, index = 0 }) {
  const { icon: Icon, tone } = kindOf(n.type);
  const say = useServerText();
  return (
    <li className={`nt-row ${n.read ? "" : "is-unread"} ${compact ? "is-compact" : ""}`} style={{ "--i": index }}>
      <button type="button" className="nt-open" onClick={() => onOpen(n)}>
        <span className={`nt-icon tone-${tone}`} aria-hidden="true"><Icon /></span>
        <span className="nt-text">
          <b dir="auto">{say(n.title)}</b>
          {n.message && <span dir="auto" className="nt-msg">{say(n.message)}</span>}
          <time dateTime={n.createdAt}>{timeAgo(n.createdAt)}</time>
        </span>
        {!n.read && <span className="nt-dot"><span className="sr-only">{t("Unread")}</span></span>}
      </button>
      {onRemove && (
        <button type="button" className="nt-remove" onClick={() => onRemove(n)} aria-label={t("Remove “{{title}}”", { title: say(n.title) })}>
          <FiX aria-hidden="true" />
        </button>
      )}
    </li>
  );
}
NotificationRow.propTypes = {
  n: PropTypes.object.isRequired, onOpen: PropTypes.func.isRequired, onRemove: PropTypes.func, compact: PropTypes.bool, index: PropTypes.number,
};

/** The content of a live toast: clicking it opens the notification through the router (see Layout). */
export function NotificationToast({ n }) {
  const { icon: Icon, tone } = kindOf(n.type);
  const say = useServerText();
  return (
    <button type="button" className="nt-toast" onClick={() => window.dispatchEvent(new CustomEvent("fs-open-notification", { detail: n }))}>
      <span className={`nt-icon tone-${tone}`} aria-hidden="true"><Icon /></span>
      <span className="nt-text">
        <b dir="auto">{say(n.title)}</b>
        {n.message && <span dir="auto" className="nt-msg">{say(n.message)}</span>}
      </span>
    </button>
  );
}
NotificationToast.propTypes = { n: PropTypes.object.isRequired };
