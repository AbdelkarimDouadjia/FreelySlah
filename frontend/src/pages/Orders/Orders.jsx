// Purchases and sales: a summary you can click, filters, and every order with where it stands.
import { useContext } from "react";
import { Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { FiAlertTriangle, FiCheckCircle, FiClock, FiPackage, FiSearch } from "react-icons/fi";
import { AuthContext } from "../../context/AuthContext.jsx";
import { EmptyState, ErrorState, Pagination, Spinner } from "../../components/ui";
import OrderRow from "../../components/OrderRow.jsx";
import useList from "../../hooks/useList";
import useQueryParams from "../../hooks/useQueryParams";
import newRequest from "../../utils/newRequest";
import { formatDZD } from "../../utils/format";
import { t, N_ } from "../../i18n";
import "./orders.css";

const STATUS_TABS = [
  { value: "", label: N_("All") },
  { value: "active", label: N_("In progress") },
  { value: "delivered", label: N_("Delivered") },
  { value: "completed", label: N_("Completed") },
  { value: "disputed", label: N_("Disputed") },
  { value: "cancelled,refunded", label: N_("Cancelled") },
  { value: "pending_payment", label: N_("Awaiting payment") },
];
const TYPES = [
  ["", N_("All types")],
  ["gig", N_("Services")],
  ["project", N_("Projects")],
  ["product", N_("Products")],
];
const ROLES = [
  ["buyer", N_("Purchases")],
  ["seller", N_("Sales")],
];

const LIMIT = 20;

const Orders = () => {
  const { currentUser } = useContext(AuthContext);
  const [q, setQ] = useQueryParams({ role: currentUser.isSeller ? "seller" : "buyer" });
  const page = Number(q.page) || 1;
  const list = useList("orders", "/orders", { role: q.role, status: q.status, type: q.type, page, limit: LIMIT });
  const stats = useQuery({ queryKey: ["order-stats"], queryFn: async () => (await newRequest.get("/orders/stats")).data });

  const mine = stats.data?.[q.role] || {};
  const n = (...keys) => keys.reduce((s, k) => s + (mine[k]?.count || 0), 0);
  const total = Object.values(mine).reduce((s, v) => s + (v?.count || 0), 0);
  const seller = q.role === "seller";

  const tiles = [
    { status: "active", label: N_("In progress"), value: n("active"), icon: FiClock },
    { status: "delivered", label: seller ? N_("Waiting for the buyer") : N_("Needs your review"), value: n("delivered"), icon: FiPackage, hot: !seller && n("delivered") > 0 },
    { status: "completed", label: N_("Completed"), value: n("completed"), icon: FiCheckCircle, note: mine.completed?.amount ? formatDZD(mine.completed.amount) : "" },
    { status: "disputed", label: N_("Disputed"), value: n("disputed"), icon: FiAlertTriangle, warn: n("disputed") > 0 },
  ];

  return (
    <div className="od-page">
      <header className="od-hero">
        <div>
          <p className="od-eyebrow">{t("Orders")}</p>
          <h1>{seller ? t("Your sales") : t("Your purchases")}</h1>
          <p className="od-sub">{t("Payments stay in escrow until the buyer confirms the delivery.")}</p>
        </div>
        <div className="od-switch" role="tablist" aria-label={t("Orders")}>
          {ROLES.map(([v, l]) => (
            <button key={v} type="button" role="tab" aria-selected={q.role === v} onClick={() => setQ({ role: v, status: "", type: "" })}>
              {t(l)}
            </button>
          ))}
          <span className="od-switch-thumb" data-at={q.role} aria-hidden="true" />
        </div>
      </header>

      <div className="od-tiles">
        {tiles.map(({ status, label, value, icon: Icon, note, hot, warn }, i) => (
          <button
            key={status}
            type="button"
            className={`od-tile${q.status === status ? " is-on" : ""}${hot ? " is-hot" : ""}${warn ? " is-warn" : ""}`}
            style={{ "--i": i }}
            aria-pressed={q.status === status}
            onClick={() => setQ({ status: q.status === status ? "" : status })}
          >
            <span className="od-tile-icon"><Icon aria-hidden="true" /></span>
            <span className="od-tile-label">{t(label)}</span>
            <b>{stats.isLoading ? "–" : value}</b>
            {note && <small>{note}</small>}
          </button>
        ))}
      </div>

      <div className="od-bar">
        <div className="od-chips" role="toolbar" aria-label={t("Status")}>
          {STATUS_TABS.map((s) => (
            <button key={s.value} type="button" aria-pressed={(q.status || "") === s.value} onClick={() => setQ({ status: s.value })}>
              {t(s.label)}
              {s.value === "" && total > 0 && <span>{total}</span>}
            </button>
          ))}
        </div>
        <div className="od-types" role="toolbar" aria-label={t("Type")}>
          {TYPES.map(([v, l]) => (
            <button key={v} type="button" aria-pressed={(q.type || "") === v} onClick={() => setQ({ type: v })}>
              {t(l)}
            </button>
          ))}
        </div>
      </div>

      {list.isLoading ? (
        <Spinner />
      ) : list.isError ? (
        <ErrorState error={list.error} onRetry={list.refetch} />
      ) : list.items.length === 0 ? (
        <div className="od-empty">
          <img src={seller ? "/scenes/packing.webp" : "/scenes/videocall.webp"} alt="" loading="lazy" />
          <EmptyState
            title={q.status || q.type ? t("No orders match these filters") : t("No orders here")}
            text={seller ? t("Orders from your clients will show up here.") : t("Your purchases will show up here.")}
            action={
              q.status || q.type ? (
                <button type="button" className="btn-outline px-5" onClick={() => setQ({ status: "", type: "" })}>{t("Clear filters")}</button>
              ) : seller ? (
                <Link to="/manageservices" className="btn-primary px-5">{t("Manage my services")}</Link>
              ) : (
                <Link to="/findservice" className="btn-primary px-5 inline-flex items-center gap-2"><FiSearch aria-hidden="true" />{t("Browse services")}</Link>
              )
            }
          />
        </div>
      ) : (
        <div className="od-list">
          {list.items.map((o, i) => (
            <div key={o._id} style={{ "--i": i }}>
              <OrderRow order={o} viewerId={currentUser._id} />
            </div>
          ))}
        </div>
      )}
      <Pagination page={page} pages={list.pages} onChange={(p) => setQ({ page: String(p) }, { resetPage: false })} />
    </div>
  );
};

export default Orders;
