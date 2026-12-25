// Directory of independent supervisors a client can hire to manage a project.
import { useState } from "react";
import PropTypes from "prop-types";
import { Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { Card, Container, EmptyState, ErrorState, PageHeader, Spinner } from "../../components/ui";
import { CATEGORIES, WILAYAS } from "../../constants/catalog";
import newRequest from "../../utils/newRequest";
import { avatar, userName } from "../../utils/format";
import { countryLabel } from "../../constants/countries";
import { t } from "../../i18n";

export const TrackRecord = ({ stats }) => (
  <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-gray-600">
    <span>{stats.rating ? `★ ${stats.rating} (${stats.ratingCount})` : t("No reviews yet")}</span>
    <span>{stats.projectsSupervised} {t("project")}{stats.projectsSupervised === 1 ? "" : "s"} {t("supervised")}</span>
    {stats.completionRate !== null && <span>{stats.completionRate}{t("% completed")}</span>}
    {stats.disputes > 0 && <span>{stats.disputes} {t("dispute")}{stats.disputes > 1 ? "s" : ""}</span>}
    {stats.reports > 0 && <span>{stats.reports} {t("status reports")}</span>}
  </div>
);
TrackRecord.propTypes = { stats: PropTypes.object.isRequired };

/** Shown when our team checked a qualification backing the supervisor profile (not self-declared). */
export const VerifiedQualification = ({ className = "" }) => (
  <span className={`inline-flex items-center gap-1 text-xs font-medium text-fs-brand bg-green-50 border border-green-200 rounded-full px-2 py-0.5 ${className}`} data-testid="verified-qualification">
    ✓ {t("Verified qualification")}
  </span>
);
VerifiedQualification.propTypes = { className: PropTypes.string };

const FindSupervisor = () => {
  const [category, setCategory] = useState("");
  const [wilaya, setWilaya] = useState("");
  const [q, setQ] = useState("");
  const [verified, setVerified] = useState(false);
  const { data, isLoading, error } = useQuery({
    queryKey: ["supervisors", category, wilaya, q, verified],
    queryFn: async () =>
      (
        await newRequest.get("/supervisors", {
          params: { category: category || undefined, wilaya: wilaya || undefined, q: q || undefined, verified: verified ? "true" : undefined },
        })
      ).data,
  });
  return (
    <Container className="py-10">
      <PageHeader
        title={t("Find a supervisor")}
        subtitle={t("An independent, experienced professional you hire to plan your project, coordinate the freelancers, review their work and report to you. You keep every decision and every payment.")}
      />
      <div className="flex flex-wrap gap-3 mb-6">
        <input aria-label={t("Search skills or names")} className="input !w-64" placeholder={t("Search skills or names")} value={q} onChange={(e) => setQ(e.target.value)} />
        <select aria-label={t("Category")} className="input !w-auto" value={category} onChange={(e) => setCategory(e.target.value)}>
          <option value="">{t("All categories")}</option>
          {Object.keys(CATEGORIES).map((c) => (
            <option key={c} value={c}>{t(c)}</option>
          ))}
        </select>
        <select aria-label={t("Wilaya")} className="input !w-auto" value={wilaya} onChange={(e) => setWilaya(e.target.value)}>
          <option value="">{t("All wilayas")}</option>
          {WILAYAS.map((w) => (
            <option key={w} value={w}>{t(w)}</option>
          ))}
        </select>
        <label className="flex items-center gap-2 text-sm cursor-pointer">
          <input type="checkbox" className="accent-fs-brand" checked={verified} onChange={(e) => setVerified(e.target.checked)} />
          {t("Verified qualification only")}
        </label>
      </div>
      {isLoading ? (
        <Spinner />
      ) : error ? (
        <ErrorState error={error} />
      ) : !data.length ? (
        <EmptyState title={t("No supervisors match")} text={t("Try another category, or post your project with a supervisor seat: experienced supervisors can apply.")} />
      ) : (
        <div className="grid md:grid-cols-2 gap-4">
          {data.map((s) => (
            <Link key={s._id} to={`/supervisors/${s._id}`} data-testid="supervisor-card">
              <Card className="h-full hover:border-fs-brand">
                <div className="flex gap-4">
                  <img src={avatar(s)} alt="" className="w-14 h-14 rounded-full object-cover" />
                  <div className="flex-1">
                    <p className="font-semibold flex flex-wrap items-center gap-2">
                      <bdi>{userName(s)}</bdi>
                      {s.verified && <VerifiedQualification />}
                    </p>
                    <p dir="auto" className="text-sm text-[#222]">{s.supervisorProfile.headline}</p>
                    <p className="text-xs text-gray-500 mt-1">
                      {s.supervisorProfile.yearsExperience} {t("years · fee")} {s.supervisorProfile.minFeePercent}–{s.supervisorProfile.maxFeePercent}% ·{" "}
                      {([s.city, s.state].filter(Boolean).length ? [s.city, s.state].filter(Boolean).map((x) => t(x)) : [countryLabel(s.countryCode || s.country)]).filter(Boolean).join(", ")}
                      {!s.supervisorProfile.available && t(" · not available now")}
                    </p>
                    <div className="mt-2">
                      <TrackRecord stats={s.stats} />
                    </div>
                    <div className="flex flex-wrap gap-1 mt-2">
                      {s.supervisorProfile.categories.map((c) => (
                        <span key={c} className="text-xs bg-gray-100 rounded-full px-2 py-0.5">
                          {t(c)}
                        </span>
                      ))}
                    </div>
                  </div>
                </div>
              </Card>
            </Link>
          ))}
        </div>
      )}
    </Container>
  );
};

export default FindSupervisor;
