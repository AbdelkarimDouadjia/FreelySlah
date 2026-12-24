import { useEffect, useRef, useId } from "react";
import PropTypes from "prop-types";
import { Link } from "react-router-dom";
import { FaStar, FaRegStar, FaStarHalfAlt } from "react-icons/fa";
import { ORDER_STATUS } from "../../utils/format";
import { getErrorMessage } from "../../utils/newRequest";
import { t as tr } from "../../i18n";

// The original FreelySlah logo, exactly as first designed: "freely" in Playfair Display
// italic 600 and "Slah" in Dancing Script 700, both #022C22, "Slah" on a #BEF264 block.
// Never restyle or recolour it; place it on a light surface instead.
// The words are a brand name, never translated: kept as string expressions, not JSX text.
// `animate` writes "freely" in and draws the lime block under "Slah" once; it ends exactly on the logo.
export const Wordmark = ({ className = "", animate = false }) => (
  <span dir="ltr" translate="no" className={`wordmark ${animate ? "wordmark--animate" : ""} ${className}`}>
    <span className="wordmark-freely">{"freely"}</span> <span className="wordmark-slah">{"Slah"}</span>
  </span>
);
Wordmark.propTypes = { className: PropTypes.string, animate: PropTypes.bool };

export const Container = ({ children, className = "" }) => (
  <div
    className={`w-full mx-auto px-4 min-[576px]:max-w-[540px] min-[768px]:max-w-[720px] min-[992px]:max-w-[960px] min-[1200px]:max-w-[1140px] min-[1400px]:max-w-[1320px] ${className}`}
  >
    {children}
  </div>
);
Container.propTypes = { children: PropTypes.node, className: PropTypes.string };

