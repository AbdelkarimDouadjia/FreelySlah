// Every notification, live: filters by kind, grouped by day, open / dismiss one, page back in time.
import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { FiBell, FiCheck, FiTrash2 } from "react-icons/fi";
import { toast } from "react-toastify";
import { useSocket } from "../../context/SocketContext.jsx";
import { NotificationRow, FILTERS, groupByDay } from "../../components/Notifications/NotificationList.jsx";
import { askConfirm } from "../../components/Dialogs/dialogs";
import { getErrorMessage } from "../../utils/newRequest";
import { ErrorState } from "../../components/ui";
import { t } from "../../i18n";

const Notifications = () => {
  const { notifications, unread, markAllRead, markRead, clearAll, removeOne, loadOlder, hasMore, notificationsError, reloadNotifications } = useSocket();
  const navigate = useNavigate();
  const [filter, setFilter] = useState("all");
  const [loading, setLoading] = useState(false);

  const active = FILTERS.find((f) => f.id === filter) || FILTERS[0];
  const shown = notifications.filter(active.test);
  const counts = Object.fromEntries(FILTERS.map((f) => [f.id, notifications.filter(f.test).length]));

  const open = async (n) => {
    await markRead(n._id).catch(() => {});
    if (n.link) navigate(n.link);
  };
  const safely = (fn) => async (...args) => {
    try {
      await fn(...args);
    } catch (err) {
      toast.error(getErrorMessage(err));
    }
  };
  const clear = safely(async () => {
    if (await askConfirm(t("Remove every notification? This can't be undone."), { danger: true, confirmLabel: t("Clear all") })) await clearAll();
  });
  const older = safely(async () => {
    setLoading(true);
    try { await loadOlder(); } finally { setLoading(false); }
  });

  return (
    <div className="ntp">
      <header className="ntp-hero">
        <div>
          <h1>{t("Notifications")}</h1>
          <p aria-live="polite">{unread ? t("{{count}} unread", { count: unread }) : !notificationsError && t("You're all caught up.")}</p>
        </div>
        {notifications.length > 0 && (
          <div className="ntp-actions">
            {unread > 0 && <button type="button" className="ntp-btn is-ink" onClick={safely(markAllRead)}><FiCheck aria-hidden="true" />{t("Mark all read")}</button>}
            <button type="button" className="ntp-btn" onClick={clear}><FiTrash2 aria-hidden="true" />{t("Clear all")}</button>
          </div>
        )}
      </header>

      {notifications.length > 0 && (
        <div className="ntp-filters" role="toolbar" aria-label={t("Filter notifications")}>
          {FILTERS.map((f) => (
            <button key={f.id} type="button" aria-pressed={filter === f.id} onClick={() => setFilter(f.id)}>
              {t(f.label)} <span>{counts[f.id]}</span>
            </button>
          ))}
        </div>
      )}

      <div className="ntp-card">
        {notificationsError && !notifications.length ? (
          <ErrorState error={notificationsError} onRetry={reloadNotifications} />
        ) : shown.length === 0 ? (
          <div className="nt-empty">
            <span className="nt-empty-art" aria-hidden="true"><FiBell /></span>
            <b>{notifications.length ? t("Nothing in this filter.") : t("No notifications")}</b>
            <span>{t("Order updates, proposals and messages will appear here.")}</span>
          </div>
        ) : groupByDay(shown).map((g) => (
          <section key={g.key} aria-label={g.label}>
            <h2 className="nt-day">{g.label}</h2>
            <ul className="nt-list">
              {g.items.map((n, i) => <NotificationRow key={n._id} n={n} index={i} onOpen={open} onRemove={safely((x) => removeOne(x._id))} />)}
            </ul>
          </section>
        ))}
      </div>

      {hasMore && (
        <div className="ntp-more">
          <button type="button" className="ntp-btn" onClick={older} disabled={loading}>{loading ? t("Loading…") : t("Show older notifications")}</button>
        </div>
      )}
    </div>
  );
};

export default Notifications;
