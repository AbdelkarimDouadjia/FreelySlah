import { useEffect, useRef, useState } from "react";
import PropTypes from "prop-types";
import { Link } from "react-router-dom";
import { FiArrowUpRight } from "react-icons/fi";
import { ErrorState, Spinner } from "../../components/ui";
import { t } from "../../i18n";
import "./desk.css";

const greeting = () => {
  const h = new Date().getHours();
  return h < 5 ? t("Working late") : h < 12 ? t("Good morning") : h < 18 ? t("Good afternoon") : t("Good evening");
};

/** The desk's title band. With `scene`, a still fades in behind the inline-end side. */
export const DeskHeader = ({ label, title, children, scene }) => (
  <header className={"desk-head" + (scene ? " has-scene" : "")} style={scene ? { "--scene": `url(${scene})` } : undefined}>
    <div>
      <p className="desk-label">{label}{scene && <span className="desk-hello">{greeting()}</span>}</p>
      <h1>{title}</h1>
    </div>
    <div className="desk-actions">{children}</div>
  </header>
);
DeskHeader.propTypes = { label: PropTypes.string, title: PropTypes.node, children: PropTypes.node, scene: PropTypes.string };

/** Counts a number up once when it first shows; text values and reduced motion show as they are. */
export const CountUp = ({ value, format = String }) => {
  const [shown, setShown] = useState(typeof value === "number" ? 0 : value);
  const raf = useRef(0);
  useEffect(() => {
    if (typeof value !== "number" || matchMedia("(prefers-reduced-motion: reduce)").matches) {
      setShown(value);
      return undefined;
    }
    const start = performance.now();
    const tick = (now) => {
      const k = Math.min(1, (now - start) / 900);
      setShown(Math.round(value * (1 - Math.pow(1 - k, 3))));
      if (k < 1) raf.current = requestAnimationFrame(tick);
    };
    raf.current = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf.current);
  }, [value]);
  return typeof shown === "number" ? format(shown) : shown;
};
CountUp.propTypes = { value: PropTypes.oneOfType([PropTypes.number, PropTypes.string]), format: PropTypes.func };

export const DeskStats = ({ query, items }) => {
  if (query.isLoading) return <Spinner />;
  if (query.isError) return <ErrorState error={query.error} onRetry={query.refetch} />;
  return (
    <dl className="desk-ledger">
      {items.map(({ label, value, to, priority, format }, i) => (
        <div key={label} className={priority ? "desk-priority" : ""} style={{ "--i": i }}>
          <dt><Link to={to}>{label}<FiArrowUpRight aria-hidden="true" /></Link></dt>
          <dd><bdi><CountUp value={value} format={format} /></bdi></dd>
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

/** What waits on this person, most urgent first. `error`: the list could not be read, so it can't say "nothing". */
export const DeskQueue = ({ items, loading, error, onRetry }) => {
  if (loading) return null;
  if (error) return <ErrorState error={error} onRetry={onRetry} />;
  const list = items.filter(Boolean);
  return (
    <section className={"ticket desk-queue" + (list.some((x) => x.tone === "urgent") ? " is-wait" : "")} aria-labelledby="desk-queue-title">
      <span className="ticket-stub" aria-hidden="true"><i /></span>
      <div className="ticket-body">
      <h2 id="desk-queue-title" className="ticket-label">{t("Waiting on you")}</h2>
      {list.length ? (
        <ul>
          {list.map((x) => (
            <li key={x.key || x.text} className={x.tone ? "is-" + x.tone : undefined}>
              <span>{x.text}</span>
              {x.to && <Link to={x.to}>{x.action}<FiArrowUpRight aria-hidden="true" /></Link>}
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
DeskQueue.propTypes = { items: PropTypes.array.isRequired, loading: PropTypes.bool, error: PropTypes.object, onRetry: PropTypes.func };
