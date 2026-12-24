import { useState } from "react";
import PropTypes from "prop-types";
import { toast } from "react-toastify";
import newRequest, { getErrorMessage } from "../utils/newRequest";
import { formatDateTime } from "../utils/format";
import { t, N_ } from "../i18n";
import { askConfirm } from "./Dialogs/dialogs";

export const SHIPMENT_LABEL = {
  preparing: N_("Preparing"),
  shipped: N_("Shipped"),
  in_transit: N_("In transit"),
  out_for_delivery: N_("Out for delivery"),
  delivered: N_("Delivered"),
  delivery_failed: N_("Delivery failed"),
  returned_to_sender: N_("Returned to the seller"),
};

// Same steps as the API (api/services/shipping.js)
const NEXT = {
  "": ["preparing", "shipped"],
  preparing: ["shipped"],
  shipped: ["in_transit", "out_for_delivery", "delivered", "delivery_failed", "returned_to_sender"],
  in_transit: ["out_for_delivery", "delivered", "delivery_failed", "returned_to_sender"],
  out_for_delivery: ["delivered", "delivery_failed", "returned_to_sender"],
  delivery_failed: ["in_transit", "out_for_delivery", "delivered", "returned_to_sender"],
  delivered: [],
  returned_to_sender: [],
};

/** A product order's parcel: the timeline for everyone, the next step for the seller. */
const ShipmentPanel = ({ order, role, onChange }) => {
  const shipment = order.shipment || {};
  const current = shipment.status || "";
  const next = ["active", "delivered"].includes(order.status) ? NEXT[current] || [] : [];
  const [form, setForm] = useState({ status: "", carrier: shipment.carrier || "", trackingNumber: shipment.trackingNumber || "", note: "" });
  const [busy, setBusy] = useState(false);
  const cod = order.paymentStatus === "cod_pending";

  const submit = async (e) => {
    e.preventDefault();
    if (!form.status) return;
    if (form.status === "returned_to_sender") {
      const msg = cod
        ? t("The parcel came back: the order will be cancelled and the stock put back. Continue?")
        : t("The parcel came back: the buyer will be refunded and the stock put back. Continue?");
      if (!(await askConfirm(msg, { title: t("Parcel returned"), danger: true }))) return;
    }
    setBusy(true);
    try {
      await newRequest.post(`/orders/${order._id}/shipment`, form);
      toast.success(t("Parcel updated"));
      setForm((f) => ({ ...f, status: "", note: "" }));
      onChange();
    } catch (err) {
      toast.error(getErrorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  const events = shipment.events || [];
  return (
    <div data-testid="shipment">
      {(shipment.carrier || shipment.trackingNumber) && (
        <p className="text-sm mb-3">
          {shipment.carrier && <span className="font-medium">{shipment.carrier}</span>}
          {shipment.trackingNumber && (
            <span className="text-gray-600">
              {shipment.carrier ? " · " : ""}
              {t("Tracking")}: <span className="font-mono">{shipment.trackingNumber}</span>
            </span>
          )}
        </p>
      )}
      {events.length ? (
        <ol className="space-y-3">
          {events.map((ev, i) => (
            <li
              key={i}
              className={`border-s-2 ps-4 ${["delivery_failed", "returned_to_sender"].includes(ev.status) ? "border-red-400" : "border-fs-brand"}`}
            >
              <p className="text-sm font-medium">{t(SHIPMENT_LABEL[ev.status] || ev.status)}</p>
              <p className="text-xs text-gray-500">{formatDateTime(ev.at)}</p>
              {ev.note && <p dir="auto" className="text-sm whitespace-pre-line mt-1">{ev.note}</p>}
            </li>
          ))}
        </ol>
      ) : order.deliveries?.length ? (
        // orders shipped before parcel tracking existed
        <ol className="space-y-3">
          {order.deliveries.map((d, i) => (
            <li key={i} className="border-s-2 border-fs-brand ps-4">
              <p className="text-xs text-gray-500">{formatDateTime(d.createdAt)}</p>
              <p dir="auto" className="text-sm whitespace-pre-line mt-1">{d.message}</p>
            </li>
          ))}
        </ol>
      ) : (
        <p className="text-sm text-gray-500">{t("Not shipped yet.")}</p>
      )}

      {role === "seller" && next.length > 0 && (
        <form onSubmit={submit} className="mt-5 border-t pt-4 space-y-3">
          <p className="text-sm font-medium">{t("Update the parcel")}</p>
          <select className="form-input" required value={form.status} onChange={(e) => setForm({ ...form, status: e.target.value })} aria-label={t("New status")}>
            <option value="">{t("Choose…")}</option>
            {next.map((s) => (
              <option key={s} value={s}>
                {t(SHIPMENT_LABEL[s])}
              </option>
            ))}
          </select>
          {form.status === "shipped" && (
            <div className="grid sm:grid-cols-2 gap-3">
              <input className="form-input" maxLength={80} placeholder={t("Carrier (e.g. Yalidine)")} value={form.carrier} onChange={(e) => setForm({ ...form, carrier: e.target.value })} />
              <input className="form-input" maxLength={80} placeholder={t("Tracking number")} value={form.trackingNumber} onChange={(e) => setForm({ ...form, trackingNumber: e.target.value })} />
            </div>
          )}
          <input className="form-input" maxLength={500} placeholder={t("Note for the buyer (optional)")} value={form.note} onChange={(e) => setForm({ ...form, note: e.target.value })} />
          <button className="btn-primary w-full" disabled={busy || !form.status}>
            {busy ? t("Saving…") : t("Update")}
          </button>
        </form>
      )}
    </div>
  );
};

ShipmentPanel.propTypes = {
  order: PropTypes.object.isRequired,
  role: PropTypes.string,
  onChange: PropTypes.func.isRequired,
};

export default ShipmentPanel;
