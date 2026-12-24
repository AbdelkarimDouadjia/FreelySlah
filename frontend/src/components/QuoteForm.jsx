import { useContext, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { AuthContext } from "../context/AuthContext.jsx";
import PropTypes from "prop-types";
import { toast } from "react-toastify";
import newRequest, { getErrorMessage } from "../utils/newRequest";
import { formatDZD } from "../utils/format";
import { t } from "../i18n";

/**
 * The seller prices the work for one client, after an appointment or a visit. With `revising`,
 * it sends a new version of that quote (the old one is replaced). With `offerTo` (a client's id),
 * it sends a custom offer for one of the seller's services, from a conversation.
 */
export default function QuoteForm({ booking, revising = null, offerTo = null, onDone, onCancel }) {
  const { currentUser } = useContext(AuthContext);
  const base = revising || {};
  const [gigId, setGigId] = useState("");
  const myGigs = useQuery({
    queryKey: ["my-gigs-for-offer", currentUser?._id],
    queryFn: async () => (await newRequest.get("/gigs", { params: { userId: currentUser._id, limit: 100 } })).data,
    enabled: !!offerTo,
  });
  const gigs = (myGigs.data || []).filter((g) => g.isActive);
  const [items, setItems] = useState(base.items?.length ? base.items.map((i) => ({ ...i })) : [{ label: "", amount: "" }]);
  const [deliveryDays, setDeliveryDays] = useState(base.deliveryDays || 3);
  const [validDays, setValidDays] = useState(7);
  const [note, setNote] = useState(base.note || "");
  const canCredit = booking?.fee > 0 && ["paid", "released"].includes(booking.payment);
  const [creditVisit, setCreditVisit] = useState(canCredit && (base.visitCredit > 0 || !revising));
  const [busy, setBusy] = useState(false);

  const subtotal = items.reduce((s, i) => s + (Number(i.amount) || 0), 0);
  const total = subtotal - (creditVisit && canCredit ? booking.fee : 0);
  const setItem = (n, k, v) => setItems(items.map((it, i) => (i === n ? { ...it, [k]: v } : it)));

  const send = async () => {
    setBusy(true);
    const body = { items: items.map((i) => ({ label: i.label, amount: Number(i.amount) })), deliveryDays, validDays, note, creditVisit };
    try {
      if (revising) await newRequest.post(`/quotes/${revising._id}/revise`, body);
      else if (offerTo) await newRequest.post("/quotes", { ...body, gigId: gigId || gigs[0]?._id, buyerId: offerTo });
      else await newRequest.post("/quotes", { ...body, bookingId: booking._id });
      toast.success(revising ? t("New version sent.") : offerTo ? t("Offer sent.") : t("Quote sent."));
      onDone();
    } catch (err) {
      toast.error(getErrorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="mt-3 border-t pt-3 space-y-2 text-sm" data-testid="quote-form">
      {offerTo && (
        <label className="block">
          {t("Service")}
          <select className="input" value={gigId || gigs[0]?._id || ""} onChange={(e) => setGigId(e.target.value)}>
            {gigs.length === 0 && <option value="">{myGigs.isLoading ? t("Loading…") : myGigs.isLoadingError ? t("Couldn't load. Close and open this form again.") : t("You have no active service")}</option>}
            {gigs.map((g) => (
              <option key={g._id} value={g._id}>{g.title}</option>
            ))}
          </select>
        </label>
      )}
      {items.map((it, n) => (
        <div key={n} className="flex gap-2">
          <input className="input flex-1" maxLength={200} value={it.label} onChange={(e) => setItem(n, "label", e.target.value)} placeholder={t("Work or part")} aria-label={t("Line {{n}}", { n: n + 1 })} />
          <input className="input !w-32" type="number" min={0} value={it.amount} onChange={(e) => setItem(n, "amount", e.target.value)} placeholder={t("Amount (DZD)")} aria-label={t("Amount of line {{n}}", { n: n + 1 })} />
          {items.length > 1 && (
            <button type="button" className="text-red-600 px-2" onClick={() => setItems(items.filter((_, i) => i !== n))} aria-label={t("Remove")}>
              ×
            </button>
          )}
        </div>
      ))}
      {items.length < 30 && (
        <button type="button" className="text-fs-brand" onClick={() => setItems([...items, { label: "", amount: "" }])}>
          {t("+ Add a line")}
        </button>
      )}
      <div className="grid grid-cols-2 gap-2">
        <label>
          {t("Delivery (days)")}
          <input className="input" type="number" min={1} max={365} value={deliveryDays} onChange={(e) => setDeliveryDays(e.target.value)} />
        </label>
        <label>
          {t("Valid for (days)")}
          <input className="input" type="number" min={1} max={30} value={validDays} onChange={(e) => setValidDays(e.target.value)} />
        </label>
      </div>
      {canCredit && (
        <label className="flex items-center gap-2">
          <input type="checkbox" checked={creditVisit} onChange={(e) => setCreditVisit(e.target.checked)} />
          {t("Deduct the visit fee already paid ({{fee}})", { fee: formatDZD(booking.fee) })}
        </label>
      )}
      <textarea className="input" rows={2} maxLength={2000} value={note} onChange={(e) => setNote(e.target.value)} placeholder={t("Conditions, what is included (optional)")} />
      <p className="font-semibold">{t("Total for the client: {{total}}", { total: formatDZD(total) })}</p>
      <div className="flex gap-2">
        <button className="btn-primary !py-1.5" disabled={busy || total < 1 || items.some((i) => !i.label.trim()) || (offerTo && !gigs.length)} onClick={send}>
          {revising ? t("Send the new version") : offerTo ? t("Send the offer") : t("Send the quote")}
        </button>
        <button className="btn-outline !py-1.5" onClick={onCancel}>
          {t("Close")}
        </button>
      </div>
    </div>
  );
}

QuoteForm.propTypes = {
  booking: PropTypes.object,
  revising: PropTypes.object,
  offerTo: PropTypes.string,
  onDone: PropTypes.func.isRequired,
  onCancel: PropTypes.func.isRequired,
};
