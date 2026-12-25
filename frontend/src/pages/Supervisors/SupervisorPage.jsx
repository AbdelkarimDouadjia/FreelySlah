// A supervisor's public page: offer, track record, clients' reviews, and an invite for clients.
import { useContext, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { toast } from "react-toastify";
import { AuthContext } from "../../context/AuthContext.jsx";
import { BackLink, Card, Container, Spinner, Stars } from "../../components/ui";
import newRequest, { getErrorMessage } from "../../utils/newRequest";
import { avatar, formatDate, userName } from "../../utils/format";
import { countryLabel } from "../../constants/countries";
import { TrackRecord, VerifiedQualification } from "./FindSupervisor.jsx";
import { t } from "../../i18n";
import PageError from "../../components/PageError.jsx";

const Invite = ({ supervisorId }) => {
  const { currentUser } = useContext(AuthContext);
  const [projectId, setProjectId] = useState("");
  const [busy, setBusy] = useState(false);
  const mine = useQuery({
    queryKey: ["my-projects-for-supervisor"],
    queryFn: async () => (await newRequest.get("/projects", { params: { userId: currentUser._id, limit: 100 } })).data,
    enabled: !!currentUser,
  });
  if (!currentUser || currentUser._id === supervisorId) return null;
  const list = (mine.data?.projects || mine.data || []).filter(
    (p) => p.supervisor?.enabled && !p.supervisor.userId && ["open", "in_progress"].includes(p.status)
  );
  const invite = async () => {
    setBusy(true);
    try {
      await newRequest.post(`/supervisors/${supervisorId}/invite`, { projectId });
      toast.success(t("Invitation sent. They can now apply as your project's supervisor."));
    } catch (err) {
      toast.error(getErrorMessage(err));
    } finally {
      setBusy(false);
    }
  };
  return (
    <Card>
      <p className="font-medium mb-2">{t("Invite to supervise your project")}</p>
      {list.length ? (
        <div className="flex gap-2">
          <select className="input flex-1" value={projectId} onChange={(e) => setProjectId(e.target.value)} name="invite-project">
            <option value="">{t("Choose a project")}</option>
            {list.map((p) => (
              <option key={p._id} value={p._id}>
                {p.title} ({p.supervisor.feePercent}%)
              </option>
            ))}
          </select>
          <button className="btn-primary" disabled={busy || !projectId} onClick={invite}>
            {t("Invite")}
          </button>
        </div>
      ) : (
        <p className="text-sm text-gray-600">
          {t("None of your open projects has a free supervisor seat. Turn on “Hire a supervisor” when you")} <Link to="/createproject" className="underline">{t("post")}</Link> {t("or edit a project.")}
        </p>
      )}
    </Card>
  );
};
Invite.propTypes = { supervisorId: (p, n) => (typeof p[n] === "string" ? null : new Error("supervisorId")) };

const SupervisorPage = () => {
  const { id } = useParams();
  const { data: s, isLoading, error } = useQuery({
    queryKey: ["supervisor", id],
    queryFn: async () => (await newRequest.get(`/supervisors/${id}`)).data,
  });
  if (isLoading) return <Spinner full />;
  if (error) return <PageError error={error} />;
  const p = s.supervisorProfile;
  return (
    <Container className="py-10">
      <BackLink to="/supervisors">{t("Supervisors")}</BackLink>
      <div className="grid lg:grid-cols-3 gap-8">
        <div className="lg:col-span-2 space-y-6">
          <Card>
            <div className="flex gap-4">
              <img src={avatar(s)} alt="" className="w-20 h-20 rounded-full object-cover" />
              <div>
                <h1 className="text-2xl font-semibold"><bdi>{userName(s)}</bdi></h1>
                <p dir="auto" className="text-[#222]">{p.headline}</p>
                <p className="text-sm text-gray-500 mt-1">
                  {p.yearsExperience} {t("years managing projects · fee")} {p.minFeePercent}–{p.maxFeePercent}{t("% of the budget ·")}{" "}
                  {([s.city, s.state].filter(Boolean).length ? [s.city, s.state].filter(Boolean).map((x) => t(x)) : [countryLabel(s.countryCode || s.country)]).filter(Boolean).join(", ")}
                </p>
                <div className="mt-2">
                  <TrackRecord stats={s.stats} />
                </div>
              </div>
            </div>
            {p.bio && <p className="mt-4 whitespace-pre-line text-sm">{p.bio}</p>}
            <dl className="grid sm:grid-cols-2 gap-3 mt-4 text-sm">
              <div>
                <dt className="text-gray-500">{t("Categories")}</dt>
                <dd>{p.categories.map((c) => t(c)).join(", ")}</dd>
              </div>
              {p.skills.length > 0 && (
                <div>
                  <dt className="text-gray-500">{t("Skills")}</dt>
                  <dd>{p.skills.join(", ")}</dd>
                </div>
              )}
              {p.languages.length > 0 && (
                <div>
                  <dt className="text-gray-500">{t("Languages")}</dt>
                  <dd>{p.languages.join(", ")}</dd>
                </div>
              )}
              {p.certifications.length > 0 && (
                <div>
                  <dt className="text-gray-500">{t("Certifications (declared, not checked)")}</dt>
                  <dd>{p.certifications.join(", ")}</dd>
                </div>
              )}
            </dl>
            {s.supervisorQualifications?.length > 0 && (
              <div className="mt-5" data-testid="qualifications">
                <h3 className="text-sm font-semibold mb-2 flex items-center gap-2">
                  {t("Qualifications checked by FreelySlah")}
                  {s.verified && <VerifiedQualification />}
                </h3>
                <ul className="text-sm space-y-1">
                  {s.supervisorQualifications.map((q) => {
                    const expired = q.validUntil && new Date(q.validUntil) <= new Date();
                    return (
                      <li key={q.credentialId} className={expired ? "text-gray-400" : ""}>
                        {q.title} · {q.issuer}
                        {q.year ? ` · ${q.year}` : ""}
                        {q.validUntil && ` · ${expired ? t("expired") : t("valid until")} ${formatDate(q.validUntil)}`}
                        <span className="text-xs text-gray-500"> ({t("verified")} {formatDate(q.verifiedAt)})</span>
                      </li>
                    );
                  })}
                </ul>
                <p className="text-xs text-gray-500 mt-2">
                  {t("Our team checked the document or asked the issuer. Experience and other certifications are what the supervisor declares.")}
                </p>
              </div>
            )}
          </Card>
          <Card>
            <h2 className="font-semibold mb-3">{t("What clients say about their supervision")}</h2>
            {s.reviews.length ? (
              <ul className="space-y-4">
                {s.reviews.map((r) => (
                  <li key={r._id} className="border-b pb-3 last:border-0">
                    <div className="flex items-center gap-2">
                      <Stars value={r.star} />
                      <span className="text-xs text-gray-500">
                        <bdi>{userName(r.client)}</bdi> · {formatDate(r.createdAt)}
                      </span>
                    </div>
                    <p dir="auto" className="text-sm mt-1">{r.desc}</p>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-sm text-gray-500">{t("No reviews yet.")}</p>
            )}
          </Card>
        </div>
        <aside className="space-y-4">
          <Invite supervisorId={s._id} />
          <Card>
            <p className="font-medium mb-2">{t("How supervision works")}</p>
            <ul className="text-sm text-gray-600 list-disc ms-4 space-y-1">
              <li>{t("You set the fee as a percentage of your budget; it is paid into escrow like any hire.")}</li>
              <li>{t("The supervisor plans tasks, reviews deliveries and sends status reports.")}</li>
              <li>{t("They advise; you decide. Only you accept work and release payments.")}</li>
              <li>{t("Any earlier ties with your freelancers are shown to you, and must be declared.")}</li>
            </ul>
          </Card>
          <Link to={`/profile/${s._id}`} className="btn-outline w-full text-center block">
            {t("Freelancer profile")}
          </Link>
        </aside>
      </div>
    </Container>
  );
};

export default SupervisorPage;
