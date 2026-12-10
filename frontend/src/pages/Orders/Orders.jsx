import { useContext } from "react";
import { Link } from "react-router-dom";
import { AuthContext } from "../../context/AuthContext.jsx";
import { Container, EmptyState, ErrorState, PageHeader, Pagination, Spinner, Tabs } from "../../components/ui";
import OrderRow from "../../components/OrderRow.jsx";
import useList from "../../hooks/useList";
import useQueryParams from "../../hooks/useQueryParams";
import { t, N_ } from "../../i18n";

const STATUS_TABS = [
  { value: "", label: N_("All") },
  { value: "active", label: N_("In progress") },
  { value: "delivered", label: N_("Delivered") },
  { value: "completed", label: N_("Completed") },
  { value: "disputed", label: N_("Disputed") },
  { value: "cancelled,refunded", label: N_("Cancelled") },
  { value: "pending_payment", label: N_("Awaiting payment") },
];

const LIMIT = 20;

const Orders = () => {
  const { currentUser } = useContext(AuthContext);
  const [q, setQ] = useQueryParams({ role: currentUser.isSeller ? "seller" : "buyer" });
  const page = Number(q.page) || 1;
  const list = useList("orders", "/orders", { role: q.role, status: q.status, type: q.type, page, limit: LIMIT });

  return (
    <Container className="py-10">
      <PageHeader
        title={t("Orders")}
        subtitle={t("Payments stay in escrow until the buyer confirms the delivery.")}
        actions={
          <div className="inline-flex border border-[#E9E9E9] rounded-lg overflow-hidden bg-white">
            {[
              ["buyer", "Purchases"],
              ["seller", "Sales"],
            ].map(([v, l]) => (
              <button
                key={v}
                onClick={() => setQ({ role: v })}
                className={`px-4 py-2 text-sm ${q.role === v ? "bg-[#222] text-white" : "text-[#222]"}`}
              >
                {l}
              </button>
            ))}
          </div>
        }
      />
      <Tabs tabs={STATUS_TABS} value={q.status || ""} onChange={(status) => setQ({ status })} />
      <div className="flex gap-2 mb-4">
        {[
          ["", "All types"],
          ["gig", "Services"],
          ["project", "Projects"],
          ["product", "Products"],
        ].map(([v, l]) => (
          <button
            key={v}
            onClick={() => setQ({ type: v })}
            className={`text-xs px-3 py-1.5 rounded-full border ${
              (q.type || "") === v ? "bg-[#5BBB7B] text-white border-[#5BBB7B]" : "bg-white"
            }`}
          >
            {l}
          </button>
        ))}
      </div>
      {list.isLoading ? (
        <Spinner />
      ) : list.isError ? (
        <ErrorState error={list.error} onRetry={list.refetch} />
      ) : list.items.length === 0 ? (
        <EmptyState
          title={t("No orders here")}
          text={q.role === "seller" ? t("Orders from your clients will show up here.") : t("Your purchases will show up here.")}
          action={
            q.role === "buyer" && (
              <Link to="/findservice" className="btn-primary">
                {t("Browse services")}
              </Link>
            )
          }
        />
      ) : (
        <div className="space-y-3">
          {list.items.map((o) => (
            <OrderRow key={o._id} order={o} viewerId={currentUser._id} />
          ))}
        </div>
      )}
      <Pagination page={page} pages={list.pages} onChange={(p) => setQ({ page: String(p) }, { resetPage: false })} />
    </Container>
  );
};

export default Orders;
