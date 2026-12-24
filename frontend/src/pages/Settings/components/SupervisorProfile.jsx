// Settings → Supervisor profile: offer to supervise clients' projects as an independent intermediary.
import { useContext, useState } from "react";
import { Link } from "react-router-dom";
import { toast } from "react-toastify";
import { AuthContext } from "../../../context/AuthContext.jsx";
import { Card, Field } from "../../../components/ui";
import { CATEGORIES } from "../../../constants/catalog";
import newRequest, { getErrorMessage } from "../../../utils/newRequest";
import useDraft from "../../../hooks/useDraft";
import DraftNotice from "../../../components/DraftNotice.jsx";
import { t } from "../../../i18n";

const split = (s) => s.split(",").map((x) => x.trim()).filter(Boolean);

const SupervisorProfile = () => {
  const { currentUser, refreshUser } = useContext(AuthContext);
  // read once: the account refreshed later must not replace what is being typed
  const [f, setF, unsent] = useDraft("supervisor", () => {
    const p = currentUser?.supervisorProfile || {};
    return {
      enabled: !!p.enabled,
      headline: p.headline || "",
      bio: p.bio || "",
      categories: p.categories || [],
      skills: (p.skills || []).join(", "),
      yearsExperience: p.yearsExperience ?? 2,
      minFeePercent: p.minFeePercent ?? 5,
      maxFeePercent: p.maxFeePercent ?? 15,
      languages: (p.languages || []).join(", "),
      certifications: (p.certifications || []).join(", "),
      available: p.available ?? true,
    };
  }, { saved: true });
  const [busy, setBusy] = useState(false);

  if (!currentUser) return null;
  const set = (k) => (e) => setF({ ...f, [k]: e.target.type === "checkbox" ? e.target.checked : e.target.value });
  const save = async (enabled) => {
    setBusy(true);
    try {
      await newRequest.put("/supervisors/me", {
        ...f,
        enabled,
        skills: split(f.skills),
        languages: split(f.languages),
        certifications: split(f.certifications),
        yearsExperience: Number(f.yearsExperience),
        minFeePercent: Number(f.minFeePercent),
        maxFeePercent: Number(f.maxFeePercent),
      });
      toast.success(enabled ? t("Your supervisor profile is published") : t("Supervisor profile saved (not listed)"));
      if (refreshUser) await refreshUser();
      unsent.load({ ...f, enabled });
    } catch (err) {
      toast.error(getErrorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="max-w-2xl">
      <h2 className="text-2xl font-semibold mb-2">{t("Supervisor profile")}</h2>
      <p className="text-sm text-gray-600 mb-6">
        {t("Clients can hire an independent, experienced supervisor to plan their project, coordinate the freelancers, review deliveries and report on progress. The client sets the fee as a percentage of the budget. As a supervisor you advise; the client decides and only the client pays or releases money.")}
      </p>
      {!currentUser.isSeller && (
        <Card className="mb-6 !bg-yellow-50 !border-yellow-200">
          <p className="text-sm">
            {t("Supervisors are paid like freelancers.")} <Link to="/become-seller" className="underline">{t("Become a freelancer")}</Link> {t("first.")}
          </p>
        </Card>
      )}
      {f.enabled && (
        <p className="text-sm text-green-800 mb-4">
          {t("✓ Listed in the")} <Link to={`/supervisors/${currentUser._id}`} className="underline">{t("supervisor directory")}</Link>.
        </p>
      )}
      <DraftNotice draft={unsent} />
      <Field label={t("Headline")} hint={t("One line clients see first, e.g. “PMP-certified manager for e-commerce builds”.")}>
        <input className="input" value={f.headline} onChange={set("headline")} name="headline" />
      </Field>
      <Field label={t("How you supervise")}>
        <textarea className="input" rows={4} value={f.bio} onChange={set("bio")} />
      </Field>
      <Field label={t("Categories you can supervise")}>
        <div className="flex flex-wrap gap-2">
          {Object.keys(CATEGORIES).map((c) => (
            <label key={c} className={`px-3 py-1.5 rounded-full border text-sm cursor-pointer ${f.categories.includes(c) ? "border-fs-brand bg-green-50" : ""}`}>
              <input
                type="checkbox"
                className="hidden"
                checked={f.categories.includes(c)}
                onChange={(e) => setF({ ...f, categories: e.target.checked ? [...f.categories, c] : f.categories.filter((x) => x !== c) })}
              />
              {c}
            </label>
          ))}
        </div>
      </Field>
      <div className="grid sm:grid-cols-3 gap-3">
        <Field label={t("Years managing projects")} hint={t("At least 2")}>
          <input className="input" type="number" min="0" max="60" value={f.yearsExperience} onChange={set("yearsExperience")} name="years" />
        </Field>
        <Field label={t("Minimum fee (%)")}>
          <input className="input" type="number" min="1" max="30" value={f.minFeePercent} onChange={set("minFeePercent")} />
        </Field>
        <Field label={t("Maximum fee (%)")}>
          <input className="input" type="number" min="1" max="30" value={f.maxFeePercent} onChange={set("maxFeePercent")} />
        </Field>
      </div>
      <Field label={t("Skills")} hint={t("Comma separated, e.g. Scrum, budgeting, QA")}>
        <input className="input" value={f.skills} onChange={set("skills")} />
      </Field>
      <Field label={t("Languages")} hint={t("e.g. Arabic, French, Darija, English")}>
        <input className="input" value={f.languages} onChange={set("languages")} />
      </Field>
      <Field
        label={t("Certifications (optional)")}
        hint={t("Shown as declared. To get “Verified qualification”, add the certificate under Credentials and tick “It backs my supervisor profile”.")}
      >
        <input className="input" value={f.certifications} onChange={set("certifications")} />
      </Field>
      <label className="flex items-center gap-2 text-sm mb-6">
        <input type="checkbox" checked={f.available} onChange={set("available")} /> {t("Available for new projects")}
      </label>
      <div className="flex gap-3">
        <button className="btn-primary" disabled={busy} onClick={() => save(true)}>
          {f.enabled ? t("Save") : t("Publish my supervisor profile")}
        </button>
        {f.enabled && (
          <button className="btn-outline" disabled={busy} onClick={() => save(false)}>
            {t("Unpublish")}
          </button>
        )}
      </div>
    </div>
  );
};

export default SupervisorProfile;