export const PageHeader = ({ title, subtitle, actions }) => (
  <div className="studio-heading flex flex-wrap items-end justify-between gap-4 mb-8">
    <div>
      <h1 className="text-3xl md:text-4xl font-semibold text-[#222]">{title}</h1>
      {subtitle && <p className="text-gray-500 mt-2">{subtitle}</p>}
    </div>
    {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
  </div>
);
PageHeader.propTypes = { title: PropTypes.node, subtitle: PropTypes.node, actions: PropTypes.node };

export const Spinner = ({ label = "Loading…", full = false }) =>
  full ? (
    <div role="status" className="fs-loader">
      <Wordmark animate className="wordmark--large" />
      <span className="fs-loader-bar" aria-hidden="true" />
      <span className="sr-only">{tr(label)}</span>
    </div>
  ) : (
    <div role="status" className="flex flex-col items-center justify-center gap-3 text-fs-muted py-16">
      <span className="fs-spin" aria-hidden="true" />
      <span className="text-sm">{tr(label)}</span>
    </div>
  );
Spinner.propTypes = { label: PropTypes.string, full: PropTypes.bool };

export const EmptyState = ({ title, text, action }) => (
  <div className="studio-empty">
    <p className="text-lg font-semibold text-[#222]">{title}</p>
    {text && <p className="text-gray-500 mt-2">{text}</p>}
    {action && <div className="mt-5">{action}</div>}
  </div>
);
EmptyState.propTypes = { title: PropTypes.node, text: PropTypes.node, action: PropTypes.node };

export const ErrorState = ({ error, onRetry }) => (
  <div role="alert" className="text-center py-12 px-4 border border-red-200 rounded-2xl bg-red-50 text-red-700">
    <p className="font-semibold">{tr("Something went wrong")}</p>
    <p className="text-sm mt-1">{typeof error === "string" ? error : getErrorMessage(error)}</p>
    {onRetry && (
      <button type="button" onClick={onRetry} className="mt-4 btn-outline">
        {tr("Try again")}
      </button>
    )}
  </div>
);
ErrorState.propTypes = { error: PropTypes.any, onRetry: PropTypes.func };

export const StatusBadge = ({ status, map = ORDER_STATUS }) => {
  const s = map[status] || { label: status, color: "bg-gray-100 text-gray-700" };
  return <span className={`inline-block shrink-0 max-w-full text-xs font-medium px-2.5 py-1 rounded-full ${s.color}`}>{tr(s.label)}</span>;
};
StatusBadge.propTypes = { status: PropTypes.string, map: PropTypes.object };

export const Stars = ({ value = 0, count, size = "text-sm" }) => {
  const stars = [];
  for (let i = 1; i <= 5; i += 1) {
    if (value >= i) stars.push(<FaStar key={i} />);
    else if (value >= i - 0.5) stars.push(<FaStarHalfAlt key={i} />);
    else stars.push(<FaRegStar key={i} />);
  }
  return (
    <span className={`inline-flex items-center gap-0.5 text-[#E1C03F] ${size}`}>
      {stars}
      {count !== undefined && <span className="text-gray-500 ms-1 text-xs">({count})</span>}
    </span>
  );
};
Stars.propTypes = { value: PropTypes.number, count: PropTypes.number, size: PropTypes.string };

export const Pagination = ({ page, pages, onChange }) => {
  if (!pages || pages <= 1) return null;
  const list = [];
  for (let i = Math.max(1, page - 2); i <= Math.min(pages, page + 2); i += 1) list.push(i);
  const btn = "min-w-[38px] h-[38px] px-2 rounded-full border text-sm";
  return (
    <div className="flex items-center justify-center gap-2 mt-10">
      <button aria-label={tr("Previous page")} disabled={page <= 1} onClick={() => onChange(page - 1)} className={`${btn} disabled:opacity-40`}>
        ‹
      </button>
      {list.map((p) => (
        <button
          key={p} aria-current={p === page ? "page" : undefined}
          onClick={() => onChange(p)}
          className={`${btn} ${p === page ? "bg-fs-brand text-white border-fs-brand" : "hover:bg-gray-100"}`}
        >
          {p}
        </button>
      ))}
      <button aria-label={tr("Next page")} disabled={page >= pages} onClick={() => onChange(page + 1)} className={`${btn} disabled:opacity-40`}>
        ›
      </button>
    </div>
  );
};
Pagination.propTypes = { page: PropTypes.number, pages: PropTypes.number, onChange: PropTypes.func };

export const Card = ({ children, className = "", ...rest }) => (
  <div className={`surface bg-white border border-[#E9E9E9] rounded-2xl p-6 ${className}`} {...rest}>
    {children}
  </div>
);
Card.propTypes = { children: PropTypes.node, className: PropTypes.string };

export const Field = ({ label, hint, error, children }) => (
  <label className="block mb-4">
    {label && <span className="block text-sm font-medium text-[#222] mb-1.5">{label}</span>}
    {children}
    {hint && !error && <span className="block text-xs text-gray-500 mt-1">{hint}</span>}
    {error && <span className="block text-xs text-red-600 mt-1">{error}</span>}
  </label>
);
Field.propTypes = { label: PropTypes.node, hint: PropTypes.node, error: PropTypes.node, children: PropTypes.node };

export const Tabs = ({ tabs, value, onChange }) => (
  <div className="section-tabs flex gap-1 border-b border-[#E9E9E9] mb-6 overflow-x-auto">
    {tabs.map((t) => (
      <button
        key={t.value} aria-pressed={value === t.value}
        onClick={() => onChange(t.value)}
        className={`px-4 py-2.5 whitespace-nowrap text-sm font-medium border-b-2 -mb-px ${
          value === t.value ? "border-fs-brand text-[#222]" : "border-transparent text-gray-500 hover:text-[#222]"
        }`}
      >
        {tr(t.label)}
        {t.count !== undefined && <span className="ms-1.5 text-xs text-gray-400">({t.count})</span>}
      </button>
    ))}
  </div>
);
Tabs.propTypes = { tabs: PropTypes.array, value: PropTypes.any, onChange: PropTypes.func };

export const Modal = ({ open, onClose, title, children, width = "max-w-lg" }) => {
  const titleId = useId();
  const dialog = useRef(null);
  useEffect(() => {
    const node = dialog.current;
    if (!node) return;
    node.showModal();
    return () => node.close();
  }, [open]);
  if (!open) return null;
  return (
    <dialog ref={dialog} onCancel={onClose} aria-labelledby={titleId} className="market-modal">
      <div className="market-modal-backdrop" onClick={onClose} />
      <div className={`market-modal-card relative w-full ${width} max-h-[90vh] overflow-y-auto`}>
        <div className="market-modal-head">
          <h3 id={titleId}>{title}</h3>
          <button type="button" onClick={onClose} className="market-modal-close" aria-label={tr("Close")}>
            <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round"><path d="M6 6l12 12M18 6L6 18" /></svg>
          </button>
        </div>
        <div className="market-modal-body">{children}</div>
      </div>
    </dialog>
  );
};
Modal.propTypes = {
  open: PropTypes.bool,
  onClose: PropTypes.func,
  title: PropTypes.node,
  children: PropTypes.node,
  width: PropTypes.string,
};

export const BackLink = ({ to, children }) => (
  <Link to={to} className="text-sm text-gray-500 hover:text-fs-brand inline-block mb-4">
    <span aria-hidden="true" className="inline-block rtl:-scale-x-100">←</span> {children}
  </Link>
);
BackLink.propTypes = { to: PropTypes.string, children: PropTypes.node };
