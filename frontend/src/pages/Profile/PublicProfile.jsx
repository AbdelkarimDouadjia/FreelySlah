import { FiCheckCircle } from "react-icons/fi";
import "../../components/cards/commerce.css";
import ReportButton from "../../components/ReportButton.jsx";
import ShareButton from "../../components/ShareButton.jsx";
import { useContext } from "react";
import { Link, useParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { AuthContext } from "../../context/AuthContext.jsx";
import GigCard from "../../components/cards/GigCard.jsx";
import ProductCard from "../../components/cards/ProductCard.jsx";
import ReviewsList from "../../components/ReviewsList.jsx";
import { Card, Container, ErrorState, Spinner, Stars } from "../../components/ui";
import useList from "../../hooks/useList";
import newRequest from "../../utils/newRequest";
import { avatar, formatDate, formatDZD, rating, timeAgo, userName } from "../../utils/format";
import { t } from "../../i18n";

const Section = ({ title, children }) => (
  <Card>
    <h2 className="font-semibold mb-4">{title}</h2>
    {children}
  </Card>
);
Section.propTypes = {};

const PublicProfile = () => {
  const { id } = useParams();
  const { currentUser } = useContext(AuthContext);
  const { data: u, isLoading, error } = useQuery({
    queryKey: ["user", id],
    queryFn: async () => (await newRequest.get(`/users/${id}`)).data,
  });
  const gigs = useList("gigs", "/gigs", { userId: id, limit: 6 });
  const products = useList("products", "/products", { userId: id, limit: 6 });

  if (isLoading) return <Spinner full />;
  if (error) return <Container className="profile-folio py-10"><ErrorState error={error} /></Container>;

  const profile = u.userProfile?.[0] || {};
  const skills = (profile.userSkills || []).map((s) => s.skill).filter(Boolean);
  const me = currentUser?._id === u._id;

  return (
    <Container className="profile-folio py-10">
      <div className="grid lg:grid-cols-3 gap-8">
        <aside className="space-y-6">
          <Card className="folio-person">
            <div className="relative w-28 h-28">
              <img src={avatar(u)} alt="" className="w-28 h-28 talent-picture" />
              {u.isOnline && <span className="absolute bottom-2 end-2 w-4 h-4 bg-green-500 border-2 border-white rounded-full" />}
            </div>
            <h1 dir="auto" className="text-2xl font-semibold mt-4">{userName(u)}</h1>
            <ShareButton title={userName(u)} className="mt-2 me-3" />
            <ReportButton targetType="user" targetId={id} ownerId={id} className="mt-1" />
            <p className="text-gray-500">{u.profileTitle || u.userOccupation || (u.isSeller ? t("Freelancer") : t("Client"))}</p>
            <div className="mt-2">
              {u.ratingCount ? <Stars value={rating(u.ratingSum, u.ratingCount)} count={u.ratingCount} /> : <span className="text-sm text-gray-500">{t("No reviews yet")}</span>}
            </div>
            <dl className="text-sm text-start grid grid-cols-2 gap-2 mt-6 border-t pt-4">
              <dt className="text-gray-500">{t("Location")}</dt>
              <dd className="text-end">{[u.city, u.country].filter(Boolean).map(name => t(name)).join(", ") || "—"}</dd>
              <dt className="text-gray-500">{t("Member since")}</dt>
              <dd className="text-end">{formatDate(u.createdAt, { year: "numeric", month: "short" })}</dd>
              {!u.isOnline && u.lastSeenAt && (
                <>
                  <dt className="text-gray-500">{t("Last seen")}</dt>
                  <dd className="text-end">{timeAgo(u.lastSeenAt)}</dd>
                </>
              )}
              {u.hourlyRateFrom ? (
                <>
                  <dt className="text-gray-500">{t("Hourly rate")}</dt>
                  <dd className="text-end"><bdi>
                    {formatDZD(u.hourlyRateFrom)}
                    {u.hourlyRateTo ? ` – ${formatDZD(u.hourlyRateTo)}` : ""}
                  </bdi></dd>
                </>
              ) : null}
              {u.availability && (
                <>
                  <dt className="text-gray-500">{t("Availability")}</dt>
                  <dd className="text-end">{t(u.availability)}</dd>
                </>
              )}
              {u.isIdVerified && (
                <>
                  <dt className="text-gray-500">{t("Identity")}</dt>
                  <dd className="text-end text-emerald-900">{t("Verified ✓")}</dd>
                </>
              )}
            </dl>
            {me ? (
              <Link to="/settings/profile" className="btn-outline w-full mt-5">{t("Edit profile")}</Link>
            ) : (
              <Link to={currentUser ? `/message?to=${u._id}` : "/login"} className="btn-primary w-full mt-5">
                {t("Contact")}
              </Link>
            )}
            {u.userStore?.storeName && (
              <Link to={`/store/${u._id}`} className="block text-sm text-fs-brand underline mt-3">
                {t("Visit")} {u.userStore.storeName}
              </Link>
            )}
          </Card>
          {profile.userLanguages?.length > 0 && (
            <Section title={t("Languages")}>
              <ul className="text-sm space-y-1">
                {profile.userLanguages.map((l, i) => (
                  <li key={i} className="flex justify-between">
                    <span>{t(l.language)}</span>
                    <span className="text-gray-500">{l.proficiency === "Native" ? t("Native language") : t(l.proficiency)}</span>
                  </li>
                ))}
              </ul>
            </Section>
          )}
          {u.credentials?.length > 0 && (
            <Section title={t("Verified credentials")}>
              <ul className="space-y-2 text-sm" data-testid="profile-credentials">
                {u.credentials.map((c) => (
                  <li key={c._id}>
                    <span className="text-[#0E6F4E]"><FiCheckCircle className="inline" aria-hidden="true" /></span> <b dir="auto">{c.title}</b>
                    <span className="block text-xs text-gray-500">
                      {c.issuer}
                      {c.year ? ` · ${c.year}` : ""}
                      {c.trades?.length ? ` · ${c.trades.map((x) => t(x)).join(", ")}` : ""}
                    </span>
                  </li>
                ))}
              </ul>
              <p className="text-xs text-gray-400 mt-3">{t("Checked by a FreelySlah admin against the document provided.")}</p>
            </Section>
          )}
          {skills.length > 0 && (
            <Section title={t("Skills")}>
              <div className="flex flex-wrap gap-2">
                {skills.map((s) => (
                  <span key={s} className="catalogue-skill">{s}</span>
                ))}
              </div>
            </Section>
          )}
        </aside>
        <div className="lg:col-span-2 space-y-6">
          {u.desc && (
            <Section title={t("About")}>
              <p dir="auto" className="text-sm text-[#444] whitespace-pre-line leading-relaxed">{u.desc}</p>
            </Section>
          )}
          {gigs.items.length > 0 && (
            <div>
              <h2 className="text-xl font-semibold mb-4">{t("Services")}</h2>
              <div className="grid sm:grid-cols-2 gap-5">
                {gigs.items.map((g) => (
                  <GigCard key={g._id} gig={g} />
                ))}
              </div>
            </div>
          )}
          {products.items.length > 0 && (
            <div>
              <h2 className="text-xl font-semibold mb-4">{t("Products")}</h2>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-5">
                {products.items.map((p) => (
                  <ProductCard key={p._id} product={p} />
                ))}
              </div>
            </div>
          )}
          {profile.userProjects?.length > 0 && (
            <Section title={t("Portfolio")}>
              <ul className="grid sm:grid-cols-2 gap-5">
                {profile.userProjects.map((p, i) => (
                  <li key={p._id || i}>
                    {(p.coverImage || p.images?.[0]) && <img src={p.coverImage || p.images[0]} alt="" loading="lazy" className="w-full aspect-[4/3] object-cover rounded-xl mb-3" />}
                    <p className="font-medium" dir="auto">{p.title}</p>
                    {p.description && <p className="text-sm text-[#444] mt-1 whitespace-pre-line" dir="auto">{p.description}</p>}
                  </li>
                ))}
              </ul>
            </Section>
          )}
          {profile.workExperience?.length > 0 && (
            <Section title={t("Work experience")}>
              <ul className="space-y-4">
                {profile.workExperience.map((w, i) => (
                  <li key={i}>
                    <p className="font-medium">{w.title} {w.company && <span className="text-gray-500">· {w.company}</span>}</p>
                    <p className="text-xs text-gray-500">{[w.startYear, w.endYear].filter(Boolean).join(" – ")}</p>
                    {w.description && <p dir="auto" className="text-sm text-[#444] mt-1">{w.description}</p>}
                  </li>
                ))}
              </ul>
            </Section>
          )}
          {profile.userEducation?.length > 0 && (
            <Section title={t("Education")}>
              <ul className="space-y-4">
                {profile.userEducation.map((e, i) => (
                  <li key={i}>
                    <p className="font-medium">{e.school}</p>
                    <p className="text-sm text-gray-500">{[e.degree, e.fieldOfStudy].filter(Boolean).join(", ")}</p>
                    <p className="text-xs text-gray-500">{[e.startYear, e.endYear].filter(Boolean).join(" – ")}</p>
                  </li>
                ))}
              </ul>
            </Section>
          )}
          {u.isSeller && (
            <Card>
              <ReviewsList sellerId={u._id} />
            </Card>
          )}
        </div>
      </div>
    </Container>
  );
};

export default PublicProfile;
