// One trade, everywhere or in one wilaya: /services/plumbing, /services/plumbing/oran.
import "./categories.css";
import { Link, useNavigate, useParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import PropTypes from "prop-types";
import { FiArrowRight, FiCheckCircle, FiMapPin } from "react-icons/fi";
import NotFound from "../NotFound/NotFound.jsx";
import CategoryIcon from "../../components/CategoryIcon.jsx";
import GigCard from "../../components/cards/GigCard.jsx";
import TalentCard from "../../components/cards/TalentCard.jsx";
import { Container, ErrorState } from "../../components/ui";
import useList from "../../hooks/useList";
import newRequest from "../../utils/newRequest";
import { formatDZD } from "../../utils/format";
import { CATEGORIES, CREDENTIAL_ADVISED, fromSlug, slugify, WILAYAS } from "../../constants/catalog";
import { t, N_ } from "../../i18n";

const PROMISES = [N_("Prices are shown before you order."), N_("Your payment is held until you approve the work."), N_("Reviews come only from completed orders.")];

/** Low, middle and high of the published starting prices, drawn to scale. */
const PriceGuide = ({ guide, place }) => {
  if (!guide?.prices) return null;
  const { low, median, high, from } = guide.prices;
  const at = high > low ? ((median - low) / (high - low)) * 100 : 50;
  return (
    <section className="price-guide" aria-label={t("Price guide")}>
      <h2>{t("What it costs")}</h2>
      <div className="price-scale" aria-hidden="true"><i style={{ insetInlineStart: `${at}%` }} /></div>
      <dl>
        <div><dt>{t("Lowest")}</dt><dd>{formatDZD(low)}</dd></div>
        <div><dt>{t("Typical")}</dt><dd>{formatDZD(median)}</dd></div>
        <div><dt>{t("Highest")}</dt><dd>{formatDZD(high)}</dd></div>
      </dl>
      <p>{t("From the starting prices of {{count}} service published here ({{place}}).", { count: from, place })}</p>
    </section>
  );
};
PriceGuide.propTypes = { guide: PropTypes.object, place: PropTypes.string };

export default function Category() {
  const { slug, wilaya: wilayaSlug } = useParams();
  const navigate = useNavigate();
  const trade = fromSlug(slug);
  const wilaya = wilayaSlug ? WILAYAS.find((w) => slugify(w) === wilayaSlug) : "";
  const known = Boolean(trade && (!wilayaSlug || wilaya));
  const { category, subCategory } = trade || {};
  const name = subCategory || category;
  const scope = { category, subCategory: subCategory || undefined };
  const services = useList("gigs", "/gigs", { ...scope, ...(wilaya ? { near: wilaya, sort: "distance" } : { sort: "rating" }), limit: 12 }, { enabled: known });
  const people = useList("talent", "/users", { search: name, sort: "rating", ...(wilaya && { near: wilaya }), limit: 4 }, { enabled: known });
  const ask = (location) => ({
    queryKey: ["guide", name, location],
    queryFn: async () => (await newRequest.get("/meta/guide", { params: { ...scope, location: location || undefined } })).data,
    enabled: known,
  });
  const here = useQuery(ask(wilaya)).data;
  const country = useQuery(ask("")).data;
  if (!known) return <NotFound />;

  const placeName = wilaya ? t(wilaya) : t("All Algeria");
  const guide = here?.prices ? here : country;
  const siblings = CATEGORIES[category].filter((s) => s !== subCategory);
  const all = `/findservice?${new URLSearchParams({ category, ...(subCategory && { subCategory }), ...(wilaya && { near: wilaya, sort: "distance" }) })}`;
  return (
    <Container className="cat-page">
      <nav className="crumbs" aria-label={t("You are here")}>
        <Link to="/services">{t("Services")}</Link>
        {subCategory && <Link to={`/services/${slugify(category)}`}>{t(category)}</Link>}
        {wilaya ? <Link to={`/services/${slug}`}>{t(name)}</Link> : <span aria-current="page">{t(name)}</span>}
        {wilaya && <span aria-current="page">{t(wilaya)}</span>}
      </nav>
      <header className="cat-head">
        <span className="cat-head-icon"><CategoryIcon category={category} /></span>
        <div>
          <h1>{wilaya ? t("{{trade}} in {{wilaya}}", { trade: t(name), wilaya: t(wilaya) }) : t(name)}</h1>
          {here && (
            <p>
              {here.services > 0
                ? <>{t("{{count}} service", { count: here.services })} · {t("{{count}} professional", { count: here.professionals })}{here.rating ? <> · {t("rated {{rating}} out of 5", { rating: here.rating })}</> : null}</>
                : wilaya ? t("Nobody has published this service in this wilaya yet. Here are the nearest professionals.") : t("No service published yet. Post what you need and professionals will answer.")}
            </p>
          )}
        </div>
        <label className="cat-where">
          <FiMapPin aria-hidden="true" />
          <span className="sr-only">{t("Wilaya")}</span>
          <select value={wilaya} onChange={(e) => navigate(`/services/${slug}${e.target.value ? `/${slugify(e.target.value)}` : ""}`)}>
            <option value="">{t("All Algeria")}</option>
            {WILAYAS.map((w) => <option key={w} value={w}>{t(w)}</option>)}
          </select>
        </label>
      </header>
      {!subCategory && (
        <ul className="cat-chips">
          {siblings.map((s) => <li key={s}><Link to={`/services/${slugify(s)}${wilaya ? `/${wilayaSlug}` : ""}`}>{t(s)}</Link></li>)}
        </ul>
      )}
      <div className="cat-body">
        <section aria-label={t("Services")} aria-busy={services.isFetching}>
          {services.isError ? <ErrorState error={services.error} onRetry={services.refetch} /> : services.isLoading ? (
            <div className="grid catalogue-grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3" aria-hidden="true">{Array.from({ length: 3 }, (_, i) => <div key={i} className="catalogue-placeholder" />)}</div>
          ) : (
            <div className="grid catalogue-grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3">{services.items.map((g) => <GigCard key={g._id} gig={g} heading="h2" />)}</div>
          )}
          {services.total > services.items.length && <Link to={all} className="btn-outline mt-8">{t("See all {{count}} services", { count: services.total })}</Link>}
          {services.total > 0 && services.total <= services.items.length && <Link to={all} className="cat-more">{t("Filter these services")} <FiArrowRight aria-hidden="true" className="flip-rtl" /></Link>}
        </section>
        <aside>
          <PriceGuide guide={guide} place={here?.prices ? placeName : t("All Algeria")} />
          <section className="cat-post">
            <h2>{t("Not sure whom to choose?")}</h2>
            <p>{t("Describe the job once and compare the proposals you receive.")}</p>
            <Link to="/createproject" state={{ studioIdea: wilaya ? t("{{trade}} in {{wilaya}}", { trade: t(name), wilaya: t(wilaya) }) : t(name) }} className="btn-primary w-full">{t("Post what you need")}</Link>
          </section>
          <ul className="cat-promises">{PROMISES.map((p) => <li key={p}><FiCheckCircle aria-hidden="true" />{t(p)}</li>)}</ul>
          {CREDENTIAL_ADVISED.includes(subCategory) && <p className="cat-advice">{t("For this trade, ask to see the professional's licence or certificate before work starts.")}</p>}
        </aside>
      </div>
      {people.items.length > 0 && (
        <section className="cat-people">
          <h2>{t("Professionals for this")}</h2>
          <div className="grid catalogue-grid grid-cols-1 md:grid-cols-2">{people.items.map((u) => <TalentCard key={u._id} user={u} />)}</div>
        </section>
      )}
      {subCategory && (
        <section className="cat-near">
          <h2>{t("Related services")}</h2>
          <ul className="cat-chips">{siblings.map((s) => <li key={s}><Link to={`/services/${slugify(s)}${wilaya ? `/${wilayaSlug}` : ""}`}>{t(s)}</Link></li>)}</ul>
        </section>
      )}
    </Container>
  );
}
