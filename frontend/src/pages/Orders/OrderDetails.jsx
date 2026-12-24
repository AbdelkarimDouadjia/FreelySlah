import { FiPaperclip } from "react-icons/fi";
import { useContext, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "react-toastify";
import { AuthContext } from "../../context/AuthContext.jsx";
import { BackLink, Card, Container, Modal, Spinner, StatusBadge } from "../../components/ui";
import ReviewForm from "../../components/ReviewForm.jsx";
import ShipmentPanel from "../../components/ShipmentPanel.jsx";
import ReturnPanel, { OPEN_RETURN } from "../../components/ReturnPanel.jsx";
import newRequest, { getErrorMessage } from "../../utils/newRequest";
import { uploadMany } from "../../utils/upload";
import { PAYMENT_LABELS, avatar, formatDZD, formatDate, formatDateTime, userName } from "../../utils/format";
import useDraft from "../../hooks/useDraft";
import { t, N_ } from "../../i18n";
import { askConfirm } from "../../components/Dialogs/dialogs";
import { ORDER_TYPES } from "../../components/OrderRow.jsx";
import PageError from "../../components/PageError.jsx";
import "./orders.css";

const PAYMENT_STATUS = {
  unpaid: N_("Not paid"),
  held: N_("Paid – held in escrow"),
  released: N_("Released to the seller"),
  refund_pending: N_("Refund in progress"),
  refunded: N_("Refunded to the buyer"),
  cod_pending: N_("Cash on delivery – to collect"),
  cod_collected: N_("Cash collected"),
};

const ADVICE_LABELS = {
  accept: N_("Advise accepting the delivery"),
  changes: N_("Advise asking for changes"),
  release: N_("Advise releasing the payment"),
  refund: N_("Advise a refund"),
};

const STEPS = [N_("Paid"), N_("In progress"), N_("Delivered"), N_("Completed")];
const stepIndex = (s) => ({ pending_payment: -1, active: 1, delivered: 2, completed: 3 })[s] ?? 1;

const FileList = ({ files }) =>
  files?.length ? (
    <ul className="mt-2 space-y-1">
      {files.map((f) => (
        <li key={f.url}>
          <a href={f.url} target="_blank" rel="noreferrer" className="text-sm text-fs-brand underline break-all">
            <FiPaperclip aria-hidden="true" className="inline me-1" />{f.fileName || f.url.split("/").pop()}
          </a>
        </li>
      ))}
    </ul>
  ) : null;
FileList.propTypes = {};

const OrderDetails = () => {
  const { id } = useParams();
  const { currentUser } = useContext(AuthContext);
  const qc = useQueryClient();
  const [modal, setModal] = useState(null); // deliver | revision | dispute | cancel
  // One text for each dialog: what is written to the other person must not turn up in another one
  const [texts, setTexts] = useDraft(`order:${id}`, {});
  const box = modal || "advice";
  const text = texts[box] || "";
  const setText = (v, of = box) => setTexts((all) => ({ ...all, [of]: v || undefined })); // undefined: not kept
  const [files, setFiles] = useState([]);
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState(null);

  const { data: order, isLoading, error, refetch } = useQuery({
    queryKey: ["order", id],
    queryFn: async () => (await newRequest.get(`/orders/${id}`)).data,
  });

  if (isLoading) return <Spinner full />;
  if (error) return <PageError error={error} onRetry={refetch} />;

  const role =
    order.myRole ||
    (order.sellerId === currentUser._id ? "seller" : order.buyerId === currentUser._id ? "buyer" : "admin");
  const other = role === "seller" ? order.buyer : order.seller;
  const step = stepIndex(order.status);

  const refresh = () => {
    qc.invalidateQueries({ queryKey: ["order", id] });
    qc.invalidateQueries({ queryKey: ["orders"] });
    qc.invalidateQueries({ queryKey: ["order-stats"] });
  };

  const act = async (fn, success, sent = modal) => {
    setBusy(true);
    try {
      await fn();
      toast.success(t(success));
      setModal(null);
      if (sent) setText("", sent);
      setFiles([]);
      refresh();
    } catch (err) {
      toast.error(getErrorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  const deliver = () =>
    act(async () => {
      const uploaded = await uploadMany(files, "deliveries");
      await newRequest.post(`/orders/${id}/deliver`, { message: text, files: uploaded });
    }, order.type === "product" ? N_("Marked as shipped") : N_("Delivery sent"));

  const saveProgress = () =>
    act(() => newRequest.put(`/orders/${id}/progress`, { progress: progress ?? order.progress }), N_("Progress updated"));

  const complete = async () => {
    const msg =
      order.paymentStatus === "cod_pending"
        ? N_("Confirm you received the order and paid the seller?")
        : N_("Confirm the delivery? The payment will be released to the seller.");
    if (await askConfirm(t(msg), { title: t("Complete the order"), confirmLabel: t("Yes, complete it") })) act(() => newRequest.post(`/orders/${id}/complete`), N_("Order completed. Thank you!"));
  };

  const reviewItem =
    order.type === "gig"
      ? { id: order.gigId, type: "gig" }
      : order.type === "product"
        ? { id: order.items?.[0]?.productId, type: "product" }
        : { id: order._id, type: "hire" };

  const advise = (recommendation) =>
    act(() => newRequest.post(`/orders/${id}/advice`, { recommendation, note: text }), N_("Advice sent to the client"), "advice");
  const adviceOptions = { delivered: ["accept", "changes"], disputed: ["release", "refund"] }[order.status] || [];

  const canCancel =
    order.status === "pending_payment" ||
    (order.status === "active" && (role === "seller" || (role === "buyer" && order.paymentStatus === "cod_pending")));

  const tracked = !["cancelled", "refund_pending", "refunded", "disputed", "pending_payment"].includes(order.status);
  return (
    <Container className="py-10 odd">
      <BackLink to="/orders">{t("All orders")}</BackLink>
      <header className="odd-hero">
        <img className="odd-img" src={order.img || "/scenes/deal.webp"} alt="" />
        <div className="odd-head">
          <p className="odd-meta">
            <span className="or-type">{t(ORDER_TYPES[order.type] || order.type)}</span>
            <span>{t("Order #")}{order.invoiceNumber || order._id.slice(-8)}</span>
            <span>{formatDate(order.createdAt)}</span>
          </p>
          <h1 dir="auto">{order.title}</h1>
          <div className="odd-tags">
            <StatusBadge status={order.status} />
            <span className="odd-amount">{formatDZD(role === "seller" ? order.sellerEarning : order.price)}</span>
          </div>
        </div>
      </header>

      {tracked && (
        <ol className="odd-steps" style={{ "--fill": Math.max(step, 0) / (STEPS.length - 1) }}>
          {STEPS.map((s, i) => (
            <li key={s} className={i < step || step === STEPS.length - 1 ? "done" : i === step ? "now" : ""}>
              <span className="odd-dot" aria-hidden="true">{i < step || step === STEPS.length - 1 ? "✓" : i + 1}</span>
              <span className="odd-label">{t(s)}</span>
            </li>
          ))}
        </ol>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2 space-y-6">
          {order.status === "pending_payment" && role === "buyer" && (
            <Card className="!bg-yellow-50 !border-yellow-200">
              <p className="font-medium">{t("This order is waiting for payment.")}</p>
              <p className="text-sm text-gray-600 mt-1">{t("Complete the payment to start the order, or cancel it.")}</p>
              {order.paymentId && (
                <Link to={`/payment/result?paymentId=${order.paymentId}`} className="btn-primary mt-3">
                  {t("Check payment status")}
                </Link>
              )}
            </Card>
          )}

          {order.status === "disputed" && (
            <Card className="!bg-red-50 !border-red-200">
              <p className="font-medium text-red-800">{t("Dispute opened by the {{who}}", { who: t(order.dispute?.openedBy || "") })}</p>
              <p dir="auto" className="text-sm text-red-700 mt-1 whitespace-pre-line">{order.dispute?.reason}</p>
              <p className="text-xs text-red-600 mt-2">
                {t("The payment is frozen. Our team will review the case and release or refund it.")}
              </p>
            </Card>
          )}
          {order.dispute?.resolution && order.status !== "disputed" && (
            <Card>
              <p className="font-medium">{t("Dispute resolution")}</p>
              <p className="text-sm text-gray-600 mt-1">{order.dispute.resolution}</p>
            </Card>
          )}

          {order.type !== "product" && ["active", "delivered"].includes(order.status) && (
            <Card>
              <div className="flex items-center justify-between mb-2">
                <h2 className="font-semibold">{t("Progress")}</h2>
                <span className="text-sm text-gray-500">{progress ?? order.progress}%</span>
              </div>
              <div className="w-full bg-gray-200 rounded-full h-3">
                <div className="bg-fs-brand h-3 rounded-full transition-all" style={{ width: `${progress ?? order.progress}%` }} />
              </div>
              {order.progressNote && <p dir="auto" className="text-sm text-gray-600 mt-3">{order.progressNote}</p>}
              {role === "seller" && order.status === "active" && (
                <div className="flex items-center gap-3 mt-4">
                  <input
                    type="range"
                    aria-label={t("Progress")}
                    min="0"
                    max="100"
                    step="5"
                    value={progress ?? order.progress}
                    onChange={(e) => setProgress(Number(e.target.value))}
                    className="flex-1 accent-fs-brand"
                  />
                  <button className="btn-outline !py-1.5" disabled={busy || progress === null} onClick={saveProgress}>
                    {t("Save")}
                  </button>
                </div>
              )}
              {order.dueDate && <p className="text-xs text-gray-500 mt-3">{t("Expected delivery: {{date}}", { date: formatDate(order.dueDate) })}</p>}
            </Card>
          )}

          <Card>
            <h2 className="font-semibold mb-4">{t("Details")}</h2>
            {order.type === "gig" && order.tier && (
              <dl className="grid grid-cols-2 gap-3 text-sm">
                <dt className="text-gray-500">{t("Package")}</dt>
                <dd dir="auto">{order.tier.title}</dd>
                <dt className="text-gray-500">{t("Delivery time")}</dt>
                <dd>{t("{{count}} day", { count: order.tier.deliveryDays })}</dd>
                <dt className="text-gray-500">{t("Revisions")}</dt>
                <dd>{order.tier.revisions ?? "—"}</dd>
              </dl>
            )}
            {order.type === "project" && (
              <p className="text-sm">
                {order.contractId ? t("One milestone of a contract. ") : t("Contract for project ")}
                <Link className="text-fs-brand underline" to={order.contractId ? `/project/${order.projectId}#contracts` : `/project/${order.projectId}`}>
                  {order.contractId ? t("See all milestones") : t("view project")}
                </Link>
              </p>
            )}
            {order.type === "product" && (
              <>
                <ul className="divide-y">
                  {order.items.map((it) => (
                    <li key={`${it.productId}:${it.variantId || ""}`} className="flex items-center gap-3 py-3">
                      <img src={it.image || "/scenes/parcel.webp"} alt="" className="w-12 h-12 rounded object-cover" />
                      <Link to={`/product/${it.productId}`} className="flex-1 text-sm hover:text-fs-brand">
                        {it.title}
                        {it.variantLabel && <span className="block text-xs text-gray-500">{it.variantLabel}</span>}
                      </Link>
                      <span className="text-sm text-gray-500">× {it.qty}</span>
                      <span className="text-sm font-medium">{formatDZD(it.price * it.qty)}</span>
                    </li>
                  ))}
                </ul>
                {order.shippingAddress?.fullName && (
                  <div className="mt-4 text-sm bg-gray-50 rounded-lg p-4">
                    <p className="font-medium mb-1">{t("Shipping to")}</p>
                    <p>{order.shippingAddress.fullName} · {order.shippingAddress.phone}</p>
                    <p>{order.shippingAddress.address}</p>
                    <p>{[order.shippingAddress.city, order.shippingAddress.state].filter(Boolean).join(", ")}</p>
                    {order.shippingAddress.notes && <p className="text-gray-500 mt-1">{order.shippingAddress.notes}</p>}
                  </div>
                )}
              </>
            )}
            {order.requirementsAnswers?.length > 0 && (
              <div className="mt-5">
                <p className="font-medium text-sm mb-2">{t("Buyer requirements")}</p>
                {order.requirementsAnswers.map((r, i) => (
                  <div key={i} className="text-sm mb-2">
                    <p className="text-gray-500">{r.question}</p>
                    <p className="whitespace-pre-line">{r.answer || "—"}</p>
                  </div>
                ))}
              </div>
            )}
          </Card>

          <Card>
            <h2 className="font-semibold text-lg mb-4">{order.type === "product" ? t("Shipping updates") : t("Deliveries")}</h2>
            {order.type === "product" ? (
              <>
                <ShipmentPanel order={order} role={role} onChange={refresh} />
                <div className="mt-5 empty:hidden">
                  <ReturnPanel order={order} role={role} onChange={refresh} />
                </div>
              </>
            ) : order.deliveries?.length ? (
              <ol className="space-y-4">
                {order.deliveries.map((d, i) => (
                  <li key={i} className="border-s-2 border-fs-brand ps-4">
                    <p className="text-xs text-gray-500">{formatDateTime(d.createdAt)}</p>
                    <p dir="auto" className="text-sm whitespace-pre-line mt-1">{d.message}</p>
                    <FileList files={d.files} />
                  </li>
                ))}
              </ol>
            ) : (
              <p className="text-sm text-gray-500">{t("Nothing delivered yet.")}</p>
            )}
          </Card>

          {(order.supervisorAdvice?.length > 0 || (role === "supervisor" && adviceOptions.length > 0)) && (
            <Card data-testid="supervisor-advice">
              <h2 className="font-semibold mb-1">{t("Supervisor advice")}</h2>
              <p className="text-xs text-gray-500 mb-4">
                {t("The supervisor advises only. The client decides; in a dispute, FreelySlah staff decide. No money moves on advice.")}
              </p>
              {order.supervisorAdvice?.length > 0 && (
                <ol className="space-y-3 mb-4">
                  {order.supervisorAdvice.map((a, i) => (
                    <li key={i} className="border-s-2 border-indigo-400 ps-4 text-sm">
                      <p className="text-xs text-gray-500">{formatDateTime(a.at)}</p>
                      <p className="font-medium">{t(ADVICE_LABELS[a.recommendation])}</p>
                      <p dir="auto" className="whitespace-pre-line">{a.note}</p>
                    </li>
                  ))}
                </ol>
              )}
              {role === "supervisor" && adviceOptions.length > 0 && (
                <div>
                  <textarea
                    className="form-input"
                    rows={3}
                    name="advice"
                    placeholder={t("What did you check, and why do you advise this?")}
                    value={text}
                    onChange={(e) => setText(e.target.value)}
                  />
                  <div className="flex gap-2 mt-2">
                    {adviceOptions.map((r) => (
                      <button key={r} className="btn-outline !py-1.5" disabled={busy || text.trim().length < 3} onClick={() => advise(r)}>
                        {t(ADVICE_LABELS[r])}
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </Card>
          )}

          {role === "buyer" && order.status === "completed" && !order.reviewed && reviewItem?.id && (
            <Card>
              <h2 className="font-semibold mb-3">{t("Rate your experience")}</h2>
              <ReviewForm itemId={reviewItem.id} itemType={reviewItem.type} onDone={refresh} />
            </Card>
          )}
        </div>

        <aside className="space-y-6">
          {other && (
            <Card>
              <p className="text-sm text-gray-500 mb-3">{role === "seller" ? t("Buyer") : t("Seller")}</p>
              <Link to={`/profile/${other._id}`} className="flex items-center gap-3">
                <img src={avatar(other)} alt="" className="w-12 h-12 rounded-full object-cover" />
                <span className="font-medium"><bdi>{userName(other)}</bdi></span>
              </Link>
              <Link to={`/message?to=${other._id}`} className="btn-outline w-full mt-4">
                {t("Send a message")}
              </Link>
            </Card>
          )}

          <Card>
            <h2 className="font-semibold mb-3">{t("Payment")}</h2>
            <dl className="text-sm space-y-2">
              {order.type === "product" && order.shippingFee > 0 && (
                <div className="flex justify-between">
                  <dt className="text-gray-500">{t("Shipping")}</dt>
                  <dd>{formatDZD(order.shippingFee)}</dd>
                </div>
              )}
              <div className="flex justify-between">
                <dt className="text-gray-500">{t("Total")}</dt>
                <dd className="font-semibold">{formatDZD(order.price)}</dd>
              </div>
              {order.refundedAmount > 0 && (
                <div className="flex justify-between">
                  <dt className="text-gray-500">{t("Refunded for returned items")}</dt>
                  <dd>− {formatDZD(order.refundedAmount)}</dd>
                </div>
              )}
              {(role === "seller" || role === "admin") && (
                <>
                  <div className="flex justify-between">
                    <dt className="text-gray-500">{t("Platform fee")}</dt>
                    <dd>− {formatDZD(order.platformFee)}</dd>
                  </div>
                  <div className="flex justify-between">
                    <dt className="text-gray-500">{t("Seller earning")}</dt>
                    <dd className="font-semibold text-fs-brand">{formatDZD(order.sellerEarning)}</dd>
                  </div>
                </>
              )}
              <div className="flex justify-between">
                <dt className="text-gray-500">{t("Method")}</dt>
                <dd className="text-end">{t(PAYMENT_LABELS[order.paymentMethod] || order.paymentMethod)}</dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-gray-500">{t("Status")}</dt>
                <dd className="text-end">{t(PAYMENT_STATUS[order.paymentStatus] || order.paymentStatus)}</dd>
              </div>
            </dl>
            {order.status !== "pending_payment" && (
              <Link to={`/invoice/${order._id}`} target="_blank" className="text-sm text-fs-brand underline mt-4 inline-block">
                {t("View invoice")}
              </Link>
            )}
          </Card>

          <Card>
            <h2 className="font-semibold mb-3">{t("Actions")}</h2>
            <div className="flex flex-col gap-2">
              {role === "seller" && order.status === "active" && order.type !== "product" && (
                <button className="btn-primary" onClick={() => setModal("deliver")}>
                  {order.type === "product" ? t("Mark as shipped") : t("Deliver work")}
                </button>
              )}
              {role === "buyer" && order.status === "delivered" && !OPEN_RETURN.includes(order.returnRequest?.status) && (
                <>
                  <button className="btn-primary" onClick={complete} disabled={busy}>
                    {order.type === "product" ? t("I received my order") : t("Accept delivery")}
                  </button>
                  {order.type !== "product" && (
                    <button className="btn-outline" onClick={() => setModal("revision")}>
                      {t("Request changes")}
                    </button>
                  )}
                </>
              )}
              {["active", "delivered"].includes(order.status) && role !== "admin" && (
                <button className="text-sm text-red-600 hover:underline mt-1" onClick={() => setModal("dispute")}>
                  {t("Report a problem (open a dispute)")}
                </button>
              )}
              {canCancel && role !== "admin" && (
                <button className="text-sm text-gray-500 hover:underline" onClick={() => setModal("cancel")}>
                  {t("Cancel order")}
                </button>
              )}
              {["completed", "cancelled", "refund_pending", "refunded"].includes(order.status) && (
                <p className="text-sm text-gray-500">{t("This order is closed.")}</p>
              )}
            </div>
          </Card>
        </aside>
      </div>

      <Modal open={modal === "deliver"} onClose={() => setModal(null)} title={order.type === "product" ? t("Mark as shipped") : t("Deliver your work")}>
        <textarea
          className="form-input min-h-[120px]"
          placeholder={order.type === "product" ? t("Tracking number, carrier, expected date… (optional)") : t("Describe what you are delivering")}
          value={text}
          onChange={(e) => setText(e.target.value)}
        />
        {order.type !== "product" && (
          <input type="file" multiple className="mt-3 text-sm" onChange={(e) => setFiles(Array.from(e.target.files))} />
        )}
        <button className="btn-primary w-full mt-4" disabled={busy} onClick={deliver}>
          {busy ? t("Sending…") : t("Send")}
        </button>
      </Modal>

      <Modal open={modal === "revision"} onClose={() => setModal(null)} title={t("Request changes")}>
        <textarea
          className="form-input min-h-[120px]"
          placeholder={t("Explain what should be changed")}
          value={text}
          onChange={(e) => setText(e.target.value)}
        />
        <button
          className="btn-primary w-full mt-4"
          disabled={busy || text.trim().length < 3}
          onClick={() => act(() => newRequest.post(`/orders/${id}/revision`, { message: text }), N_("Revision requested"))}
        >
          {t("Send request")}
        </button>
      </Modal>

      <Modal open={modal === "dispute"} onClose={() => setModal(null)} title={t("Open a dispute")}>
        <p className="text-sm text-gray-600 mb-3">
          {t("The payment will be frozen and our team will contact both parties. Try messaging the other party first.")}
        </p>
        <textarea
          className="form-input min-h-[120px]"
          placeholder={t("Describe the problem (at least 10 characters)")}
          value={text}
          onChange={(e) => setText(e.target.value)}
        />
        <button
          className="btn-danger w-full mt-4"
          disabled={busy || text.trim().length < 10}
          onClick={() => act(() => newRequest.post(`/orders/${id}/dispute`, { reason: text }), N_("Dispute opened"))}
        >
          {t("Open dispute")}
        </button>
      </Modal>

      <Modal open={modal === "cancel"} onClose={() => setModal(null)} title={t("Cancel this order?")}>
        <p className="text-sm text-gray-600 mb-3">
          {order.paymentStatus === "held" ? t("The buyer will be refunded.") : t("The order will be cancelled.")}
        </p>
        <textarea className="form-input" placeholder={t("Reason (optional)")} value={text} onChange={(e) => setText(e.target.value)} />
        <button
          className="btn-danger w-full mt-4"
          disabled={busy}
          onClick={() => act(() => newRequest.post(`/orders/${id}/cancel`, { reason: text }), N_("Order cancelled"))}
        >
          {t("Cancel order")}
        </button>
      </Modal>
    </Container>
  );
};

export default OrderDetails;
