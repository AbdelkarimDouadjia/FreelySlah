import "../../components/cards/commerce.css";
import { useState } from "react";
import PropTypes from "prop-types";
import { Link, useSearchParams } from "react-router-dom";
import { FiCalendar } from "react-icons/fi";
import { useQuery } from "@tanstack/react-query";
import { toast } from "react-toastify";
import { Card, Container, EmptyState, ErrorState, PageHeader, Spinner, StatusBadge, Tabs } from "../../components/ui";
import newRequest, { API_URL, getErrorMessage } from "../../utils/newRequest";
import { BOOKING_STATUS, formatDZD, userName } from "../../utils/format";
import { useAuth } from "../../context/AuthContext.jsx";
import QuoteForm from "../../components/QuoteForm.jsx";
import QuoteCard from "../../components/QuoteCard.jsx";
import { TIME_ZONE, browserTimeZone, dateTimeLabel, dayKey, dayLabel, timeLabel, timeZoneLabel } from "../../utils/algiersTime";
import { t, N_ } from "../../i18n";
import { askText } from "../../components/Dialogs/dialogs";

const TABS = [
  { value: "upcoming", label: N_("Upcoming") },
  { value: "past", label: N_("Past and closed") },
  { value: "quotes", label: N_("Quotes and offers") },
];
const FEE = {
  pending: N_("Visit fee {{fee}}: not paid yet"),
  paid: N_("Visit fee {{fee}}: held in escrow"),
  refunded: N_("Visit fee {{fee}}: refunded"),
  released: N_("Visit fee {{fee}}: paid to the seller"),
};
const OPEN = ["requested", "confirmed"];
const HOUR = 3600000;

/** Another free time for this booking's service, proposed to the other side. */
function Reschedule({ booking, timeZone, onDone }) {
  const [chosen, setChosen] = useState("");
  const { data, isLoading, isLoadingError } = useQuery({
    queryKey: ["slots", booking.gigId, "reschedule"],
    queryFn: async () => (await newRequest.get("/bookings/slots", { params: { gigId: booking.gigId, days: 14 } })).data,
  });
  const propose = async () => {
    try {
      await newRequest.post(`/bookings/${booking._id}/reschedule`, { start: chosen });
      toast.success(t("New time proposed."));
      onDone();
    } catch (err) {
      toast.error(getErrorMessage(err));
    }
  };
  const slots = data?.slots || [];
  return (
    <div className="flex flex-wrap gap-2 items-center mt-2">
      <select className="input !w-auto" value={chosen} onChange={(e) => setChosen(e.target.value)} aria-label={t("New time")}>
        <option value="">{isLoading ? t("Loading…") : isLoadingError ? t("Couldn't load. Close and open this form again.") : slots.length ? t("Choose a new time") : t("No free time in the next two weeks")}</option>
        {slots.map((s) => (
          <option key={s.start} value={s.start}>
            {dayLabel(s.start, timeZone)} {timeLabel(s.start, timeZone)}
          </option>
        ))}
      </select>
      <button className="btn-outline !py-1.5" disabled={!chosen} onClick={propose}>
        {t("Propose")}
      </button>
    </div>
  );
}
Reschedule.propTypes = { booking: PropTypes.object.isRequired, timeZone: PropTypes.string, onDone: PropTypes.func.isRequired };

