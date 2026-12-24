import { useState } from "react";
import PropTypes from "prop-types";
import { Link, useNavigate } from "react-router-dom";
import { toast } from "react-toastify";
import { Card, StatusBadge } from "./ui";
import PaymentMethods, { goToPayment } from "./PaymentMethods.jsx";
import QuoteForm from "./QuoteForm.jsx";
import newRequest, { getErrorMessage } from "../utils/newRequest";
import { formatDate, formatDZD, userName } from "../utils/format";
import { N_, t } from "../i18n";
import { askText } from "./Dialogs/dialogs";

export const QUOTE_STATUS = {
  sent: { label: N_("Waiting for the client"), color: "bg-yellow-100 text-yellow-800" },
  countered: { label: N_("Counter-offer: waiting for the seller"), color: "bg-orange-100 text-orange-800" },
  accepted: { label: N_("Accepted, awaiting payment"), color: "bg-blue-100 text-blue-800" },
  paid: { label: N_("Paid: order started"), color: "bg-green-100 text-green-800" },
  declined: { label: N_("Declined"), color: "bg-gray-200 text-gray-700" },
  withdrawn: { label: N_("Withdrawn"), color: "bg-gray-200 text-gray-700" },
  superseded: { label: N_("Replaced by a new version"), color: "bg-gray-200 text-gray-700" },
  expired: { label: N_("Expired"), color: "bg-gray-200 text-gray-700" },
};

