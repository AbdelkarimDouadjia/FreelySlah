import PropTypes from "prop-types";
import { useContext } from "react";
import { Link } from "react-router-dom";
import { FiBookmark, FiCalendar, FiDollarSign, FiUser } from "react-icons/fi";
import { useQuery } from "@tanstack/react-query";
import { AuthContext } from "../../context/AuthContext";
import { DeskHeader, DeskQueue, DeskSection, DeskStats } from "../HomeClient/Desk";
import { Container, EmptyState, ErrorState, Spinner } from "../../components/ui";
import ProjectCard from "../../components/cards/ProjectCard.jsx";
import OrderRow from "../../components/OrderRow.jsx";
import useList from "../../hooks/useList";
import newRequest from "../../utils/newRequest";
import GettingStarted from "../../components/GettingStarted.jsx";
import { formatDate, formatDZD, userName } from "../../utils/format";
import { t } from "../../i18n";

const Supervision = ({ order }) => {
  const { projectId } = order;
  const workspace = useQuery({
    queryKey: ["workspace", projectId],
    queryFn: async () => (await newRequest.get(`/workspace/${projectId}`)).data,
  });
  const tasks = workspace.data?.tasks.filter(task => task.status !== "cancelled") || [];
  const done = tasks.filter(task => task.status === "done").length;
  const overdue = tasks.filter(task => task.dueDate && Date.parse(task.dueDate) < Date.now() && task.status !== "done").length;
  const lastReport = Math.max(0, ...(workspace.data?.reports || []).map(r => Date.parse(r.createdAt) || 0));
  return (
    <article>
      <Link className="font-semibold hover:underline" to={`/project/${projectId}/workspace`}><bdi>{workspace.data?.project.title || order.title}</bdi></Link>
      {workspace.isError ? <ErrorState error={workspace.error} onRetry={workspace.refetch} /> : workspace.isLoading ? <Spinner /> : (
        <>
          <div className="desk-meta">
            <span>{t("Done")} · {done} / {tasks.length}</span>
            <span>{t("Blocked")} · {tasks.filter(task => task.status === "blocked").length}</span>
            <span>{t("Risks")} · {workspace.data.risks.filter(risk => risk.status !== "closed").length}</span>
            <span>{t("In review")} · {tasks.filter(task => task.status === "review").length}</span>
            {overdue > 0 && <span className="desk-warning">{t("overdue")} · {overdue}</span>}
            <span className={Date.now() - lastReport > 7 * 86400000 ? "desk-warning" : ""}>{lastReport ? t("Last report {{date}}", { date: formatDate(lastReport) }) : t("No report yet")}</span>
          </div>
          {tasks.length > 0 && <progress aria-label={t("Done")} value={done} max={tasks.length} />}
        </>
      )}
    </article>
  );
};
Supervision.propTypes = { order: PropTypes.object.isRequired };

