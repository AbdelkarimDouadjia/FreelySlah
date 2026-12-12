import { useContext } from "react";
import { Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import TabSection from "../../components/section/TabSection.jsx";
import { Container, EmptyState, Spinner, StatusBadge } from "../../components/ui";
import OrderRow from "../../components/OrderRow.jsx";
import TalentCard from "../../components/cards/TalentCard.jsx";
import { PopularServices } from "../Home/Home.jsx";
import useList from "../../hooks/useList";
import newRequest from "../../utils/newRequest";
import { AuthContext } from "../../context/AuthContext";
import { budgetLabel, userName } from "../../utils/format";
import { t, N_ } from "../../i18n";

const PROJECT_STATUS = {
  open: { label: N_("Open"), color: "bg-green-100 text-green-800" },
  in_progress: { label: N_("In progress"), color: "bg-blue-100 text-blue-800" },
  completed: { label: N_("Completed"), color: "bg-gray-200 text-gray-700" },
  closed: { label: N_("Closed"), color: "bg-gray-200 text-gray-700" },
  cancelled: { label: N_("Cancelled"), color: "bg-gray-200 text-gray-700" },
};

const HomeClient = () => {
  const { currentUser } = useContext(AuthContext);
  const stats = useQuery({ queryKey: ["order-stats"], queryFn: async () => (await newRequest.get("/orders/stats")).data });
  const orders = useList("orders", "/orders", { role: "buyer", limit: 5 });
  const projects = useList("my-projects", "/projects", { userId: currentUser._id, limit: 5 });
  const talent = useList("talent", "/users", { sort: "rating", limit: 4 });
  const b = stats.data?.buyer || {};

  return (
    <>
      <TabSection />
      <Container className="py-10">
        <div className="flex flex-wrap items-center justify-between gap-4 mb-8">
          <div>
            <h1 className="text-3xl font-semibold text-[#222]">{t("Hello,")} <bdi>{userName(currentUser)}</bdi></h1>
            <p className="text-gray-500 mt-1">
              {(b.active?.count || 0) + (b.delivered?.count || 0)} {t("orders in progress ·")} {b.completed?.count || 0} {t("completed")}
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Link to="/createproject" className="btn-primary">
              {t("+ Post a project")}
            </Link>
            <Link to="/findservice" className="btn-outline">
              {t("Browse services")}
            </Link>
          </div>
        </div>

        <nav className="desk-links">
          <Link to="/manageprojects">{t("Manage projects")}</Link>
          <Link to="/findtalent">{t("Find talent")}</Link>
          <Link to="/supervisors">{t("Find a supervisor")}</Link>
          <Link to="/appointments">{t("Appointments")}</Link>
          <Link to="/findproduct">{t("Shop products")}</Link>
        </nav>
        {b.delivered?.count > 0 && (
          <div className="mb-8 bg-purple-50 border border-purple-200 text-purple-900 rounded-xl p-4 flex flex-wrap items-center justify-between gap-3">
            <span>
              {t("Needs review")} · <b>{b.delivered.count}</b>
            </span>
            <Link to="/orders?role=buyer&status=delivered" className="font-medium underline">
              {t("Review deliveries")}
            </Link>
          </div>
        )}

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
          <section>
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-xl font-semibold">{t("My projects")}</h2>
              <Link to="/manageprojects" className="text-[#5BBB7B] text-sm font-medium">
                {t("Manage →")}
              </Link>
            </div>
            {projects.isLoading ? (
              <Spinner />
            ) : projects.items.length ? (
              <div className="space-y-3">
                {projects.items.map((p) => (
                  <Link
                    key={p._id}
                    to={`/manageprojects/${p._id}`}
                    className="flex items-center justify-between gap-4 bg-white border border-[#E9E9E9] rounded-xl p-4 hover:shadow-md"
                  >
                    <div className="min-w-0">
                      <p dir="auto" className="font-medium truncate">{p.title}</p>
                      <p className="text-xs text-gray-500 mt-1">
                        {budgetLabel(p)} · {p.proposalsCount || 0} {t("proposals")}
                      </p>
                    </div>
                    <StatusBadge status={p.status} map={PROJECT_STATUS} />
                  </Link>
                ))}
              </div>
            ) : (
              <EmptyState
                title={t("No projects yet")}
                text={t("Describe what you need and receive proposals from freelancers.")}
                action={
                  <Link to="/createproject" className="btn-primary">
                    {t("Post your first project")}
                  </Link>
                }
              />
            )}
          </section>
          <section>
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-xl font-semibold">{t("Recent orders")}</h2>
              <Link to="/orders?role=buyer" className="text-[#5BBB7B] text-sm font-medium">
                {t("All orders →")}
              </Link>
            </div>
            {orders.isLoading ? (
              <Spinner />
            ) : orders.items.length ? (
              <div className="space-y-3">
                {orders.items.map((o) => (
                  <OrderRow key={o._id} order={o} viewerId={currentUser._id} />
                ))}
              </div>
            ) : (
              <EmptyState title={t("No orders yet")} text={t("Order a service or a product and track it here.")} />
            )}
          </section>
        </div>
      </Container>

      <PopularServices title={t("Services you might need")} />
      {talent.items.length > 0 && (
        <Container className="py-12">
          <div className="flex items-end justify-between mb-6">
            <h2 className="text-3xl font-bold">{t("Top rated freelancers")}</h2>
            <Link to="/findtalent?sort=rating" className="text-[#0E9F6E] font-medium">
              {t("See all →")}
            </Link>
          </div>
          <div className="grid gap-5 grid-cols-1 sm:grid-cols-2 lg:grid-cols-4">
            {talent.items.map((u) => (
              <TalentCard key={u._id} user={u} />
            ))}
          </div>
        </Container>
      )}

    </>
  );
};

export default HomeClient;