/** One quote version: lines, total, and what the caller can do with it. */
export default function QuoteCard({ quote: q, booking, onChange }) {
  const navigate = useNavigate();
  const [mode, setMode] = useState(null); // "accept" | "revise" | "counter"
  const [counter, setCounter] = useState({ price: q.price, deliveryDays: q.deliveryDays, note: "" });
  const [provider, setProvider] = useState("");
  const [busy, setBusy] = useState(false);
  const seller = q.myRole === "seller";
  const call = async (path, body, done) => {
    setBusy(true);
    try {
      const res = await newRequest.post(`/quotes/${q._id}/${path}`, body);
      if (path === "accept") return goToPayment(res.data.redirectUrl, navigate);
      toast.success(t(done));
      setMode(null);
      onChange();
    } catch (err) {
      toast.error(getErrorMessage(err));
      onChange();
    } finally {
      setBusy(false);
    }
  };
  return (
    <Card className="!p-4" data-testid="quote-card">
      <div className="flex flex-wrap justify-between gap-2">
        <div>
          <p className="font-semibold">
            {t("Quote v{{n}}", { n: q.version })} · {q.gigTitle}
          </p>
          <p className="text-xs text-gray-500">
            {seller ? t("for {{name}}", { name: userName(q.buyer) }) : t("from {{name}}", { name: userName(q.seller) })}
            {" · "}
            {t("valid until {{date}}", { date: formatDate(q.validUntil) })}
          </p>
        </div>
        <StatusBadge status={q.status} map={QUOTE_STATUS} />
      </div>
      <table className="w-full text-sm mt-3">
        <tbody>
          {q.items.map((i, n) => (
            <tr key={n} className="border-b border-[#F1F2F4]">
              <td className="py-1">{i.label}</td>
              <td className="py-1 text-end">{formatDZD(i.amount)}</td>
            </tr>
          ))}
          {q.adjustment !== 0 && q.adjustment != null && (
            <tr>
              <td className="py-1 text-gray-600">{t("Agreed adjustment")}</td>
              <td className="py-1 text-end text-gray-600">{q.adjustment > 0 ? "+" : "−"}{formatDZD(Math.abs(q.adjustment))}</td>
            </tr>
          )}
          {q.visitCredit > 0 && (
            <tr>
              <td className="py-1 text-gray-600">{t("Visit fee already paid")}</td>
              <td className="py-1 text-end text-gray-600">−{formatDZD(q.visitCredit)}</td>
            </tr>
          )}
          <tr className="font-semibold">
            <td className="py-1">{t("Total")}</td>
            <td className="py-1 text-end" data-testid="quote-total">{formatDZD(q.price)}</td>
          </tr>
        </tbody>
      </table>
      <p className="text-xs text-gray-600 mt-1">{t("Delivery in {{n}} days", { n: q.deliveryDays })}</p>
      {q.note && <p dir="auto" className="text-sm mt-1">{q.note}</p>}
      {q.reason && <p dir="auto" className="text-xs text-gray-500 mt-1">{q.reason}</p>}
      {q.fromCounter && <p className="text-xs text-green-700 mt-1">{t("This version takes the client's counter-offer.")}</p>}
      {q.counter && (
        <div className="text-sm bg-orange-50 rounded-lg px-3 py-2 mt-3" data-testid="counter-offer">
          <p>
            {seller ? t("The client proposes {{price}} in {{days}} days.", { price: formatDZD(q.counter.price), days: q.counter.deliveryDays }) : t("You proposed {{price}} in {{days}} days.", { price: formatDZD(q.counter.price), days: q.counter.deliveryDays })}
            {q.counter.answer === "refused" && ` ${t("Refused by the seller.")}`}
            {q.counter.answer === "accepted" && ` ${t("Accepted by the seller.")}`}
          </p>
          {q.counter.note && <p dir="auto" className="text-gray-600">{q.counter.note}</p>}
          {seller && q.status === "countered" && (
            <div className="flex flex-wrap gap-2 mt-2">
              <button className="btn-primary !py-1.5" disabled={busy} onClick={() => call("counter/accept", {}, N_("Counter-offer accepted."))}>
                {t("Accept the counter-offer")}
              </button>
              <button
                className="btn-outline !py-1.5"
                disabled={busy}
                onClick={async () => {
                  const reason = await askText(t("Why are you refusing? (optional)"), "", { title: t("Refuse the counter-offer") });
                  if (reason !== null) call("counter/refuse", { reason }, N_("Counter-offer refused."));
                }}
              >
                {t("Refuse")}
              </button>
              <button className="btn-outline !py-1.5" onClick={() => setMode("revise")}>
                {t("Send another version")}
              </button>
            </div>
          )}
        </div>
      )}
      {q.status === "paid" && q.orderId && (
        <Link to={`/orders/${q.orderId}`} className="text-sm text-fs-brand mt-2 inline-block">
          {t("Open the order")}
        </Link>
      )}

      {q.status === "sent" && !mode && (
        <div className="flex flex-wrap gap-2 mt-3">
          {seller ? (
            <>
              <button className="btn-outline !py-1.5" onClick={() => setMode("revise")}>
                {t("Revise")}
              </button>
              <button className="btn-outline !py-1.5 text-red-600" disabled={busy} onClick={() => call("withdraw", {}, N_("Quote withdrawn."))}>
                {t("Withdraw")}
              </button>
            </>
          ) : (
            <>
              <button className="btn-primary !py-1.5" onClick={() => setMode("accept")}>
                {t("Accept and pay")}
              </button>
              <button className="btn-outline !py-1.5" onClick={() => setMode("counter")}>
                {t("Make a counter-offer")}
              </button>
              <button
                className="btn-outline !py-1.5"
                disabled={busy}
                onClick={async () => {
                  const reason = await askText(t("Why are you declining? (optional)"), "", { title: t("Decline the quote") });
                  if (reason !== null) call("decline", { reason }, N_("Quote declined."));
                }}
              >
                {t("Decline")}
              </button>
            </>
          )}
        </div>
      )}
      {mode === "accept" && (
        <div className="mt-3 space-y-2">
          <p className="text-xs text-gray-600">{t("The payment is held in escrow until you approve the work.")}</p>
          <PaymentMethods kind="services" value={provider} onChange={setProvider} />
          <div className="flex gap-2">
            <button className="btn-primary !py-1.5" disabled={busy || !provider} onClick={() => call("accept", { provider })}>
              {t("Pay {{fee}}", { fee: formatDZD(q.price) })}
            </button>
            <button className="btn-outline !py-1.5" onClick={() => setMode(null)}>
              {t("Close")}
            </button>
          </div>
        </div>
      )}
      {mode === "counter" && (
        <div className="mt-3 space-y-2 text-sm" data-testid="counter-form">
          <div className="grid grid-cols-2 gap-2">
            <label>
              {t("Your price (DZD)")}
              <input className="input" type="number" min={1} value={counter.price} onChange={(e) => setCounter({ ...counter, price: e.target.value })} />
            </label>
            <label>
              {t("Delivery (days)")}
              <input className="input" type="number" min={1} max={365} value={counter.deliveryDays} onChange={(e) => setCounter({ ...counter, deliveryDays: e.target.value })} />
            </label>
          </div>
          <textarea className="input" rows={2} maxLength={1000} value={counter.note} onChange={(e) => setCounter({ ...counter, note: e.target.value })} placeholder={t("Explain your proposal (optional)")} />
          <div className="flex gap-2">
            <button
              className="btn-primary !py-1.5"
              disabled={busy || !(Number(counter.price) >= 1)}
              onClick={() => call("counter", { price: Number(counter.price), deliveryDays: Number(counter.deliveryDays), note: counter.note }, N_("Counter-offer sent."))}
            >
              {t("Send the counter-offer")}
            </button>
            <button className="btn-outline !py-1.5" onClick={() => setMode(null)}>
              {t("Close")}
            </button>
          </div>
        </div>
      )}
      {mode === "revise" && (
        <QuoteForm
          booking={booking}
          revising={q}
          onCancel={() => setMode(null)}
          onDone={() => {
            setMode(null);
            onChange();
          }}
        />
      )}
    </Card>
  );
}

QuoteCard.propTypes = { quote: PropTypes.object.isRequired, booking: PropTypes.object, onChange: PropTypes.func.isRequired };
