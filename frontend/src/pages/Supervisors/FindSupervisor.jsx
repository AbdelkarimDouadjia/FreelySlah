// Directory of independent supervisors a client can hire to manage a project.
import { useState } from "react";
import PropTypes from "prop-types";
import { Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { Card, Container, EmptyState, ErrorState, PageHeader, Spinner } from "../../components/ui";
import { CATEGORIES, WILAYAS } from "../../constants/catalog";
import newRequest from "../../utils/newRequest";
import { avatar, userName } from "../../utils/format";

export const TrackRecord = ({ stats }) => (
  <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-gray-600">
    <span>{stats.rating ? `★ ${stats.rating} (${stats.ratingCount})` : "No reviews yet"}</span>
    <span>{stats.projectsSupervised} project{stats.projectsSupervised === 1 ? "" : "s"} supervised</span>
    {stats.completionRate !== null && <span>{stats.completionRate}% completed</span>}
    {stats.disputes > 0 && <span>{stats.disputes} dispute{stats.disputes > 1 ? "s" : ""}</span>}
    {stats.reports > 0 && <span>{stats.reports} status reports</span>}
  </div>
);
TrackRecord.propTypes = { stats: PropTypes.object.isRequired };

const FindSupervisor = () => {
  const [category, setCategory] = useState("");
  const [wilaya, setWilaya] = useState("");
  const [q, setQ] = useState("");
  const { data, isLoading, error } = useQuery({
    queryKey: ["supervisors", category, wilaya, q],
    queryFn: async () => (await newRequest.get("/supervisors", { params: { category: category || undefined, wilaya: wilaya || undefined, q: q || undefined } })).data,
  });
  return (
    <Container className="py-10">
      <PageHeader
        title="Find a supervisor"
        subtitle="An independent, experienced professional you hire to plan your project, coordinate the freelancers, review their work and report to you. You keep every decision and every payment."
      />
      <div className="flex flex-wrap gap-3 mb-6">
        <input className="input !w-64" placeholder="Search skills or names" value={q} onChange={(e) => setQ(e.target.value)} />
        <select className="input !w-auto" value={category} onChange={(e) => setCategory(e.target.value)}>
          <option value="">All categories</option>
          {Object.keys(CATEGORIES).map((c) => (
            <option key={c}>{c}</option>
          ))}
        </select>
        <select className="input !w-auto" value={wilaya} onChange={(e) => setWilaya(e.target.value)}>
          <option value="">All wilayas</option>
          {WILAYAS.map((w) => (
            <option key={w}>{w}</option>
          ))}
        </select>
      </div>
      {isLoading ? (
        <Spinner />
      ) : error ? (
        <ErrorState error={error} />
      ) : !data.length ? (
        <EmptyState title="No supervisors match" text="Try another category, or post your project with a supervisor seat: experienced supervisors can apply." />
      ) : (
        <div className="grid md:grid-cols-2 gap-4">
          {data.map((s) => (
            <Link key={s._id} to={`/supervisors/${s._id}`} data-testid="supervisor-card">
              <Card className="h-full hover:border-[#5BBB7B]">
                <div className="flex gap-4">
                  <img src={avatar(s)} alt="" className="w-14 h-14 rounded-full object-cover" />
                  <div className="flex-1">
                    <p className="font-semibold">{userName(s)}</p>
                    <p className="text-sm text-[#222]">{s.supervisorProfile.headline}</p>
                    <p className="text-xs text-gray-500 mt-1">
                      {s.supervisorProfile.yearsExperience} years · fee {s.supervisorProfile.minFeePercent}–{s.supervisorProfile.maxFeePercent}% ·{" "}
                      {[s.city, s.state].filter(Boolean).join(", ") || s.country}
                      {!s.supervisorProfile.available && " · not available now"}
                    </p>
                    <div className="mt-2">
                      <TrackRecord stats={s.stats} />
                    </div>
                    <div className="flex flex-wrap gap-1 mt-2">
                      {s.supervisorProfile.categories.map((c) => (
                        <span key={c} className="text-xs bg-gray-100 rounded-full px-2 py-0.5">
                          {c}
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