function BookingRow({ b, myTz, onChange, hasOpenQuote }) {
  const [moving, setMoving] = useState(false);
  const [quoting, setQuoting] = useState(false);
  const [busy, setBusy] = useState(false);
  const seller = b.myRole === "seller";
  const otherUser = seller ? b.buyer : b.seller;
  const now = Date.now();
  const started = new Date(b.start).getTime() <= now;
  const call = async (path, body = {}, done = "") => {
    setBusy(true);
    try {
      await newRequest.post(`/bookings/${b._id}/${path}`, body);
      if (done) toast.success(t(done));
      onChange();
    } catch (err) {
      toast.error(getErrorMessage(err));
    } finally {
      setBusy(false);
    }
  };
  const cancel = async () => {
    const late = b.status === "confirmed" && new Date(b.start).getTime() - now < 24 * HOUR;
    const reason = await askText(late ? t("This is less than 24 hours before. Why are you cancelling?") : t("Why are you cancelling? (optional)"), "",
      { title: t("Cancel the appointment"), required: late });
    if (reason === null) return;
    call("cancel", { reason }, N_("Appointment cancelled."));
  };
  const pc = b.pendingChange;
  const tz = b.where?.mode === "onsite" ? (b.timeZone || TIME_ZONE) : myTz;
  const showZone = tz !== TIME_ZONE || myTz !== TIME_ZONE;
  return (
    <Card className="!p-4" data-testid="booking-row">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="font-semibold">
            {dateTimeLabel(b.start, tz)} – {timeLabel(b.end, tz)}
            {showZone && <span className="text-xs font-normal text-gray-500 ms-2">{timeZoneLabel(tz, b.start)}</span>}
          </p>
          <p className="text-sm text-gray-600">
            {b.gig ? <Link to={`/service/${b.gigId}`} className="hover:text-fs-brand">{b.gig.title}</Link> : t("Service removed")}
            {" · "}
            {seller ? t("with client {{name}}", { name: userName(otherUser) }) : t("with {{name}}", { name: userName(otherUser) })}
          </p>
          <p className="text-xs text-gray-500 mt-1">
            {b.where?.mode === "onsite" ? `${t("On site")}: ${b.where.wilaya}${seller && b.where.note ? ` · ${b.where.note}` : ""}` : t("Online")}
          </p>
          {b.fee > 0 && FEE[b.payment] && (
            <p className="text-xs text-gray-600 mt-1" data-testid="visit-fee-state">{t(FEE[b.payment], { fee: formatDZD(b.fee) })}</p>
          )}
          {b.note && <p dir="auto" className="text-sm mt-1">{b.note}</p>}
          {b.status === "cancelled" && (
            <p className="text-xs text-gray-500 mt-1">
              {b.cancelledBy === b.myRole ? t("Cancelled by you") : t("Cancelled by the other side")}
              {b.lateCancel && ` · ${t("less than 24 h before")}`}
              {b.reason && ` · ${b.reason}`}
            </p>
          )}
          {b.status === "no_show" && (
            <p className="text-xs text-red-700 mt-1">{b.absent === b.myRole ? t("You were reported absent.") : t("The other side did not come.")}</p>
          )}
        </div>
        <StatusBadge status={b.status} map={BOOKING_STATUS} />
      </div>

      {pc?.start && (
        <div className="text-sm bg-blue-50 rounded-lg px-3 py-2 mt-3">
          <p>
            {pc.by === b.myRole
              ? t("You proposed {{time}}. Waiting for an answer.", { time: dateTimeLabel(pc.start, tz) })
              : t("New time proposed: {{time}}", { time: dateTimeLabel(pc.start, tz) })}
          </p>
          <div className="flex gap-2 mt-2">
            {pc.by !== b.myRole && (
              <button className="btn-primary !py-1.5" disabled={busy} onClick={() => call("reschedule/accept", {}, N_("New time agreed."))}>
                {t("Accept")}
              </button>
            )}
            <button className="btn-outline !py-1.5" disabled={busy} onClick={() => call("reschedule/reject")}>
              {pc.by === b.myRole ? t("Withdraw") : t("Keep the current time")}
            </button>
          </div>
        </div>
      )}

      {OPEN.includes(b.status) && (
        <div className="flex flex-wrap gap-2 mt-3">
          {seller && b.status === "requested" && (
            <>
              <button className="btn-primary !py-1.5" disabled={busy} onClick={() => call("confirm", {}, N_("Appointment confirmed."))}>
                {t("Confirm")}
              </button>
              <button
                className="btn-outline !py-1.5"
                disabled={busy}
                onClick={async () => {
                  const reason = await askText(t("Why are you declining? (optional)"), "", { title: t("Decline the request") });
                  if (reason !== null) call("decline", { reason }, N_("Request declined."));
                }}
              >
                {t("Decline")}
              </button>
            </>
          )}
          {!started && b.status === "confirmed" && (
            <a className="btn-outline !py-1.5 gap-2" href={`${API_URL}/bookings/${b._id}/calendar.ics`}>
              <FiCalendar aria-hidden="true" />{t("Add to calendar")}
            </a>
          )}
          {!started && !pc?.start && (
            <button className="btn-outline !py-1.5" onClick={() => setMoving(!moving)}>
              {t("Propose another time")}
            </button>
          )}
          {!started && (b.status === "confirmed" || !seller) && (
            <button className="btn-outline !py-1.5 text-red-600" disabled={busy} onClick={cancel}>
              {t("Cancel")}
            </button>
          )}
          {started && b.status === "confirmed" && (
            <>
              <button className="btn-primary !py-1.5" disabled={busy} onClick={() => call("complete", {}, N_("Marked as done."))}>
                {t("It took place")}
              </button>
              <button className="btn-outline !py-1.5" disabled={busy} onClick={() => call("no-show", {}, N_("No-show reported."))}>
                {seller ? t("The client did not come") : t("The seller did not come")}
              </button>
            </>
          )}
        </div>
      )}
      {seller && ["confirmed", "completed"].includes(b.status) && !hasOpenQuote && !quoting && (
        <button className="btn-outline !py-1.5 mt-3" onClick={() => setQuoting(true)}>
          {t("Send a quote")}
        </button>
      )}
      {quoting && (
        <QuoteForm
          booking={b}
          onCancel={() => setQuoting(false)}
          onDone={() => {
            setQuoting(false);
            onChange();
          }}
        />
      )}
      {moving && (
        <Reschedule
          booking={b}
          timeZone={tz}
          onDone={() => {
            setMoving(false);
            onChange();
          }}
        />
      )}
    </Card>
  );
}
BookingRow.propTypes = { b: PropTypes.object.isRequired, myTz: PropTypes.string.isRequired, onChange: PropTypes.func.isRequired, hasOpenQuote: PropTypes.bool };

