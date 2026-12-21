import { useState } from "react";
import PropTypes from "prop-types";
import { toast } from "react-toastify";
import newRequest, { getErrorMessage } from "../utils/newRequest";
import { formatDZD, formatDateTime } from "../utils/format";
import { t, N_ } from "../i18n";
import { askConfirm } from "./Dialogs/dialogs";

export const OPEN_RETURN = ["requested", "approved", "shipped_back"];

const RETURN_LABEL = {
  requested: N_("Return requested"),
  approved: N_("Return accepted – waiting for the items"),
  refused: N_("Return refused"),
  shipped_back: N_("Items sent back"),
  received: N_("Items received – refunded"),
  cancelled: N_("Return cancelled"),
};

const REFUND_LABEL = {
  requested: N_("Refund requested"),
  pending: N_("Refund in progress"),
  succeeded: N_("Refunded"),
  failed: N_("Refund failed – our team is on it"),
  manual_required: N_("Refund being sent by our team"),
};

/**
 * Returns of a prepaid product order before it is confirmed: the buyer chooses items, the seller
 * accepts or refuses, the buyer sends them back, the seller receives them and the buyer is
 * refunded their price (the API checks every step: api/services/returns.js).
 */
const ReturnPanel = ({ order, role, onChange }) => {
  const ret = order.returnRequest || {};
  const status = ret.status || "";
  const [open, setOpen] = useState(false);
  const [qty, setQty] = useState({});
  const [reason, setReason] = useState("");
  const [note, setNote] = useState("");
  const [tracking, setTracking] = useState("");
  const [busy, setBusy] = useState(false);

  const canAsk = role === "buyer" && order.status === "delivered" && order.paymentStatus === "held" && !OPEN_RETURN.includes(status);
  const left = (it) => it.qty - (it.returnedQty || 0);
  const chosen = Object.entries(qty)
    .map(([index, q]) => ({ index: Number(index), qty: Number(q) }))
    .filter((x) => x.qty > 0);
  const total = chosen.reduce((s, x) => s + order.items[x.index].price * x.qty, 0);

  const call = async (path, body, success) => {
    setBusy(true);
    try {
      await newRequest.post(`/orders/${order._id}/return${path}`, body);
      toast.success(t(success));
      setOpen(false);
      setQty({});
      setReason("");
      setNote("");
      onChange();
    } catch (err) {
      toast.error(getErrorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  if (!status && !canAsk && !order.partialRefunds?.length) return null;

  return (
    <div data-testid="returns" className="space-y-4">
      {status && (
        <div className={`rounded-lg p-4 text-sm ${status === "refused" ? "bg-red-50 border border-red-200" : "bg-gray-50"}`}>
          <p className="font-medium">{t(RETURN_LABEL[status] || status)}</p>
          <ul className="mt-2 space-y-1">
            {ret.items.map((x) => (
              <li key={x.index}>
                {order.items[x.index]?.title}
                {order.items[x.index]?.variantLabel ? ` (${order.items[x.index].variantLabel})` : ""} × {x.qty}
              </li>
            ))}
          </ul>
          <p className="mt-2">
            {t("Refund for these items")}: <b>{formatDZD(ret.amount)}</b>
          </p>
          {ret.reason && <p className="text-gray-600 mt-1">{t("Reason")}: {ret.reason}</p>}
          {ret.sellerNote && <p className="text-gray-600 mt-1">{t("Seller")}: {ret.sellerNote}</p>}
          {ret.trackingNumber && (
            <p className="text-gray-600 mt-1">
              {t("Tracking")}: <span className="font-mono">{ret.trackingNumber}</span>
            </p>
          )}

          {role === "seller" && status === "requested" && (
            <div className="mt-3 space-y-2">
              <input className="form-input" maxLength={1000} placeholder={t("Note for the buyer (required to refuse)")} value={note} onChange={(e) => setNote(e.target.value)} />
              <div className="grid grid-cols-2 gap-2">
                <button className="btn-primary" disabled={busy} onClick={() => call("/approve", { note }, N_("Return accepted"))}>
                  {t("Accept the return")}
                </button>
                <button className="btn-outline" disabled={busy || !note.trim()} onClick={() => call("/refuse", { note }, N_("Return refused"))}>
                  {t("Refuse")}
                </button>
              </div>
            </div>
          )}
          {role === "buyer" && status === "approved" && (
            <div className="mt-3 space-y-2">
              <input className="form-input" maxLength={80} placeholder={t("Tracking number (optional)")} value={tracking} onChange={(e) => setTracking(e.target.value)} />
              <button className="btn-primary w-full" disabled={busy} onClick={() => call("/shipped", { trackingNumber: tracking }, N_("The seller was told the items are on their way."))}>
                {t("I sent the items back")}
              </button>
            </div>
          )}
          {role === "seller" && status === "shipped_back" && (
            <button
              className="btn-primary w-full mt-3"
              disabled={busy}
              onClick={async () => {
                if (await askConfirm(t("Confirm you received the items? They go back in stock and the buyer is refunded {{amount}}.", { amount: formatDZD(ret.amount) }), { title: t("Items received?") })) {
                  call("/received", {}, N_("Items received, buyer refunded."));
                }
              }}
            >
              {t("I received the items")}
            </button>
          )}
        </div>
      )}

      {order.partialRefunds?.length > 0 && (
        <ul className="text-sm space-y-1">
          {order.partialRefunds.map((r) => (
            <li key={r._id} className="flex justify-between gap-2">
              <span className="text-gray-600">
                {t(REFUND_LABEL[r.status] || r.status)} · {formatDateTime(r.completedAt || r.requestedAt)}
              </span>
              <span className="font-medium">{formatDZD(r.amount)}</span>
            </li>
          ))}
        </ul>
      )}

      {canAsk &&
        (open ? (
          <div className="border rounded-lg p-4 space-y-3">
            <p className="text-sm text-gray-600">{t("Choose what you send back. You are refunded the items' price; shipping is not refunded.")}</p>
            {order.items.map((it, i) =>
              left(it) > 0 ? (
                <label key={i} className="flex items-center justify-between gap-3 text-sm">
                  <span className="flex-1">
                    {it.title}
                    {it.variantLabel ? ` (${it.variantLabel})` : ""} · {formatDZD(it.price)}
                  </span>
                  <select className="form-input !w-24" value={qty[i] || 0} onChange={(e) => setQty({ ...qty, [i]: e.target.value })} aria-label={t("Quantity to return")}>
                    {Array.from({ length: left(it) + 1 }, (_, n) => (
                      <option key={n} value={n}>
                        {n}
                      </option>
                    ))}
                  </select>
                </label>
              ) : null
            )}
            <textarea className="form-input" maxLength={1000} placeholder={t("Why are you returning these items?")} value={reason} onChange={(e) => setReason(e.target.value)} />
            <p className="text-sm">
              {t("Refund")}: <b>{formatDZD(total)}</b>
            </p>
            <div className="grid grid-cols-2 gap-2">
              <button className="btn-outline" onClick={() => setOpen(false)}>
                {t("Cancel")}
              </button>
              <button
                className="btn-primary"
                disabled={busy || !chosen.length || reason.trim().length < 5}
                onClick={() => call("", { items: chosen, reason }, N_("Return requested. The seller will answer."))}
              >
                {t("Ask to return")}
              </button>
            </div>
          </div>
        ) : (
          <button className="btn-outline w-full" onClick={() => setOpen(true)}>
            {t("Return items")}
          </button>
        ))}
    </div>
  );
};

ReturnPanel.propTypes = {
  order: PropTypes.object.isRequired,
  role: PropTypes.string,
  onChange: PropTypes.func.isRequired,
};

export default ReturnPanel;
