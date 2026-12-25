import { useState } from "react";
import PropTypes from "prop-types";
import { Link } from "react-router-dom";
import { toast } from "react-toastify";
import { Card } from "./ui";
import { useAuth } from "../context/AuthContext.jsx";
import newRequest, { getErrorMessage } from "../utils/newRequest";
import { TIME_ZONE, timeZoneLabel } from "../utils/algiersTime";
import { t, N_ } from "../i18n";

// 0 = Sunday; the Algerian working week runs Sunday to Thursday
const WEEKDAYS = [N_("Sun"), N_("Mon"), N_("Tue"), N_("Wed"), N_("Thu"), N_("Fri"), N_("Sat")];

/** The seller's appointment settings for one service (in the seller's time zone, or Algerian time for on-site). */
export default function BookingSettings({ gig, onSaved }) {
  const { currentUser } = useAuth();
  const sellerTz = gig.serviceMode === "onsite" ? TIME_ZONE : (currentUser?.timezone || TIME_ZONE);
  const b = gig.booking || {};
  const [form, setForm] = useState({
    enabled: !!b.enabled,
    days: b.days || [0, 1, 2, 3, 4],
    from: b.from || "09:00",
    to: b.to || "17:00",
    slotMinutes: b.slotMinutes || 60,
    leadHours: b.leadHours ?? 12,
    horizonDays: b.horizonDays || 30,
  });
  const [busy, setBusy] = useState(false);
  const set = (k) => (e) => setForm({ ...form, [k]: e.target.type === "checkbox" ? e.target.checked : e.target.value });
  const toggleDay = (d) => setForm({ ...form, days: form.days.includes(d) ? form.days.filter((x) => x !== d) : [...form.days, d] });

  const save = async () => {
    setBusy(true);
    try {
      await newRequest.put(`/gigs/${gig._id}`, { booking: form });
      toast.success(t("Appointment settings saved."));
      onSaved?.();
    } catch (err) {
      toast.error(getErrorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card data-testid="booking-settings">
      <label className="flex items-center gap-2 font-semibold">
        <input type="checkbox" checked={form.enabled} onChange={set("enabled")} />
        {t("Clients can book appointments")}
      </label>
      {form.enabled && (
        <div className="mt-3 space-y-3 text-sm">
          <div className="flex flex-wrap gap-1.5">
            {WEEKDAYS.map((d, i) => (
              <button
                key={d}
                type="button"
                onClick={() => toggleDay(i)}
                className={`px-2 py-1 rounded border text-xs ${form.days.includes(i) ? "bg-[#222] text-white border-[#222]" : "border-[#E9E9E9]"}`}
              >
                {t(d)}
              </button>
            ))}
          </div>
          <div className="grid grid-cols-2 gap-2">
            <label>
              {t("From")}
              <input className="input" type="time" value={form.from} onChange={set("from")} />
            </label>
            <label>
              {t("To")}
              <input className="input" type="time" value={form.to} onChange={set("to")} />
            </label>
            <label>
              {t("Slot (minutes)")}
              <input className="input" type="number" min={15} max={480} step={15} value={form.slotMinutes} onChange={set("slotMinutes")} />
            </label>
            <label>
              {t("Notice (hours)")}
              <input className="input" type="number" min={0} max={168} value={form.leadHours} onChange={set("leadHours")} />
            </label>
            <label className="col-span-2">
              {t("Bookable up to (days ahead)")}
              <input className="input" type="number" min={1} max={90} value={form.horizonDays} onChange={set("horizonDays")} />
            </label>
          </div>
          <p className="text-xs text-gray-500">
            {sellerTz === TIME_ZONE
              ? t("Algerian time. Days you mark as absent in your availability are never offered.")
              : t("Your time zone ({{zone}}). Days you mark as absent in your availability are never offered.", { zone: timeZoneLabel(sellerTz) })}
            {gig.serviceMode !== "onsite" && (
              <>
                {" "}
                <Link className="underline text-fs-brand" to="/settings">{t("Change time zone")}</Link>
              </>
            )}
          </p>
        </div>
      )}
      <button className="btn-outline w-full mt-3" disabled={busy} onClick={save}>
        {t("Save appointment settings")}
      </button>
    </Card>
  );
}

BookingSettings.propTypes = { gig: PropTypes.object.isRequired, onSaved: PropTypes.func };
