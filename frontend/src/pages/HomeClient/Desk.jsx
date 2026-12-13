import PropTypes from "prop-types";
import { Link } from "react-router-dom";
import { FiArrowUpRight } from "react-icons/fi";
import { ErrorState, Spinner } from "../../components/ui";
import { t } from "../../i18n";
import "./desk.css";

export const DeskHeader = ({ label, title, children }) => (
  <header className="desk-head">
    <div>
      <p className="desk-label">{label}</p>
      <h1>{title}</h1>
    </div>
    <div className="desk-actions">{children}</div>
  </header>
);
DeskHeader.propTypes = { label: PropTypes.string, title: PropTypes.node, children: PropTypes.node };

export const DeskStats = ({ query, items }) => {
  if (query.isLoading) return <Spinner />;
  if (query.isError) return <ErrorState error={query.error} onRetry={query.refetch} />;
  return (
    <dl className="desk-ledger">
      {items.map(({ label, value, to, priority }) => (
        <div key={label} className={priority ? "desk-priority" : ""}>
          <dt><Link to={to}>{label}<FiArrowUpRight aria-hidden="true" /></Link></dt>
          <dd><bdi>{value}</bdi></dd>
        </div>
      ))}
    </dl>
  );
};
DeskStats.propTypes = { query: PropTypes.object, items: PropTypes.array };

export const DeskSection = ({ title, to, action, children }) => (
  <section className="desk-section">
    <div className="desk-section-head">
      <h2>{title}</h2>
      {to && <Link to={to}>{action}<FiArrowUpRight aria-hidden="true" /></Link>}
    </div>
    {children}
  </section>
);
DeskSection.propTypes = { title: PropTypes.string, to: PropTypes.string, action: PropTypes.string, children: PropTypes.node };

/** What waits on this person, most urgent first; every count comes from data already on the page. */
export const DeskQueue = ({ items, loading }) => {
  if (loading) return null;
  const list = items.filter(Boolean);
  return (
    <section className={"ticket desk-queue" + (list.some((x) => x.tone === "urgent") ? " is-wait" : "")} aria-labelledby="desk-queue-title">
      <span className="ticket-stub" aria-hidden="true"><i /></span>
      <div className="ticket-body">
      <h2 id="desk-queue-title" className="ticket-label">{t("Waiting on you")}</h2>
      {list.length ? (
        <ul>
          {list.map((x) => (
            <li key={x.text} className={x.tone ? "is-" + x.tone : undefined}>
              <span>{x.text}</span>
              <Link to={x.to}>{x.action}<FiArrowUpRight aria-hidden="true" /></Link>
            </li>
          ))}
        </ul>
      ) : (
        <p>{t("Nothing waits on you right now.")}</p>
      )}
      </div>
    </section>
  );
};
DeskQueue.propTypes = { items: PropTypes.array.isRequired, loading: PropTypes.bool };
