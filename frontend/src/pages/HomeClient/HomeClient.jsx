import { useContext } from "react";
import { Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { DeskHeader, DeskQueue, DeskSection, DeskStats } from "./Desk";
import { Container, EmptyState, ErrorState, Spinner, StatusBadge } from "../../components/ui";
import OrderRow from "../../components/OrderRow.jsx";
import TalentCard from "../../components/cards/TalentCard.jsx";
import TabSection from "../../components/section/TabSection";
import { PopularServices } from "../Home/Shelves.jsx";
import useList from "../../hooks/useList";
import newRequest from "../../utils/newRequest";
import { AuthContext } from "../../context/AuthContext";
import { budgetLabel, formatDate, formatDZD, userName } from "../../utils/format";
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
  const withProposals = projects.items.filter((p) => p.status === "open" && p.proposalsCount > 0);
  const proposalCount = withProposals.reduce((n, p) => n + p.proposalsCount, 0);

  return (
    <>
      <Container className="role-desk">
        <DeskHeader scene="/scenes/workshop.webp" label={t("Client workspace")} title={<>{t("Hello,")} <bdi>{userName(currentUser)}</bdi></>}>
          <Link to="/createproject" className="btn-primary">{t("+ Post a project")}</Link>
          <Link to="/findservice" className="btn-outline">{t("Browse services")}</Link>
        </DeskHeader>
        <DeskStats query={stats} items={[
          { label: t("In progress"), value: b.active?.count ?? 0, to: "/orders?role=buyer&status=active" },
          { label: t("Needs review"), value: b.delivered?.count ?? 0, to: "/orders?role=buyer&status=delivered", priority: b.delivered?.count > 0 },
          { label: t("Disputed"), value: b.disputed?.count ?? 0, to: "/orders?role=buyer&status=disputed", priority: b.disputed?.count > 0 },
          { label: t("Completed orders"), value: b.completed?.count ?? 0, to: "/orders?role=buyer&status=completed" },
        ]} />
        <nav className="desk-nav" aria-label={t("Shortcuts")}>
          <Link to="/orders?role=buyer&status=pending_payment">{t("Awaiting payment")}</Link>
          <Link to="/findtalent">{t("Find talent")}</Link>
          <Link to="/supervisors">{t("Find a supervisor")}</Link>
          <Link to="/appointments">{t("Appointments")}</Link>
          <Link to="/findproduct">{t("Shop products")}</Link>
        </nav>
        <DeskQueue
          loading={stats.isLoading || projects.isLoading}
          items={[
            b.disputed?.count > 0 && { tone: "urgent", text: t("{{count}} order in dispute", { count: b.disputed.count }), to: "/orders?role=buyer&status=disputed", action: t("Open the disputes") },
            b.delivered?.count > 0 && { tone: "urgent", text: t("{{count}} delivery waits for your review", { count: b.delivered.count }), to: "/orders?role=buyer&status=delivered", action: t("Review deliveries") },
            proposalCount > 0 && { text: t("{{count}} proposal to compare on your open projects", { count: proposalCount }), to: "/manageprojects", action: t("Compare proposals") },
          ]}
        />

        <div className="desk-columns">
          <DeskSection title={t("My projects")} to="/manageprojects" action={t("Manage projects")}>
            {projects.isError ? <ErrorState error={projects.error} onRetry={projects.refetch} /> : projects.isLoading ? (
              <Spinner />
            ) : projects.items.length ? (
              <div className="desk-sheet">
                {projects.items.map((p) => (
                  <article key={p._id} className="desk-project">
                    <div>
                      <Link dir="auto" to={`/manageprojects/${p._id}`}>{p.title}</Link>
                      <div className="desk-meta">
                        <bdi>{p.isTeam && p.budget ? formatDZD(p.budget) : budgetLabel(p)}</bdi>
                        <span>{t("Proposals")} · {p.proposalsCount ?? 0}</span>
                        {p.deadline && <span>{t("Deadline")} · {formatDate(p.deadline)}</span>}
                        {p.status === "in_progress" && <Link to={`/project/${p._id}/workspace`}>{t("Workspace")}</Link>}
                      </div>
                    </div>
                    <StatusBadge status={p.status} map={PROJECT_STATUS} />
                  </article>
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
          </DeskSection>
          <DeskSection title={t("Recent orders")} to="/orders?role=buyer" action={t("All orders")}>
            {orders.isError ? <ErrorState error={orders.error} onRetry={orders.refetch} /> : orders.isLoading ? (
              <Spinner />
            ) : orders.items.length ? (
              <div className="desk-sheet">
                {orders.items.map((o) => (
                  <OrderRow key={o._id} order={o} viewerId={currentUser._id} />
                ))}
              </div>
            ) : (
              <EmptyState title={t("No orders yet")} text={t("Order a service or a product and track it here.")} />
            )}
          </DeskSection>
        </div>
      </Container>

      <Container><TabSection /></Container>
      <PopularServices title={t("Services you might need")} />
      {talent.items.length > 0 && (
        <Container className="py-12">
          <div className="flex items-end justify-between mb-6">
            <h2 className="text-3xl font-bold">{t("Top rated freelancers")}</h2>
            <Link to="/findtalent?sort=rating" className="text-fs-brand font-medium">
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
