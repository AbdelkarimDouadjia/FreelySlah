import { useState } from "react";
import { Link } from "react-router-dom";
import { useQuery, useQueryClient, keepPreviousData } from "@tanstack/react-query";
import { toast } from "react-toastify";
import { DeskHeader, DeskQueue, DeskSection, DeskStats } from "../HomeClient/Desk";
import { Card, Container, EmptyState, ErrorState, Modal, Pagination, Spinner, StatusBadge } from "../../components/ui";
import useQueryParams from "../../hooks/useQueryParams";
import newRequest, { getErrorMessage } from "../../utils/newRequest";
import { PROJECT_STATUS, codeLabel, formatDate, formatDateTime, formatDZD, paymentLabel, payoutLabel, userName } from "../../utils/format";
import { t, N_ } from "../../i18n";
import { askConfirm, askText } from "../../components/Dialogs/dialogs";

const LIMIT = 25;

/** Admin list endpoints answer either { items, total } or an array + X-Total-Count. */
const useAdminList = (key, url, params) =>
  useQuery({
    queryKey: ["admin", key, params],
    queryFn: async () => {
      const res = await newRequest.get(url, { params: { limit: LIMIT, ...params } });
      if (Array.isArray(res.data)) return { items: res.data, total: Number(res.headers["x-total-count"] || res.data.length) };
      return res.data;
    },
    placeholderData: keepPreviousData,
  });

let running = false;
/** One action at a time: a double click must not refund, pay or announce twice. True when it worked, so a form only closes then. */
const run = async (fn, msg, qc) => {
  if (running) {
    toast.info(t("Wait for the last action to finish."), { toastId: "admin-running" });
    return false;
  }
  running = true;
  try {
    await fn();
    toast.success(t(msg));
    qc.invalidateQueries({ queryKey: ["admin"] });
    return true;
  } catch (err) {
    toast.error(getErrorMessage(err));
    return false;
  } finally {
    running = false;
  }
};

