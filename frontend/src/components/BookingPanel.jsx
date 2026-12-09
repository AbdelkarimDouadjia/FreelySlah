import { useContext, useMemo, useState } from "react";
import PropTypes from "prop-types";
import { useNavigate } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { toast } from "react-toastify";
import { Card } from "./ui";
import { AuthContext } from "../context/AuthContext.jsx";
import newRequest, { getErrorMessage } from "../utils/newRequest";
import { WILAYAS } from "../constants/catalog";
import { dayKey, dayLabel, timeLabel } from "../utils/algiersTime";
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
  const from = useMemo(() => new Date(Date.now() + week * WEEK * DAY).toISOString(), [week]);
  const { data, isLoading, refetch } = useQuery({
    queryKey: ["slots", gig._id, week],
    queryFn: async () => (await newRequest.get(`/bookings/slots`, { params: { gigId: gig._id, from, days: WEEK } })).data,
  });

  const days = useMemo(() => {
    const m = new Map();
    for (const s of data?.slots || []) {
      const k = dayKey(s.start);
      if (!m.has(k)) m.set(k, []);
      m.get(k).push(s);
    }
    return [...m.values()];
  }, [data]);

  const send = async () => {
    if (!currentUser) return navigate(`/login?next=${encodeURIComponent(`/service/${gig._id}`)}`);
    setBusy(true);
    try {
      await newRequest.post("/bookings", { gigId: gig._id, start: chosen, note, where: { mode, wilaya, note: place } });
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
    <Card data-testid="booking-panel">
      <h3 className="font-semibold">{t("Book an appointment")}</h3>
      <p className="text-xs text-gray-500 mt-1">{t("Times are in Algerian time.")}</p>
      <div className="flex items-center justify-between mt-3 text-sm">
        <button className="text-[#5BBB7B] disabled:text-gray-300" disabled={week === 0} onClick={() => setWeek(week - 1)}>
          {t("← Earlier")}
        </button>
        <button className="text-[#5BBB7B] disabled:text-gray-300" disabled={week >= 12} onClick={() => setWeek(week + 1)}>
          {t("Later →")}
        </button>
      </div>
      {isLoading ? (
        <p className="text-sm text-gray-500 mt-3">{t("Loading…")}</p>
      ) : days.length === 0 ? (
        <p className="text-sm text-gray-500 mt-3">{t("No free time this week.")}</p>
      ) : (
        <div className="mt-3 space-y-3 max-h-72 overflow-y-auto">
          {days.map((list) => (
            <div key={dayKey(list[0].start)}>
              <p className="text-xs font-medium text-gray-600 mb-1">{dayLabel(list[0].start)}</p>
              <div className="flex flex-wrap gap-1.5">
                {list.map((s) => (
                  <button
                    key={s.start}
                    data-testid="slot"
                    onClick={() => setChosen(s.start)}
                    className={`text-xs px-2.5 py-1 rounded border ${
                      chosen === s.start ? "bg-[#222] text-white border-[#222]" : "border-[#E9E9E9] hover:border-[#5BBB7B]"
                    }`}
                  >
                    {timeLabel(s.start)}
                  </button>
                ))}
              </div>
            </div>
          ))}
        </div>
      )}
      {chosen && (
        <div className="mt-4 space-y-2 text-sm">
          {gig.serviceMode === "both" && (
            <select className="input" value={mode} onChange={(e) => setMode(e.target.value)}>
              <option value="remote">{t("Online")}</option>
              <option value="onsite">{t("On site")}</option>
            </select>
          )}
          {mode === "onsite" && (
            <>
              <select className="input" value={wilaya} onChange={(e) => setWilaya(e.target.value)} aria-label={t("Wilaya")}>
                <option value="">{t("Choose the wilaya")}</option>
                {WILAYAS.map((w) => (
                  <option key={w} value={w}>{w}</option>
                ))}
              </select>
              <input className="input" maxLength={500} value={place} onChange={(e) => setPlace(e.target.value)} placeholder={t("Address details (shared with the seller only)")} />
            </>
          )}
          <textarea className="input" rows={2} maxLength={1000} value={note} onChange={(e) => setNote(e.target.value)} placeholder={t("What is it about? (optional)")} />
          <button className="btn-primary w-full" disabled={busy || (mode === "onsite" && !wilaya)} onClick={send}>
            {t("Request {{time}}", { time: `${dayLabel(chosen)} ${timeLabel(chosen)}` })}
          </button>
        </div>
      )}
    </Card>
  );
}

BookingPanel.propTypes = { gig: PropTypes.object.isRequired };
