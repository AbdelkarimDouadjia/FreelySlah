import { useContext, useMemo, useState } from "react";
import PropTypes from "prop-types";
import { useNavigate } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { toast } from "react-toastify";
import { Card, ErrorState } from "./ui";
import { AuthContext } from "../context/AuthContext.jsx";
import newRequest, { getErrorMessage } from "../utils/newRequest";
import { WILAYAS } from "../constants/catalog";
import PaymentMethods, { goToPayment } from "./PaymentMethods.jsx";
import { formatDZD } from "../utils/format";
import { TIME_ZONE, browserTimeZone, dayKey, dayLabel, timeLabel, timeZoneLabel } from "../utils/algiersTime";
import { t } from "../i18n";

const DAY = 86400000;
const WEEK = 7;

/**
 * Pick a free time with the seller and send an appointment request. The seller confirms it,
 * declines it, or proposes another time; an unanswered request frees the time after 48 h.
 */
export default function BookingPanel({ gig }) {
  const { currentUser } = useContext(AuthContext);
  const navigate = useNavigate();
  const [week, setWeek] = useState(0);
  const [chosen, setChosen] = useState(null);
  const [mode, setMode] = useState(gig.serviceMode === "onsite" ? "onsite" : "remote");
  const [wilaya, setWilaya] = useState(currentUser?.state || "");
  const [place, setPlace] = useState("");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [provider, setProvider] = useState("");
  const [tzMode, setTzMode] = useState("auto"); // "auto" | "mine" | "service"
  // A service priced on quote books paid inspection visits: its first package is the visit fee
  const fee = gig.priceOnQuote ? gig.pricingTiers?.[0]?.price || 0 : 0;
  const from = useMemo(() => new Date(Date.now() + week * WEEK * DAY).toISOString(), [week]);
  const { data, isLoading, error, refetch } = useQuery({
    queryKey: ["slots", gig._id, week],
    queryFn: async () => (await newRequest.get(`/bookings/slots`, { params: { gigId: gig._id, from, days: WEEK } })).data,
  });

  const serviceTz = mode === "onsite" ? TIME_ZONE : (data?.timeZone || TIME_ZONE);
  const myTz = currentUser?.timezone || browserTimeZone();
  // On-site visits default to the physical site's time (Algeria); remote appointments default to the visitor's own clock
  const defaultTz = mode === "onsite" ? serviceTz : myTz;
  const activeTz = tzMode === "mine" ? myTz : tzMode === "service" ? serviceTz : defaultTz;
  const otherTz = activeTz === myTz ? serviceTz : myTz;

  const days = useMemo(() => {
    const m = new Map();
    for (const s of data?.slots || []) {
      const k = dayKey(s.start, activeTz);
      if (!m.has(k)) m.set(k, []);
      m.get(k).push(s);
    }
    return [...m.values()];
  }, [data, activeTz]);

  const send = async () => {
    if (!currentUser) return navigate(`/login?next=${encodeURIComponent(`/service/${gig._id}`)}`);
    setBusy(true);
    try {
      const res = await newRequest.post("/bookings", { gigId: gig._id, start: chosen, note, where: { mode, wilaya, note: place }, ...(fee > 0 && { provider }) });
      if (fee > 0) return goToPayment(res.data.redirectUrl, navigate);
      toast.success(t("Request sent. The seller has 48 hours to confirm it."));
      setChosen(null);
      navigate("/appointments");
    } catch (err) {
      toast.error(getErrorMessage(err));
      refetch();
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card className="visit-panel" data-testid="booking-panel">
      <h3 className="font-semibold">{fee > 0 ? t("Book an inspection visit") : t("Book an appointment")}</h3>
      {fee > 0 && (
        <p className="text-sm text-green-900 bg-green-50 p-3 border-s-4 border-green-700 mt-2" data-testid="visit-fee">
          {t("Visit fee: {{fee}}, held in escrow. The seller then sends you a quote for the work.", { fee: formatDZD(fee) })}
        </p>
      )}
      <p className="text-xs text-gray-500 mt-1" data-testid="booking-tz">
        {activeTz === TIME_ZONE ? t("Times are in Algerian time.") : t("Times are in {{zone}}.", { zone: timeZoneLabel(activeTz) })}
        {myTz !== serviceTz && (
          <>
            {" "}
            <button
              type="button"
              className="underline text-fs-brand"
              data-testid="booking-tz-toggle"
              onClick={() => setTzMode(activeTz === myTz ? "service" : "mine")}
            >
              {otherTz === TIME_ZONE ? t("Show in Algerian time") : t("Show in {{zone}}", { zone: timeZoneLabel(otherTz) })}
            </button>
          </>
        )}
      </p>
      <div className="flex items-center justify-between mt-3 text-sm">
        <button className="text-fs-brand disabled:text-gray-300" disabled={week === 0} onClick={() => { setChosen(null); setWeek(week - 1); }}>
          {t("← Earlier")}
        </button>
        <button className="text-fs-brand disabled:text-gray-300" disabled={week >= 12} onClick={() => { setChosen(null); setWeek(week + 1); }}>
          {t("Later →")}
        </button>
      </div>
      {isLoading ? (
        <p className="text-sm text-gray-500 mt-3">{t("Loading…")}</p>
      ) : error ? (
        <ErrorState error={error} onRetry={refetch} />
      ) : days.length === 0 ? (
        <p className="text-sm text-gray-500 mt-3">{t("No free time this week.")}</p>
      ) : (
        <div className="mt-3 space-y-3 max-h-72 overflow-y-auto">
          {days.map((list) => (
            <div key={dayKey(list[0].start, activeTz)}>
              <p className="text-xs font-medium text-gray-600 mb-1">{dayLabel(list[0].start, activeTz)}</p>
              <div className="flex flex-wrap gap-1.5">
                {list.map((s) => (
                  <button
                    key={s.start}
                    data-testid="slot" aria-pressed={chosen === s.start}
                    onClick={() => setChosen(s.start)}
                    className={`text-sm min-h-[44px] px-3 py-2 rounded-lg border ${
                      chosen === s.start ? "bg-[#222] text-white border-[#222]" : "border-[#E9E9E9] hover:border-fs-brand"
                    }`}
                  >
                    {timeLabel(s.start, activeTz)}
                  </button>
                ))}
              </div>
            </div>
          ))}
        </div>
      )}
      {chosen && (
        <div className="mt-4 space-y-2 text-sm">
          <p role="status" className="chosen-time">{t("Time selected")} <bdi>{dayLabel(chosen, activeTz)} {timeLabel(chosen, activeTz)}</bdi></p>
          {gig.serviceMode === "both" && (
            <select className="input" aria-label={t("Where the work happens")} value={mode} onChange={(e) => setMode(e.target.value)}>
              <option value="remote">{t("Online")}</option>
              <option value="onsite">{t("On site")}</option>
            </select>
          )}
          {mode === "onsite" && (
            <>
              <select className="input" value={wilaya} onChange={(e) => setWilaya(e.target.value)} aria-label={t("Wilaya")}>
                <option value="">{t("Choose the wilaya")}</option>
                {WILAYAS.map((w) => (
                  <option key={w} value={w}>{t(w)}</option>
                ))}
              </select>
              <input className="input" aria-label={t("Address details (shared with the seller only)")} maxLength={500} value={place} onChange={(e) => setPlace(e.target.value)} placeholder={t("Address details (shared with the seller only)")} />
            </>
          )}
          <textarea className="input" aria-label={t("What is it about? (optional)")} rows={2} maxLength={1000} value={note} onChange={(e) => setNote(e.target.value)} placeholder={t("What is it about? (optional)")} />
          {fee > 0 && (
            <>
              <p className="text-xs text-gray-500">
                {t("Refunded if the seller declines, does not answer within 48 h, cancels or does not come, or if you cancel at least 24 h before. Kept by the seller if you cancel later or do not come.")}
              </p>
              {currentUser && <PaymentMethods kind="services" value={provider} onChange={setProvider} />}
            </>
          )}
          <button className="btn-primary w-full" disabled={busy || (mode === "onsite" && !wilaya) || (fee > 0 && currentUser && !provider)} onClick={send}>
            {fee > 0
              ? t("Pay {{fee}} and request {{time}}", { fee: formatDZD(fee), time: `${dayLabel(chosen, activeTz)} ${timeLabel(chosen, activeTz)}` })
              : t("Request {{time}}", { time: `${dayLabel(chosen, activeTz)} ${timeLabel(chosen, activeTz)}` })}
          </button>
        </div>
      )}
    </Card>
  );
}

BookingPanel.propTypes = { gig: PropTypes.object.isRequired };