const Table = ({ q, cols, page, setPage }) => {
  if (q.isLoading) return <Spinner />;
  if (q.isError) return <ErrorState error={q.error} onRetry={q.refetch} />;
  const items = q.data?.items || [];
  if (!items.length) return <EmptyState title={t("Nothing to show")} />;
  return (
    <>
      <div className="desk-admin-table bg-white border border-[#E9E9E9] rounded-xl overflow-x-auto">
        <table className="w-full text-sm">
          <thead>
            <tr className="text-start text-gray-500 border-b">
              {cols.map(([label]) => (
                <th key={label} className="px-4 py-3 font-medium whitespace-nowrap">{label ? t(label) : <span className="sr-only">{t("Actions")}</span>}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {items.map((row) => (
              <tr key={row._id} className="border-b last:border-0 align-top">
                {cols.map(([label, render]) => (
                  <td key={label} className="px-4 py-3"><span aria-hidden="true" className="hidden max-sm:block text-xs text-gray-500">{label ? t(label) : ""}</span>{render(row)}</td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <Pagination page={page} pages={Math.ceil((q.data?.total || 0) / LIMIT)} onChange={setPage} />
    </>
  );
};
Table.propTypes = {};

const Overview = () => {
  const stats = useQuery({ queryKey: ["admin", "stats"], queryFn: async () => (await newRequest.get("/admin/stats")).data });
  if (stats.isLoading) return <Spinner />;
  if (stats.isError) return <ErrorState error={stats.error} onRetry={stats.refetch} />;
  const { data } = stats;
  const o = data.orders || {};
  const history = data.signupsByDay || [];
  const max = Math.max(1, ...history.map(d => d.count));
  return (
    <div className="space-y-8">
      <DeskQueue
        items={[
          data.mail === "refused" && { tone: "urgent", text: t("No email leaves the site: the mail service refuses its key. Create a new key there and put it in the server's settings (BREVO_API_KEY).") },
          data.mail === "off" && { tone: "urgent", text: t("No email leaves the site: no mail service is set up. People can't reset their password.") },
          o.disputed?.count > 0 && { tone: "urgent", text: t("{{count}} order in dispute", { count: o.disputed.count }), to: "/admin?tab=orders&status=disputed", action: t("Open the disputes") },
          data.pendingWithdrawals.count > 0 && { tone: "urgent", text: t("{{count}} withdrawal to pay ({{amount}})", { count: data.pendingWithdrawals.count, amount: formatDZD(data.pendingWithdrawals.amount) }), to: "/admin?tab=withdrawals", action: t("Pay withdrawals") },
          data.errors > 0 && { text: t("{{count}} error to look at", { count: data.errors }), to: "/admin?tab=errors", action: t("See the errors") },
          data.newContacts > 0 && { text: t("{{count}} new contact message", { count: data.newContacts }), to: "/admin?tab=contacts", action: t("Read the messages") },
        ]}
      />
      <DeskSection title={t("Awaiting action")} to="/admin?tab=reconciliation" action={t("Reconciliation")}>
        <DeskStats query={stats} items={[
          { label: t("Disputes"), value: o.disputed?.count ?? 0, to: "/admin?tab=orders&status=disputed" },
          { label: t("Withdrawals to pay"), value: data.pendingWithdrawals.count, to: "/admin?tab=withdrawals", priority: data.pendingWithdrawals.count > 0 },
          { label: t("New contact messages"), value: data.newContacts, to: "/admin?tab=contacts" },
          { label: t("Active orders"), value: (o.active?.count || 0) + (o.delivered?.count || 0), to: "/admin?tab=orders&status=active,delivered" },
        ]} />
        <nav className="desk-nav" aria-label={t("Moderation")}>
          <Link to="/admin?tab=reports">{t("Reports")}</Link>
          <Link to="/admin?tab=credentials">{t("Credentials")}</Link>
          <Link to="/admin?tab=quarantine">{t("Quarantine")}</Link>
          <Link to="/admin?tab=withdrawals">{t("Withdrawals to pay")} · <bdi>{formatDZD(data.pendingWithdrawals.amount)}</bdi></Link>
        </nav>
      </DeskSection>
      <div className="desk-ops">
        <DeskSection title={t("Completed orders")} to="/admin?tab=orders&status=completed" action={t("Orders")}>
          <dl>
            <div><dt>{t("Completed orders")}</dt><dd>{o.completed?.count ?? 0}</dd></div>
            <div><dt>{t("Gross volume")}</dt><dd><bdi>{formatDZD(data.gmv)}</bdi></dd></div>
            <div><dt>{t("Platform revenue")}</dt><dd><bdi>{formatDZD(data.platformRevenue)}</bdi></dd></div>
          </dl>
        </DeskSection>
        <DeskSection title={t("Marketplace")} to="/admin?tab=users" action={t("Users")}>
          <dl>
            <div><dt>{t("Users")}<small>{t("Freelancers")} · {data.freelancers} / {t("Clients")} · {data.clients}</small></dt><dd>{data.users}</dd></div>
            <div><dt>{t("Suspended users")}</dt><dd>{data.suspended}</dd></div>
            <div><dt>{t("Open projects")}</dt><dd>{data.openProjects}</dd></div>
            <div><dt>{t("Services")}</dt><dd>{data.gigs}</dd></div>
            <div><dt>{t("Products")}</dt><dd>{data.products}</dd></div>
          </dl>
        </DeskSection>
      </div>
      <details>
        <summary className="cursor-pointer font-semibold py-3">{t("Sign-ups, last 30 days")} · {data.newUsers}</summary>
        <dl className="desk-sheet">
          {history.map(d => (
            <div className="flex items-center justify-between gap-4" key={d._id}>
              <dt><bdi>{d._id}</bdi></dt>
              <dd className="flex-1 flex items-center gap-3 justify-end">
                <span aria-hidden="true" className="h-2 bg-fs-brand" style={{ width: `${(d.count / max) * 90}%` }} />
                {d.count}
              </dd>
            </div>
          ))}
        </dl>
      </details>
    </div>
  );
};

const Users = () => {
  const qc = useQueryClient();
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState("");
  const [role, setRole] = useState("");
  const q = useAdminList("users", "/admin/users", { page, search, role });
  const update = (u, body, msg) => run(() => newRequest.put(`/admin/users/${u._id}`, body), msg, qc);
  return (
    <>
      <div className="flex flex-wrap gap-2 mb-4">
        <input className="form-input max-w-xs" aria-label={t("Search name or email")} placeholder={t("Search name or email")} value={search} onChange={(e) => { setSearch(e.target.value); setPage(1); }} />
        <select aria-label={t("Role")} className="form-input !w-auto" value={role} onChange={(e) => { setRole(e.target.value); setPage(1); }}>
          <option value="">{t("All users")}</option>
          <option value="freelancer">{t("Freelancers")}</option>
          <option value="client">{t("Clients")}</option>
          <option value="admin">{t("Admins")}</option>
        </select>
      </div>
      <Table
        q={q}
        page={page}
        setPage={setPage}
        cols={[
          [N_("User"), (u) => (
            <Link to={`/profile/${u._id}`} className="hover:text-fs-brand">
              <span className="font-medium"><bdi>{userName(u)}</bdi></span>
              <span className="block text-xs text-gray-500">{u.email}</span>
            </Link>
          )],
          [N_("Type"), (u) => (u.role === "admin" ? t("Admin") : u.isSeller ? t("Freelancer") : t("Client"))],
          [N_("Joined"), (u) => formatDate(u.createdAt)],
          [N_("Balance"), (u) => formatDZD(u.balance)],
          [N_("Status"), (u) => (u.isSuspended ? <span className="text-red-600">{t("Suspended")}</span> : t("Active"))],
          ["", (u) => (
            <span className="flex flex-wrap gap-3 whitespace-nowrap">
              <button className="hover:underline" onClick={() => update(u, { isSuspended: !u.isSuspended }, u.isSuspended ? N_("User reactivated") : N_("User suspended"))}>
                {u.isSuspended ? t("Reactivate") : t("Suspend")}
              </button>
              <button className="hover:underline" onClick={() => update(u, { isIdVerified: !u.isIdVerified }, N_("Verification updated"))}>
                {u.isIdVerified ? t("Unverify") : t("Verify ID")}
              </button>
              <button className="hover:underline" onClick={() => update(u, { role: u.role === "admin" ? "user" : "admin" }, N_("Role updated"))}>
                {u.role === "admin" ? t("Remove admin") : t("Make admin")}
              </button>
              <button
                className="text-red-600 hover:underline"
                onClick={async () => (await askConfirm(t("Delete {{name}} and their listings?", { name: userName(u) }), { danger: true, confirmLabel: t("Delete") })) && run(() => newRequest.delete(`/admin/users/${u._id}`), N_("User deleted"), qc)}
              >
                {t("Delete")}
              </button>
            </span>
          )],
        ]}
      />
    </>
  );
};

// the refund being settled: one for returned items, or the order's full refund
const rf = (o) => o.part || o.refund || {};

const Orders = () => {
  const qc = useQueryClient();
  const [params] = useQueryParams();
  const [page, setPage] = useState(1);
  const [status, setStatus] = useState(params.status || "disputed");
  const [resolving, setResolving] = useState(null);
  const [note, setNote] = useState("");
  const [refunding, setRefunding] = useState(null);
  const [reference, setReference] = useState("");
  const q = useAdminList("orders", "/admin/orders", { page, status });
  const settle = (action) =>
    run(
      () => newRequest.post(`/admin/orders/${refunding._id}/refund`, { action, reference, note, ...(refunding.part && { partialId: refunding.part._id }) }),
      action === "confirm" ? N_("Refund recorded") : action === "check" ? N_("Refund status checked") : N_("Refund retried"),
      qc
    ).then((done) => {
      if (!done) return;
      setRefunding(null);
      setReference("");
      setNote("");
    });
  const resolve = (action) =>
    run(() => newRequest.post(`/admin/orders/${resolving._id}/resolve`, { action, note }), action === "release" ? N_("Payment released to the seller") : N_("Buyer refunded"), qc).then((done) => {
      if (!done) return;
      setResolving(null);
      setNote("");
    });
  return (
    <>
      <select aria-label={t("Status")} className="form-input !w-auto mb-4" value={status} onChange={(e) => { setStatus(e.target.value); setPage(1); }}>
        <option value="">{t("All orders")}</option>
        <option value="disputed">{t("Disputed")}</option>
        <option value="active,delivered">{t("In progress")}</option>
        <option value="completed">{t("Completed")}</option>
        <option value="pending_payment">{t("Awaiting payment")}</option>
        <option value="refund_pending">{t("Refunds to settle")}</option>
        <option value="cancelled,refunded">{t("Cancelled / refunded")}</option>
      </select>
      <Table
        q={q}
        page={page}
        setPage={setPage}
        cols={[
          [N_("Order"), (o) => (
            <Link to={`/orders/${o._id}`} className="hover:text-fs-brand">
              <span className="font-medium line-clamp-1">{o.title}</span>
              <span className="block text-xs text-gray-500">#{o.invoiceNumber || o._id.slice(-8)} · {codeLabel(o.type)} · {formatDate(o.createdAt)}</span>
            </Link>
          )],
          [N_("Buyer → Seller"), (o) => `${userName(o.buyer)} → ${userName(o.seller)}`],
          [N_("Amount"), (o) => formatDZD(o.price)],
          [N_("Payment"), (o) =>
            `${paymentLabel(o.paymentMethod)} · ${codeLabel(o.paymentStatus)}${o.refund?.status ? ` · ${t("refund")} ${codeLabel(o.refund.status)}` : ""}${o.refundedAmount ? ` · ${t("{{amount}} returned", { amount: formatDZD(o.refundedAmount) })}` : ""}`],
          [N_("Status"), (o) => <StatusBadge status={o.status} />],
          ["", (o) => {
            // a refund for returned items that a person has to send or check
            const part = o.partialRefunds?.find((r) => r.status !== "succeeded");
            return part ? (
              <button className="text-orange-700 hover:underline whitespace-nowrap" onClick={() => setRefunding({ ...o, part })}>
                {t("Settle return refund")}
              </button>
            ) : ["disputed", "active", "delivered"].includes(o.status) ? (
              <button className="text-fs-brand hover:underline whitespace-nowrap" onClick={() => setResolving(o)}>
                {t("Resolve")}
              </button>
            ) : o.paymentStatus === "refund_pending" ? (
              <button className="text-orange-700 hover:underline whitespace-nowrap" onClick={() => setRefunding(o)}>
                {t("Settle refund")}
              </button>
            ) : null;
          }],
        ]}
      />
      <Modal open={!!resolving} onClose={() => setResolving(null)} title={t("Resolve order")}>
        {resolving && (
          <>
            <p className="font-medium">{resolving.title}</p>
            <p className="text-sm text-gray-500 mb-3">{formatDZD(resolving.price)} · {paymentLabel(resolving.paymentMethod)}</p>
            {resolving.dispute?.reason && (
              <div className="bg-red-50 border border-red-200 rounded-lg p-3 text-sm mb-4">
                <p className="font-medium">{t("Dispute by the")} {codeLabel(resolving.dispute.openedBy)}</p>
                <p className="whitespace-pre-line">{resolving.dispute.reason}</p>
              </div>
            )}
            <textarea className="form-input" aria-label={t("Decision note shared with both parties")} placeholder={t("Decision note shared with both parties")} value={note} onChange={(e) => setNote(e.target.value)} />
            <div className="grid grid-cols-2 gap-3 mt-4">
              <button className="btn-primary" onClick={() => resolve("release")}>{t("Release to seller")}</button>
              <button className="btn-danger" onClick={() => resolve("refund")}>{t("Refund buyer")}</button>
            </div>
          </>
        )}
      </Modal>
      <Modal open={!!refunding} onClose={() => setRefunding(null)} title={t("Settle refund")}>
        {refunding && (
          <>
            <p className="font-medium">{refunding.title}</p>
            <p className="text-sm text-gray-500 mb-3">
              {formatDZD(rf(refunding).amount ?? refunding.price)} · {paymentLabel(refunding.paymentMethod)} {refunding.part ? t("· returned items") : ""} {t("· refund")} {codeLabel(rf(refunding).status || "requested")}
            </p>
            {rf(refunding).reason && <p className="text-sm mb-2">{t("Reason:")} {rf(refunding).reason}</p>}
            {rf(refunding).error && <p className="text-sm text-red-700 mb-2">{t("Last error:")} {rf(refunding).error}</p>}
            {refunding.paymentMethod === "stripe" ? (
              <div className="grid grid-cols-2 gap-3 mb-4">
                <button className="btn-outline" onClick={() => settle("retry")}>{t("Retry Stripe refund")}</button>
                <button className="btn-outline" onClick={() => settle("check")} disabled={!rf(refunding).providerRefundId}>{t("Check status")}</button>
              </div>
            ) : (
              <p className="text-sm bg-orange-50 border border-orange-200 rounded-lg p-3 mb-4">
                {t("Chargily has no refund API. Send the money back to the buyer (Chargily dashboard or bank / CCP transfer), then record the reference here.")}
              </p>
            )}
            <input className="form-input mb-2" aria-label={t("Refund reference (transfer or provider id)")} placeholder={t("Refund reference (transfer or provider id)")} value={reference} onChange={(e) => setReference(e.target.value)} />
            <textarea className="form-input" aria-label={t("Note (optional)")} placeholder={t("Note (optional)")} value={note} onChange={(e) => setNote(e.target.value)} />
            <button className="btn-primary w-full mt-4" disabled={!reference.trim()} onClick={() => settle("confirm")}>
              {t("I refunded the buyer – record it")}
            </button>
          </>
        )}
      </Modal>
    </>
  );
};

const SEVERITY = { critical: "bg-red-100 text-red-800", high: "bg-orange-100 text-orange-800", medium: "bg-yellow-100 text-yellow-800" };
const TOTAL_LABELS = {
  paidIn: N_("Paid in by clients"),
  heldInEscrow: N_("Held (work in progress)"),
  releasedToSellers: N_("Released to sellers"),
  platformFees: N_("Platform fees earned"),
  refunded: N_("Refunded"),
  refundsPending: N_("Refunds pending"),
  withdrawalsPaid: N_("Withdrawals paid"),
  withdrawalsPending: N_("Withdrawals pending"),
  codFeesCharged: N_("Platform fees on cash orders"),
  owedBySellers: N_("Fees owed by sellers (negative balances)"),
  sellersOwing: N_("Sellers with a negative balance"),
};
const COUNTS = new Set(["sellersOwing"]);

// Cross-check of payments, orders, fees, ledger, refunds, withdrawals and balances
const Reconciliation = () => {
  const { data, isLoading, refetch, isFetching, error } = useQuery({
    queryKey: ["admin", "reconciliation"],
    queryFn: async () => (await newRequest.get("/admin/reconciliation")).data,
  });
  if (isLoading) return <Spinner />;
  if (error) return <ErrorState error={error} onRetry={refetch} />;
  return (
    <>
      <div className="flex items-center justify-between mb-4">
        <p className="text-sm text-gray-500">{t("Checked")} {formatDateTime(data.checkedAt)}</p>
        <button className="btn-outline" onClick={() => refetch()} disabled={isFetching}>{isFetching ? t("Checking…") : t("Run again")}</button>
      </div>
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3 mb-6">
        {Object.entries(data.totals).map(([k, v]) => (
          <Card key={k}>
            <p className="text-xs text-gray-500">{t(TOTAL_LABELS[k] || k)}</p>
            <p className="font-semibold">{COUNTS.has(k) ? v : formatDZD(v)}</p>
          </Card>
        ))}
      </div>
      {data.exceptions.length === 0 ? (
        <EmptyState title={t("Everything reconciles")} text={t("Payments, orders, fees, ledger, refunds, withdrawals and balances agree.")} />
      ) : (
        <Card className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="text-start text-gray-500">
                <th className="py-2 pe-3">{t("Severity")}</th><th className="pe-3">{t("Problem")}</th><th className="pe-3">{t("Record")}</th><th>{t("Details")}</th>
              </tr>
            </thead>
            <tbody>
              {data.exceptions.map((e, i) => (
                <tr key={i} className="border-t">
                  <td className="py-2 pe-3"><span className={`px-2 py-0.5 rounded text-xs ${SEVERITY[e.severity] || ""}`}>{codeLabel(e.severity)}</span></td>
                  <td className="pe-3">{codeLabel(e.kind)}</td>
                  <td className="pe-3 font-mono text-xs">{e.ref}</td>
                  <td>{e.detail}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
      )}
    </>
  );
};

const Withdrawals = () => {
  const qc = useQueryClient();
  const [page, setPage] = useState(1);
  const [status, setStatus] = useState("pending");
  const q = useAdminList("withdrawals", "/admin/withdrawals", { page, status });
  const process = async (w, s) => {
    const adminNote = s === "rejected"
      ? await askText(t("Reason for rejection (shown to the user)"), "", { title: t("Reject the withdrawal"), required: true })
      : await askText(t("Transfer reference (optional)"), "", { title: t("Mark as paid") });
    if (adminNote === null) return;
    run(() => newRequest.put(`/admin/withdrawals/${w._id}`, { status: s, adminNote }), s === "paid" ? N_("Marked as paid") : N_("Withdrawal rejected and refunded to balance"), qc);
  };
  return (
    <>
      <select aria-label={t("Status")} className="form-input !w-auto mb-4" value={status} onChange={(e) => { setStatus(e.target.value); setPage(1); }}>
        <option value="pending">{t("Pending")}</option>
        <option value="paid">{t("Paid")}</option>
        <option value="rejected">{t("Rejected")}</option>
        <option value="">{t("All")}</option>
      </select>
      <Table
        q={q}
        page={page}
        setPage={setPage}
        cols={[
          [N_("User"), (w) => <span><bdi>{userName(w.user)}</bdi><span className="block text-xs text-gray-500">{w.user?.email}</span></span>],
          [N_("Amount"), (w) => <b>{formatDZD(w.amount)}</b>],
          [N_("Send to"), (w) => (
            <span className="text-xs">
              {payoutLabel(w.method)}
              <br />
              {w.accountName} · {w.accountNumber}
            </span>
          )],
          [N_("Requested"), (w) => formatDateTime(w.createdAt)],
          [N_("Status"), (w) => w.status + (w.adminNote ? ` · ${w.adminNote}` : "")],
          ["", (w) =>
            w.status === "pending" ? (
              <span className="flex gap-3 whitespace-nowrap">
                <button className="text-fs-brand hover:underline" onClick={() => process(w, "paid")}>{t("Mark paid")}</button>
                <button className="text-red-600 hover:underline" onClick={() => process(w, "rejected")}>{t("Reject")}</button>
              </span>
            ) : null],
        ]}
      />
    </>
  );
};

const TARGET_LINKS = {
  gig: (id) => `/service/${id}`,
  product: (id) => `/product/${id}`,
  project: (id) => `/project/${id}`,
  user: (id) => `/profile/${id}`,
};

const Reports = () => {
  const qc = useQueryClient();
  const [page, setPage] = useState(1);
  const [status, setStatus] = useState("open");
  const q = useAdminList("reports", "/admin/reports", { page, status });
  const decide = async (r, s, action) => {
    const resolution = await askText(s === "dismissed" ? t("Why is no action needed? (internal note)") : t("What was done, and why? (internal note)"), "", { title: t("Close the report") });
    if (resolution === null) return;
    run(() => newRequest.put(`/admin/reports/${r._id}`, { status: s, action, resolution }), N_("Report handled"), qc);
  };
  return (
    <>
      <select aria-label={t("Status")} className="form-input !w-auto mb-4" value={status} onChange={(e) => { setStatus(e.target.value); setPage(1); }}>
        <option value="open">{t("Open")}</option>
        <option value="actioned">{t("Actioned")}</option>
        <option value="dismissed">{t("Dismissed")}</option>
        <option value="">{t("All")}</option>
      </select>
      <Table
        q={q}
        page={page}
        setPage={setPage}
        cols={[
          [N_("Reported"), (r) => {
            const link = TARGET_LINKS[r.targetType]?.(r.targetId);
            return (
              <span>
                {link ? <Link to={link} className="text-fs-brand hover:underline">{codeLabel(r.targetType)}</Link> : codeLabel(r.targetType)}
                {r.openReports > 1 && <span className="ms-2 text-xs bg-red-50 text-red-700 rounded px-1.5">{r.openReports} {t("open reports")}</span>}
                <span className="block text-xs text-gray-500">{t("Owner:")} <bdi>{userName(r.owner)}</bdi> {r.owner?.isSuspended ? t("(suspended)") : ""}</span>
              </span>
            );
          }],
          [N_("Reason"), (r) => (
            <span>
              {codeLabel(r.reason)}
              {r.details && <span className="block text-xs text-gray-500 max-w-xs whitespace-pre-wrap">{r.details}</span>}
            </span>
          )],
          [N_("By"), (r) => <span className="text-xs"><bdi>{userName(r.reporter)}</bdi><br />{formatDateTime(r.createdAt)}</span>],
          [N_("Status"), (r) => <span className="text-xs">{codeLabel(r.status)}{r.action && r.action !== "none" ? ` · ${codeLabel(r.action)}` : ""}{r.resolution ? <span className="block text-gray-500">{r.resolution}</span> : null}</span>],
          ["", (r) =>
            r.status === "open" ? (
              <span className="flex flex-col gap-1 whitespace-nowrap text-sm">
                {["gig", "product", "project"].includes(r.targetType) && (
                  <button className="text-start text-amber-700 hover:underline" onClick={() => decide(r, "actioned", "hide_content")}>{t("Hide content")}</button>
                )}
                <button className="text-start text-red-600 hover:underline" onClick={() => decide(r, "actioned", "suspend_user")}>{t("Suspend user")}</button>
                <button className="text-start text-gray-600 hover:underline" onClick={() => decide(r, "dismissed", "none")}>{t("Dismiss")}</button>
              </span>
            ) : null],
        ]}
      />
    </>
  );
};

const Credentials = () => {
  const qc = useQueryClient();
  const [page, setPage] = useState(1);
  const [status, setStatus] = useState("pending");
  const q = useAdminList("credentials", "/admin/credentials", { page, status });
  const review = async (r, s) => {
    const note = await askText(s === "rejected" ? t("Why is it not accepted? (sent to the professional)") : t("Optional note (what you checked)"), "",
      { title: s === "rejected" ? t("Reject the credential") : t("Approve the credential"), required: s === "rejected" });
    if (note === null) return;
    run(() => newRequest.put(`/admin/credentials/${r.userId}/${r.credential._id}`, { status: s, note }), t("Credential reviewed"), qc);
  };
  return (
    <>
      <p className="text-sm text-gray-600 mb-3">
        {t("Check the document against the issuer before verifying. Verifying shows a badge on the professional's services for the trades listed, and “Verified qualification” on their supervisor profile when it backs it.")}
      </p>
      <select aria-label={t("Status")} className="form-input !w-auto mb-4" value={status} onChange={(e) => { setStatus(e.target.value); setPage(1); }}>
        <option value="pending">{t("Waiting for review")}</option>
        <option value="verified">{t("Verified")}</option>
        <option value="rejected">{t("Not accepted")}</option>
      </select>
      <Table
        q={q}
        page={page}
        setPage={setPage}
        cols={[
          [N_("Professional"), (r) => (
            <span>
              <Link to={`/profile/${r.userId}`} className="text-fs-brand hover:underline"><bdi>{userName(r.user)}</bdi></Link>
              <span className="block text-xs text-gray-500">{r.user.email} · {r.user.state || "—"} {r.user.isIdVerified ? `· ${t("ID verified")}` : ""}</span>
            </span>
          )],
          [N_("Credential"), (r) => (
            <span>
              <b>{r.credential.title}</b> <span className="text-xs text-gray-500">({codeLabel(r.credential.kind)})</span>
              <span className="block text-xs">{r.credential.issuer}{r.credential.year ? ` · ${r.credential.year}` : ""}{r.credential.number ? ` · ${t("No.")} ${r.credential.number}` : ""}</span>
              {r.credential.documentUrl && <a href={r.credential.documentUrl} target="_blank" rel="noreferrer" className="text-xs text-fs-brand underline">{t("Open document")}</a>}
            </span>
          )],
          [N_("Trades"), (r) => (
            <span className="text-xs">
              {(r.credential.trades || []).map((x) => t(x)).join(", ") || "—"}
              {r.credential.supervision && <span className="block font-medium text-fs-brand">{t("Supervisor qualification")}</span>}
              {r.credential.validUntil && <span className="block text-gray-500">{t("valid until")} {formatDate(r.credential.validUntil)}</span>}
            </span>
          )],
          [N_("Sent"), (r) => <span className="text-xs">{formatDateTime(r.credential.createdAt)}{r.credential.note ? <span className="block text-gray-500">{r.credential.note}</span> : null}</span>],
          ["", (r) =>
            r.credential.status === "pending" ? (
              <span className="flex flex-col gap-1 whitespace-nowrap text-sm">
                <button className="text-start text-green-700 hover:underline" data-testid="verify-credential" onClick={() => review(r, "verified")}>{t("Verify")}</button>
                <button className="text-start text-red-600 hover:underline" onClick={() => review(r, "rejected")}>{t("Reject")}</button>
              </span>
            ) : null],
        ]}
      />
    </>
  );
};

const AuditLog = () => {
  const [page, setPage] = useState(1);
  const [action, setAction] = useState("");
  const q = useAdminList("audit", "/admin/audit", { page, action });
  return (
    <>
      <p className="text-sm text-gray-600 mb-3">{t("Every change made by an administrator, including refused attempts. Entries can't be edited or deleted.")}</p>
      <input className="form-input !w-72 mb-4" aria-label={t("Filter by action (e.g. withdrawals)")} placeholder={t("Filter by action (e.g. withdrawals)")} value={action} onChange={(e) => { setAction(e.target.value); setPage(1); }} />
      <Table
        q={q}
        page={page}
        setPage={setPage}
        cols={[
          [N_("When"), (e) => <span className="text-xs whitespace-nowrap">{formatDateTime(e.createdAt)}</span>],
          [N_("Admin"), (e) => <span className="text-xs">{e.actor?.email || e.actorId}{e.mfa ? t(" · 2FA") : ""}</span>],
          [N_("Action"), (e) => <code className="text-xs">{e.action}</code>],
          [N_("Target"), (e) => <span className="text-xs">{codeLabel(e.targetType)} {e.targetId}</span>],
          [N_("Result"), (e) => <span className={`text-xs ${e.status >= 400 ? "text-red-600" : "text-green-700"}`}>{String(e.status)}</span>],
          [N_("Details"), (e) => <code className="text-xs block max-w-sm whitespace-pre-wrap break-all">{JSON.stringify(e.body)}</code>],
        ]}
      />
    </>
  );
};

/** Pages that crashed for a visitor and requests the server failed (api/services/problems.js). */
const Problems = () => {
  const qc = useQueryClient();
  const [page, setPage] = useState(1);
  const [status, setStatus] = useState("open");
  const q = useAdminList("errors", "/admin/errors", { page, status });
  return (
    <>
      <p className="text-sm text-gray-600 mb-3 max-w-prose">{t("Pages that crashed for a visitor and requests the server couldn't answer. We keep the error and the type of browser, never who met it. An error marked as fixed comes back by itself if it happens again.")}</p>
      <select className="form-input !w-auto mb-4" aria-label={t("Status")} value={status} onChange={(e) => { setStatus(e.target.value); setPage(1); }}>
        <option value="open">{t("To fix")}</option>
        <option value="fixed">{t("Fixed")}</option>
      </select>
      <Table
        q={q}
        page={page}
        setPage={setPage}
        cols={[
          [N_("Last time"), (e) => <span className="text-xs whitespace-nowrap">{formatDateTime(e.lastAt)}</span>],
          [N_("Error"), (e) => (
            <span className="block max-w-md">
              <span className="block text-xs text-gray-500">{e.kind === "page" ? t("Page crash") : t("Server error")} · <bdi dir="ltr" className="break-all">{e.place}</bdi></span>
              <code dir="ltr" className="block text-xs break-words my-1">{e.message}</code>
              {e.stack && <details className="text-xs"><summary className="cursor-pointer">{t("Technical details")}</summary><pre dir="ltr" className="mt-1 max-h-60 overflow-auto whitespace-pre-wrap break-all">{e.stack}</pre></details>}
            </span>
          )],
          [N_("Times"), (e) => e.count],
          [N_("Browser"), (e) => <span className="text-xs"><bdi>{e.browser || "—"}</bdi></span>],
          ["", (e) => !e.fixedAt && (
            <button className="text-green-700 hover:underline text-sm whitespace-nowrap" data-testid="fix-error" onClick={() => run(() => newRequest.put(`/admin/errors/${e._id}`), N_("Marked as fixed"), qc)}>{t("Mark as fixed")}</button>
          )],
        ]}
      />
    </>
  );
};

const Quarantine = () => {
  const qc = useQueryClient();
  const [page, setPage] = useState(1);
  const q = useAdminList("quarantine", "/admin/quarantine", { page });
  const erase = async (f) =>
    (await askConfirm(t("Erase this file for good? It can't be recovered."), { danger: true, confirmLabel: t("Erase") })) &&
    run(() => newRequest.delete(`/admin/quarantine/${f._id}`), N_("File erased"), qc);
  return (
    <>
      <p className="text-sm text-gray-600 mb-3">
        {t("Uploads the virus scanner flagged. They were refused, are never served and can't be downloaded from here. Check the owner, then erase them.")}
      </p>
      <Table
        q={q}
        page={page}
        setPage={setPage}
        cols={[
          [N_("When"), (f) => <span className="text-xs whitespace-nowrap">{formatDateTime(f.createdAt)}</span>],
          [N_("File"), (f) => <span className="text-xs">{f.fileName}<span className="block text-gray-500">{f.folder} · {Math.ceil(f.size / 1024)} KB</span></span>],
          [N_("Found"), (f) => <code className="text-xs text-red-600">{f.signature}</code>],
          [N_("Owner"), (f) => (f.owner ? <Link to={`/profile/${f.ownerId}`} className="text-xs hover:text-fs-brand">{f.owner.email}</Link> : <span className="text-xs text-gray-500">{f.publicPath || "—"}</span>)],
          [N_("Source"), (f) => <span className="text-xs">{f.source === "rescan" ? t("Found by a rescan") : t("Refused at upload")}</span>],
          ["", (f) => (
            <button className="text-red-600 hover:underline text-sm" data-testid="erase-quarantined" onClick={() => erase(f)}>
              {t("Erase")}
            </button>
          )],
        ]}
      />
    </>
  );
};

const Listings = ({ kind }) => {
  const qc = useQueryClient();
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState("");
  const q = useAdminList(kind, `/admin/${kind}`, { page, search });
  const link = { gigs: "/service/", products: "/product/", projects: "/project/" }[kind];
  return (
    <>
      <input className="form-input max-w-xs mb-4" aria-label={t("Search by title")} placeholder={t("Search by title")} value={search} onChange={(e) => { setSearch(e.target.value); setPage(1); }} />
      <Table
        q={q}
        page={page}
        setPage={setPage}
        cols={[
          [N_("Title"), (x) => <Link to={`${link}${x._id}`} className="font-medium hover:text-fs-brand line-clamp-2">{x.title}</Link>],
          [N_("Category"), (x) => x.category],
          [N_("Price"), (x) => formatDZD(x.startingPrice ?? x.price ?? x.fixedPrice ?? x.hourlyRateFrom)],
          [N_("Created"), (x) => formatDate(x.createdAt)],
          [N_("Status"), (x) => (kind === "projects" ? t(PROJECT_STATUS[x.status] || x.status) : x.isActive ? t("Live") : t("Hidden"))],
          ["", (x) =>
            kind === "projects" ? (
              ["open", "closed"].includes(x.status) && (
                <button className="hover:underline" onClick={() => run(() => newRequest.put(`/admin/projects/${x._id}`, { status: x.status === "open" ? "closed" : "open" }), N_("Project updated"), qc)}>
                  {x.status === "open" ? t("Close") : t("Reopen")}
                </button>
              )
            ) : (
              <button className="hover:underline" onClick={() => run(() => newRequest.put(`/admin/${kind}/${x._id}`, { isActive: !x.isActive }), N_("Listing updated"), qc)}>
                {x.isActive ? t("Hide") : t("Publish")}
              </button>
            )],
        ]}
      />
    </>
  );
};
Listings.propTypes = {};

const NewsAdmin = () => {
  const qc = useQueryClient();
  const [page, setPage] = useState(1);
  const [editing, setEditing] = useState(null);
  const q = useAdminList("news", "/news", { page, all: true });
  const save = async (e) => {
    e.preventDefault();
    const body = { title: editing.title, content: editing.content, image: editing.image || "", isPublished: editing.isPublished, notifyUsers: !!editing.notifyUsers };
    const done = await run(() => (editing._id ? newRequest.put(`/news/${editing._id}`, body) : newRequest.post("/news", body)), N_("News saved"), qc);
    if (!done) return; // what was written stays in the form
    qc.invalidateQueries({ queryKey: ["news"] });
    setEditing(null);
  };
  return (
    <>
      <button className="btn-primary mb-4" onClick={() => setEditing({ title: "", content: "", image: "", isPublished: true, notifyUsers: false })}>
        {t("+ New announcement")}
      </button>
      <Table
        q={q}
        page={page}
        setPage={setPage}
        cols={[
          [N_("Title"), (n) => <Link to={`/news/${n._id}`} className="font-medium hover:text-fs-brand">{n.title}</Link>],
          [N_("Date"), (n) => formatDate(n.createdAt)],
          [N_("Published"), (n) => (n.isPublished ? t("Yes") : t("Draft"))],
          ["", (n) => (
            <span className="flex gap-3">
              <button className="hover:underline" onClick={() => setEditing(n)}>{t("Edit")}</button>
              <button className="text-red-600 hover:underline" onClick={async () => (await askConfirm(t("Delete this post?"), { danger: true, confirmLabel: t("Delete") })) && run(() => newRequest.delete(`/news/${n._id}`), N_("Deleted"), qc)}>
                {t("Delete")}
              </button>
            </span>
          )],
        ]}
      />
      <Modal open={!!editing} onClose={() => setEditing(null)} title={editing?._id ? t("Edit announcement") : t("New announcement")} width="max-w-2xl">
        {editing && (
          <form onSubmit={save} className="space-y-3">
            <input className="form-input" required minLength={3} aria-label={t("Title")} placeholder={t("Title")} value={editing.title} onChange={(e) => setEditing({ ...editing, title: e.target.value })} />
            <input className="form-input" aria-label={t("Image URL (optional)")} placeholder={t("Image URL (optional)")} value={editing.image} onChange={(e) => setEditing({ ...editing, image: e.target.value })} />
            <textarea className="form-input min-h-[200px]" required minLength={10} aria-label={t("Content")} placeholder={t("Content")} value={editing.content} onChange={(e) => setEditing({ ...editing, content: e.target.value })} />
            <label className="flex items-center gap-2 text-sm">
              <input type="checkbox" checked={editing.isPublished} onChange={(e) => setEditing({ ...editing, isPublished: e.target.checked })} /> {t("Published")}
            </label>
            {!editing._id && (
              <label className="flex items-center gap-2 text-sm">
                <input type="checkbox" checked={editing.notifyUsers} onChange={(e) => setEditing({ ...editing, notifyUsers: e.target.checked })} /> {t("Notify all users")}
              </label>
            )}
            <button className="btn-primary w-full">{t("Save")}</button>
          </form>
        )}
      </Modal>
    </>
  );
};

const Contacts = () => {
  const qc = useQueryClient();
  const [page, setPage] = useState(1);
  const [status, setStatus] = useState("new");
  const q = useAdminList("contacts", "/contact", { page, status });
  return (
    <>
      <select aria-label={t("Status")} className="form-input !w-auto mb-4" value={status} onChange={(e) => { setStatus(e.target.value); setPage(1); }}>
        <option value="new">{t("New")}</option>
        <option value="read">{t("Read")}</option>
        <option value="resolved">{t("Resolved")}</option>
        <option value="">{t("All")}</option>
      </select>
      <Table
        q={q}
        page={page}
        setPage={setPage}
        cols={[
          [N_("From"), (c) => (
            <span>
              {c.name}
              <a href={`mailto:${c.email}`} className="block text-xs text-fs-brand">{c.email}</a>
            </span>
          )],
          [N_("Message"), (c) => (
            <span className="block max-w-md">
              {c.subject && <b className="block">{c.subject}</b>}
              <span className="whitespace-pre-line text-gray-600">{c.message}</span>
            </span>
          )],
          [N_("Date"), (c) => formatDateTime(c.createdAt)],
          ["", (c) => (
            <select aria-label={t("Status") + " · " + c.name} className="form-input !w-auto !py-1" value={c.status} onChange={(e) => run(() => newRequest.put(`/contact/${c._id}`, { status: e.target.value }), N_("Updated"), qc)}>
              <option value="new">{t("New")}</option>
              <option value="read">{t("Read")}</option>
              <option value="resolved">{t("Resolved")}</option>
            </select>
          )],
        ]}
      />
    </>
  );
};

const SECTIONS = [
  { value: "overview", label: N_("Overview"), el: <Overview /> },
  { value: "users", label: N_("Users"), el: <Users /> },
  { value: "orders", label: N_("Orders & disputes"), el: <Orders /> },
  { value: "withdrawals", label: N_("Withdrawals"), el: <Withdrawals /> },
  { value: "reconciliation", label: N_("Reconciliation"), el: <Reconciliation /> },
  { value: "reports", label: N_("Reports"), el: <Reports /> },
  { value: "credentials", label: N_("Credentials"), el: <Credentials /> },
  { value: "audit", label: N_("Audit log"), el: <AuditLog /> },
  { value: "quarantine", label: N_("Quarantine"), el: <Quarantine /> },
  { value: "errors", label: N_("Errors"), el: <Problems /> },
  { value: "gigs", label: N_("Services"), el: <Listings kind="gigs" /> },
  { value: "products", label: N_("Products"), el: <Listings kind="products" /> },
  { value: "projects", label: N_("Projects"), el: <Listings kind="projects" /> },
  { value: "news", label: N_("News"), el: <NewsAdmin /> },
  { value: "contacts", label: N_("Contact"), el: <Contacts /> },
];

const Admin = () => {
  const [q, setQ] = useQueryParams({ tab: "overview" });
  const section = SECTIONS.find((s) => s.value === q.tab) || SECTIONS[0];
  return (
    <Container className="role-desk">
      <DeskHeader label={t("Operations")} title={t("Admin panel")}>
        <Link className="btn-outline" to="/admin?tab=audit">{t("Audit log")}</Link>
      </DeskHeader>
      <div className="desk-rail">
        <nav aria-label={t("Admin panel")}>
          {SECTIONS.map(item => (
            <Link key={item.value} aria-current={section.value === item.value ? "page" : undefined} to={`/admin?tab=${item.value}`}>{t(item.label)}</Link>
          ))}
        </nav>
        <select className="form-input" aria-label={t("Admin panel")} value={section.value} onChange={event => setQ({ tab: event.target.value, status: "" })}>
          {SECTIONS.map(item => <option key={item.value} value={item.value}>{t(item.label)}</option>)}
        </select>
        <div key={section.value + (q.status || "")}>
          {section.value !== "overview" && <h2 className="desk-title mb-5">{t(section.label)}</h2>}
          {section.el}
        </div>
      </div>
    </Container>
  );
};

export default Admin;
