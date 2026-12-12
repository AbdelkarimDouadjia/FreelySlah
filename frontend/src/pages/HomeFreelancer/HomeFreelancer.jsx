import { useContext } from "react";
import { Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { AuthContext } from "../../context/AuthContext";
import { Card, Container, EmptyState, ErrorState, Spinner } from "../../components/ui";
import ProjectCard from "../../components/cards/ProjectCard.jsx";
import OrderRow from "../../components/OrderRow.jsx";
import useList from "../../hooks/useList";
import newRequest from "../../utils/newRequest";
import { formatDZD, userName } from "../../utils/format";
import { t } from "../../i18n";

const Stat = ({ label, value, to }) => (
  <Link to={to} className="bg-white border border-[#E9E9E9] rounded-2xl p-5 hover:shadow-md transition-shadow">
    <p className="text-sm text-gray-500">{label}</p>
    <p className="text-lg md:text-2xl font-semibold text-[#222] mt-1">{value}</p>
  </Link>
);
Stat.propTypes = {};

const HomeFreelancer = () => {
  const { currentUser } = useContext(AuthContext);
  const stats = useQuery({ queryKey: ["order-stats"], queryFn: async () => (await newRequest.get("/orders/stats")).data });
  const orders = useList("orders", "/orders", { role: "seller", limit: 5 });
  const projects = useList("projects", "/projects", { limit: 5 });
  const s = stats.data?.seller || {};
  const wallet = stats.data?.wallet || {};

  return (
    <div className="py-10">
      <Container>
        <div className="flex flex-wrap items-center justify-between gap-4 mb-8">
          <div>
            <h1 className="text-3xl font-semibold text-[#222]">{t("Welcome back,")} <bdi>{userName(currentUser)}</bdi></h1>
            <p className="text-gray-500 mt-1">{t("Here is what is happening with your business.")}</p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Link to="/createservice" className="btn-primary">
              {t("+ New service")}
            </Link>
            <Link to="/createproduct" className="btn-outline">
              {t("+ New product")}
            </Link>
          </div>
        </div>

        <nav className="desk-links">
          <Link to="/proposals">{t("My proposals")}</Link>
          <Link to="/appointments">{t("Appointments")}</Link>
          <Link to="/settings/availability">{t("Availability and capacity")}</Link>
          <Link to="/settings/supervisor">{t("Supervisor settings")}</Link>
          <Link to="/manageproducts">{t("Manage my products")}</Link>
        </nav>
        {stats.isLoading ? <Spinner /> : stats.error ? <ErrorState error={stats.error} onRetry={stats.refetch} /> : (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 mb-10">
          <Stat label={t("Available balance")} value={formatDZD(wallet.balance)} to="/wallet" />
          <Stat label={t("Total earned")} value={formatDZD(wallet.totalEarned)} to="/wallet" />
          <Stat label={t("Active orders")} value={(s.active?.count || 0) + (s.delivered?.count || 0)} to="/orders?role=seller" />
          <Stat label={t("Completed orders")} value={s.completed?.count || 0} to="/orders?role=seller&status=completed" />
        </div>)}

        <div className="grid grid-cols-1 lg:grid-cols-5 gap-8">
          <section className="lg:col-span-3">
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-xl font-semibold">{t("Projects you may like")}</h2>
              <Link to="/findjob" className="text-[#5BBB7B] text-sm font-medium">
                {t("Browse all →")}
              </Link>
            </div>
            {projects.isLoading ? (
              <Spinner />
            ) : projects.items.length ? (
              <div className="space-y-4">
                {projects.items.map((p) => (
                  <ProjectCard key={p._id} project={p} />
                ))}
              </div>
            ) : (
              <EmptyState title={t("No open projects right now")} text={t("Check back soon or improve your services meanwhile.")} />
            )}
          </section>
          <section className="lg:col-span-2 space-y-6">
            <div>
              <div className="flex items-center justify-between mb-4">
                <h2 className="text-xl font-semibold">{t("Recent orders")}</h2>
                <Link to="/orders?role=seller" className="text-[#5BBB7B] text-sm font-medium">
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
                <EmptyState title={t("No orders yet")} text={t("Publish a service or send proposals to get your first order.")} />
              )}
            </div>
            <Card>
              <h3 className="font-semibold mb-3">{t("Shortcuts")}</h3>
              <ul className="space-y-2 text-sm">
                <li><Link className="hover:text-[#5BBB7B]" to="/manageservices">{t("Manage my services")}</Link></li>
                <li><Link className="hover:text-[#5BBB7B]" to="/manageproducts">{t("Manage my products")}</Link></li>
                <li><Link className="hover:text-[#5BBB7B]" to="/proposals">{t("My proposals")}</Link></li>
                <li><Link className="hover:text-[#5BBB7B]" to="/savedprojects">{t("Saved projects")}</Link></li>
                <li><Link className="hover:text-[#5BBB7B]" to={`/profile/${currentUser._id}`}>{t("View my public profile")}</Link></li>
                <li><Link className="hover:text-[#5BBB7B]" to="/settings/get-paid">{t("Payout method")}</Link></li>
              </ul>
            </Card>
          </section>
        </div>
      </Container>
    </div>
  );
};

export default HomeFreelancer;
