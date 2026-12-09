// Settings → Availability: what the freelancer says about their time, used to plan teams.
// Every field may stay empty: empty means "not said", never "free any time". Hires already made
// on the platform are shown apart (held while a payment is pending, confirmed once paid).
import { useContext, useState } from "react";
import { toast } from "react-toastify";
import { AuthContext } from "../../../context/AuthContext.jsx";
import { Card, Field } from "../../../components/ui";
import newRequest, { getErrorMessage } from "../../../utils/newRequest";
import { t } from "../../../i18n";

const day = (d) => (d ? new Date(d).toISOString().slice(0, 10) : "");

const Availability = () => {
  const { currentUser, updateUser } = useContext(AuthContext);
  const plan = currentUser?.workPlan || {};
  const [f, setF] = useState({
    weeklyHours: plan.weeklyHours ?? "",
    earliestStart: day(plan.earliestStart),
    maxConcurrentJobs: plan.maxConcurrentJobs ?? "",
    absences: (plan.absences || []).map((a) => ({ from: day(a.from), to: day(a.to) })),
  });
  const [busy, setBusy] = useState(false);
  const set = (k) => (e) => setF((s) => ({ ...s, [k]: e.target.value }));

  const save = async (e) => {
    e.preventDefault();
    setBusy(true);
    try {
      const workPlan = {
        weeklyHours: f.weeklyHours === "" ? null : Number(f.weeklyHours),
        earliestStart: f.earliestStart || null,
        maxConcurrentJobs: f.maxConcurrentJobs === "" ? null : Number(f.maxConcurrentJobs),
        absences: f.absences.filter((a) => a.from && a.to),
      };
      const res = await newRequest.put(`/users/${currentUser._id}`, { workPlan });
      updateUser({ ...currentUser, ...res.data });
      toast.success(t("Availability saved"));
    } catch (err) {
      toast.error(getErrorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="max-w-2xl" data-testid="availability-settings">
      <h2 className="text-2xl font-semibold">{t("Availability")}</h2>
      <p className="text-sm text-gray-600 mt-1">
        {t("Clients' team plans use this to know when you can work. Leave a field empty if you prefer not to say: you will be shown as “unknown”, never as free at any time.")}
      </p>
      <form onSubmit={save}>
        <Card className="mt-5">
          <div className="grid sm:grid-cols-3 gap-x-4">
            <Field label={t("Hours a week")} hint={t("For all your work on the platform.")}>
              <input className="form-input" type="number" min="0" max="80" name="weeklyHours" value={f.weeklyHours} onChange={set("weeklyHours")} />
            </Field>
            <Field label={t("Available from")}>
              <input className="form-input" type="date" name="earliestStart" value={f.earliestStart} onChange={set("earliestStart")} />
            </Field>
            <Field label={t("Most jobs at once")}>
              <input className="form-input" type="number" min="1" max="20" name="maxConcurrentJobs" value={f.maxConcurrentJobs} onChange={set("maxConcurrentJobs")} />
            </Field>
          </div>
          <p className="font-medium text-sm mt-2">{t("Time off")}</p>
          <p className="text-xs text-gray-500 mb-2">{t("Work pauses on these days and resumes after.")}</p>
          {f.absences.map((a, i) => (
            <div key={i} className="flex flex-wrap items-center gap-2 mb-2">
              <input className="form-input !w-auto" type="date" aria-label={t("From")} value={a.from} onChange={(e) => setF((s) => ({ ...s, absences: s.absences.map((x, j) => (j === i ? { ...x, from: e.target.value } : x)) }))} />
              <span>→</span>
              <input className="form-input !w-auto" type="date" aria-label={t("To (last day away)")} min={a.from || undefined} value={a.to} onChange={(e) => setF((s) => ({ ...s, absences: s.absences.map((x, j) => (j === i ? { ...x, to: e.target.value } : x)) }))} />
              <button type="button" className="text-gray-400 hover:text-red-500 text-xl px-2" aria-label={t("Remove")} onClick={() => setF((s) => ({ ...s, absences: s.absences.filter((_, j) => j !== i) }))}>
                ×
              </button>
            </div>
          ))}
          {f.absences.length < 20 && (
            <button type="button" className="text-sm text-[#1F4B3F] font-medium" onClick={() => setF((s) => ({ ...s, absences: [...s.absences, { from: "", to: "" }] }))}>
              {t("+ Add time off")}
            </button>
          )}
        </Card>
        <p className="text-xs text-gray-500 mt-3">
          {t("Hiring checks these limits: a client can't book more hours a week than you have free, or more jobs than you take at once. A pending payment holds the time until its reservation ends; once paid it is confirmed.")}
        </p>
        <button className="btn-primary mt-4" disabled={busy}>
          {busy ? t("Saving…") : t("Save")}
        </button>
      </form>
    </div>
  );
};

export default Availability;