const Appointments = () => {
  const { currentUser } = useAuth();
  const myTz = currentUser?.timezone || browserTimeZone();
  const [params, setParams] = useSearchParams();
  const tab = params.get("tab") || "upcoming";
  const setTab = (v) => setParams({ tab: v }, { replace: true });
  const { data, isLoading, error, refetch: refetchBookings } = useQuery({
    queryKey: ["bookings"],
    queryFn: async () => (await newRequest.get("/bookings")).data,
  });
  const quotes = useQuery({ queryKey: ["quotes"], queryFn: async () => (await newRequest.get("/quotes")).data });
  const refetch = () => {
    refetchBookings();
    quotes.refetch();
  };
  const openQuote = new Set((quotes.data || []).filter((q) => ["sent", "accepted"].includes(q.status)).map((q) => q.bookingId));
  const bookingById = new Map((data || []).map((b) => [b._id, b]));
  // Latest version of each quote first; older versions under it
  const threads = new Map();
  for (const q of quotes.data || []) {
    if (!threads.has(q.thread)) threads.set(q.thread, []);
    threads.get(q.thread).push(q);
  }
  const all = data || [];
  const shown =
    tab === "upcoming"
      ? all.filter((b) => OPEN.includes(b.status))
      : all.filter((b) => !OPEN.includes(b.status)).sort((a, b) => new Date(b.start) - new Date(a.start));
  const groups = [];
  for (const b of shown) {
    const bTz = b.where?.mode === "onsite" ? (b.timeZone || TIME_ZONE) : myTz;
    const k = dayKey(b.start, bTz);
    if (groups.at(-1)?.key !== k) groups.push({ key: k, tz: bTz, list: [] });
    groups.at(-1).list.push(b);
  }

  return (
    <Container className="agenda py-10">
      <PageHeader
        title={t("Appointments")}
        subtitle={
          myTz === TIME_ZONE
            ? t("Times are in Algerian time.")
            : t("Times are in {{zone}}. On-site visits stay in Algerian time.", { zone: timeZoneLabel(myTz) })
        }
      />
      <Tabs tabs={TABS} value={tab} onChange={setTab} />
      {tab === "quotes" ? (
        quotes.isLoading ? (
          <Spinner />
        ) : quotes.error ? (
          <ErrorState error={quotes.error} onRetry={quotes.refetch} />
        ) : threads.size === 0 ? (
          <EmptyState title={t("No quotes yet")} text={t("After an appointment or a visit, the seller can send a priced quote here.")} />
        ) : (
          <div className="space-y-4">
            {[...threads.values()].map((versions) => {
              const [latest, ...older] = [...versions].sort((a, b) => b.version - a.version);
              return (
                <div key={latest.thread}>
                  <QuoteCard quote={latest} booking={bookingById.get(latest.bookingId)} onChange={refetch} />
                  {older.length > 0 && (
                    <details className="ms-4 mt-2 text-sm">
                      <summary className="cursor-pointer text-gray-600">{t("Earlier versions ({{n}})", { n: older.length })}</summary>
                      <div className="space-y-2 mt-2">
                        {older.map((q) => (
                          <QuoteCard key={q._id} quote={q} booking={bookingById.get(q.bookingId)} onChange={refetch} />
                        ))}
                      </div>
                    </details>
                  )}
                </div>
              );
            })}
          </div>
        )
      ) : isLoading ? (
        <Spinner />
      ) : error ? (
        <ErrorState error={error} onRetry={refetch} />
      ) : shown.length === 0 ? (
        <EmptyState
          title={tab === "upcoming" ? t("No upcoming appointments") : t("Nothing here yet")}
          text={t("Services that take appointments show free times on their page.")}
          action={<Link className="btn-outline" to="/findservice?mode=onsite">{t("Find a local professional")}</Link>}
        />
      ) : (
        <div className="space-y-6">
          {groups.map((g) => (
            <section className="agenda-day" key={g.key}>
              <h2 className="text-sm font-semibold text-gray-600 mb-2">{dayLabel(g.list[0].start, g.tz)}</h2>
              <div className="space-y-3">
                {g.list.map((b) => (
                  <BookingRow key={b._id} b={b} myTz={myTz} onChange={refetch} hasOpenQuote={openQuote.has(b._id)} />
                ))}
              </div>
            </section>
          ))}
        </div>
      )}
    </Container>
  );
};

export default Appointments;