const HomeFreelancer = () => {
  const { currentUser } = useContext(AuthContext);
  const stats = useQuery({ queryKey: ["order-stats"], queryFn: async () => (await newRequest.get("/orders/stats")).data });
  const orders = useList("orders", "/orders", { role: "seller", limit: 5 });
  const projects = useList("projects", "/projects", { limit: 5 });
  const commitments = useList("orders", "/orders", { role: "seller", status: "active", limit: 50 });
  const byDue = [...commitments.items].sort((a, b) => (Date.parse(a.dueDate) || Infinity) - (Date.parse(b.dueDate) || Infinity));
  const supervised = byDue.filter(order => order.seat?.kind === "supervisor" && order.projectId);
  const s = stats.data?.seller || {};
  const wallet = stats.data?.wallet || {};
  const now = Date.now();
  const late = byDue.filter((o) => Date.parse(o.dueDate) < now);
  const soon = byDue.filter((o) => Date.parse(o.dueDate) >= now && Date.parse(o.dueDate) - now < 3 * 86400000);

  return (
    <Container className="role-desk">
      <DeskHeader scene="/scenes/homeoffice.webp" label={t("Freelancer workspace")} title={<>{t("Welcome back,")} <bdi>{userName(currentUser)}</bdi></>}>
        <Link to="/createservice" className="btn-primary">{t("+ New service")}</Link>
        <Link to="/createproduct" className="btn-outline">{t("+ New product")}</Link>
      </DeskHeader>
      <GettingStarted sales={s.completed?.count || 0} />
      <DeskStats query={stats} items={[
        { label: t("Available balance"), value: wallet.balance == null ? "—" : wallet.balance, format: formatDZD, to: "/wallet" },
        { label: t("Total earned"), value: wallet.totalEarned == null ? "—" : wallet.totalEarned, format: formatDZD, to: "/wallet" },
        { label: t("Active orders"), value: (s.active?.count || 0) + (s.delivered?.count || 0), to: "/orders?role=seller&status=active,delivered" },
        { label: t("Completed orders"), value: s.completed?.count || 0, to: "/orders?role=seller&status=completed" },
      ]} />
      <DeskQueue
        loading={stats.isLoading || commitments.isLoading}
        items={[
          late.length > 0 && { tone: "urgent", text: t("{{count}} commitment is past its deadline", { count: late.length }), to: "/orders?role=seller&status=active", action: t("Deliver or talk to the client") },
          soon.length > 0 && { text: t("{{count}} commitment is due within 3 days", { count: soon.length }), to: "/orders?role=seller&status=active", action: t("See the deadlines") },
          wallet.balance > 0 && { text: t("{{amount}} is available to withdraw", { amount: formatDZD(wallet.balance) }), to: "/wallet", action: t("Withdraw") },
        ]}
      />
      <nav className="desk-nav" aria-label={t("Shortcuts")}>
        <Link to="/proposals">{t("My proposals")}</Link>
        <Link to="/appointments">{t("Appointments")}</Link>
        <Link to="/settings/availability">{t("Availability and capacity")}</Link>
        <Link to="/settings/supervisor">{t("Supervisor settings")}</Link>
        <Link to="/manageproducts">{t("Manage my products")}</Link>
        <Link to="/manageservices">{t("Manage my services")}</Link>
      </nav>
      <div className="desk-columns">
        <div className="space-y-8">
          {supervised.length > 0 && (
            <DeskSection title={t("Projects I supervise")} to="/orders?role=seller&type=project&status=active" action={t("All orders")}>
              <div className="desk-sheet">
                {supervised.slice(0, 3).map(order => <Supervision key={order._id} order={order} />)}
              </div>
            </DeskSection>
          )}
          <DeskSection title={t("Current commitments")} to={byDue.length ? "/orders?role=seller&status=active" : undefined} action={t("Active orders")}>
            {commitments.isError ? <ErrorState error={commitments.error} onRetry={commitments.refetch} /> : commitments.isLoading ? <Spinner /> : byDue.length ? (
              <div className="desk-sheet">
                {byDue.slice(0, 5).map(order => (
                  <article key={order._id} className="desk-project">
                    <div>
                      <Link dir="auto" to={`/orders/${order._id}`}>{order.title}</Link>
                      <div className="desk-meta">
                        <bdi>{userName(order.buyer)}</bdi>
                        {order.dueDate && <span className={Date.parse(order.dueDate) < Date.now() ? "desk-warning" : ""}>{t("Deadline")} · {formatDate(order.dueDate)}</span>}
                        {order.projectId && <Link to={`/project/${order.projectId}/workspace`}>{t("Workspace")}</Link>}
                      </div>
                    </div>
                  </article>
                ))}
              </div>
            ) : <div className="desk-call desk-empty"><span>{t("No active orders")}</span><Link to="/findjob">{t("Browse projects")}</Link></div>}
          </DeskSection>
          <DeskSection title={t("Projects you may like")} to="/findjob" action={t("Browse all")}>
            {projects.isError ? <ErrorState error={projects.error} onRetry={projects.refetch} /> : projects.isLoading ? (
              <Spinner />
            ) : projects.items.length ? (
              <div className="desk-sheet">
                {projects.items.map((p) => (
                  <ProjectCard key={p._id} project={p} />
                ))}
              </div>
            ) : (
              <EmptyState title={t("No open projects right now")} text={t("Check back soon or improve your services meanwhile.")} />
            )}
          </DeskSection>
        </div>
        <div className="space-y-8">
          <DeskSection title={t("Recent orders")} to="/orders?role=seller" action={t("All orders")}>
              {orders.isError ? <ErrorState error={orders.error} onRetry={orders.refetch} /> : orders.isLoading ? (
                <Spinner />
              ) : orders.items.length ? (
                <div className="desk-sheet">
                  {orders.items.map((o) => (
                    <OrderRow key={o._id} order={o} viewerId={currentUser._id} />
                  ))}
                </div>
              ) : (
                <EmptyState title={t("No orders yet")} text={t("Publish a service or send proposals to get your first order.")} />
              )}
          </DeskSection>
          <DeskSection title={t("Shortcuts")}>
            <div className="desk-tiles">
              <Link to="/savedprojects"><FiBookmark aria-hidden="true" /><span>{t("Saved projects")}</span></Link>
              <Link to={`/profile/${currentUser._id}`}><FiUser aria-hidden="true" /><span>{t("View my public profile")}</span></Link>
              <Link to="/settings/get-paid"><FiDollarSign aria-hidden="true" /><span>{t("Payout method")}</span></Link>
              <Link to="/settings/availability"><FiCalendar aria-hidden="true" /><span>{t("Availability")}</span></Link>
            </div>
          </DeskSection>
        </div>
      </div>
    </Container>
  );
};

export default HomeFreelancer;
