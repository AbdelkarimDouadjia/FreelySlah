import { useMemo } from "react";
import ListingLayout, { FilterGroup, LocationFilter, RangeFilter, SelectFilter } from "../../components/ListingLayout.jsx";
import GigCard from "../../components/cards/GigCard.jsx";
import useList from "../../hooks/useList";
import useQueryParams from "../../hooks/useQueryParams";
import { CATEGORIES, WILAYAS } from "../../constants/catalog";
import { countryOptions } from "../../constants/countries";
import { useAuth } from "../../context/AuthContext.jsx";
import i18n, { t, N_ } from "../../i18n";
import PropTypes from "prop-types";
import { Link } from "react-router-dom";
import CategoryIcon from "../../components/CategoryIcon.jsx";

const LIMIT = 24;

/** On-site work: the client's wilaya; only professionals whose travel radius reaches it are listed. */
const CoversFilter = ({ value, onChange }) => {
  const { currentUser } = useAuth();
  const home = currentUser?.state || currentUser?.city;
  const mine = home && WILAYAS.find((w) => w.toLowerCase() === String(home).toLowerCase());
  return (
    <div className="space-y-2">
      <select className="form-input" data-testid="covers" aria-label={t("Your wilaya")} value={value || ""} onChange={(e) => onChange(e.target.value)}>
        <option value="">{t("Choose your wilaya")}</option>
        {WILAYAS.map((w) => (
          <option key={w} value={w}>
            {t(w)}
          </option>
        ))}
      </select>
      {mine && value !== mine && (
        <button type="button" className="text-sm underline text-fs-ink" onClick={() => onChange(mine)}>
          {t("Use my wilaya ({{wilaya}})", { wilaya: t(mine) })}
        </button>
      )}
      <p className="text-xs text-gray-500">{t("Only professionals who travel to this wilaya are shown, nearest first.")}</p>
    </div>
  );
};
CoversFilter.propTypes = { value: PropTypes.string, onChange: PropTypes.func.isRequired };

const DELIVERY = [["1", N_("Within a day")], ["3", N_("Within 3 days")], ["7", N_("Within a week")]];

/** Categories, or the trades of the chosen one, a tap away above the results. */
const Strip = ({ q, setQ }) => {
  const subs = CATEGORIES[q.category];
  const go = (patch) => (e) => {
    e.preventDefault();
    setQ(patch);
  };
  const to = (extra) => `/findservice?${new URLSearchParams(extra)}`;
  return (
    <nav className="trade-strip" aria-label={subs ? t("Subcategory") : t("Categories")}>
      {subs ? (
        <>
          <Link to={to({ category: q.category })} aria-current={!q.subCategory || undefined} onClick={go({ subCategory: "" })}><CategoryIcon category={q.category} />{t("Everything")}</Link>
          {subs.map((s) => <Link key={s} to={to({ category: q.category, subCategory: s })} aria-current={q.subCategory === s || undefined} onClick={go({ subCategory: s })}>{t(s)}</Link>)}
        </>
      ) : Object.keys(CATEGORIES).map((c) => <Link key={c} to={to({ category: c })} onClick={go({ category: c })}><CategoryIcon category={c} />{t(c)}</Link>)}
    </nav>
  );
};
Strip.propTypes = { q: PropTypes.object.isRequired, setQ: PropTypes.func.isRequired };

const FindService = () => {
  const [q, setQ] = useQueryParams();
  const lang = i18n.language || "en";
  const countries = useMemo(() => countryOptions(lang), [lang]);
  // a search is answered best match first unless the visitor chose an order
  const order = q.sort || (q.search ? "relevance" : "newest");
  const atMyPlace = q.mode === "onsite";
  const page = Number(q.page) || 1;
  const list = useList("gigs", "/gigs", {
    search: q.search,
    category: q.category,
    subCategory: q.subCategory,
    min: q.min,
    max: q.max,
    sort: order,
    mode: q.mode,
    maxDays: q.maxDays,
    rated: q.rated,
    ...(atMyPlace && q.covers ? { covers: q.covers } : { location: q.location, country: q.country, near: q.near, radius: q.radius }),
    page,
    limit: LIMIT,
  });

  return (
    <ListingLayout
      title={q.subCategory ? t(q.subCategory) : q.category ? t(q.category) : t("Find a service")}
      suggest
      strip={<Strip q={q} setQ={setQ} />}
      subtitle={t("Compare prices, check credentials and book a local visit or a remote service.")}
      search={q.search}
      onSearch={(search) => setQ({ search })}
      searchPlaceholder={t("What service are you looking for?")}
      query={list}
      total={list.total}
      page={page}
      pages={list.pages}
      onPage={(p) => setQ({ page: String(p) }, { resetPage: false })}
      sort={
        <select aria-label={t("Sort by")} className="form-input !w-auto" value={order} onChange={(e) => setQ({ sort: e.target.value })}>
          {q.search && <option value="relevance">{t("Best match")}</option>}
          <option value="newest">{t("Newest")}</option>
          <option value="sales">{t("Best selling")}</option>
          <option value="rating">{t("Top rated")}</option>
          <option value="price_asc">{t("Price: low to high")}</option>
          <option value="price_desc">{t("Price: high to low")}</option>
          {(q.near || (atMyPlace && q.covers)) && <option value="distance">{t("Nearest first")}</option>}
        </select>
      }
      filters={
        <>
          <FilterGroup label={t("Category")}>
            <SelectFilter
              value={q.category}
              onChange={(category) => setQ({ category, subCategory: "" })}
              options={Object.keys(CATEGORIES)}
            />
          </FilterGroup>
          {q.category && CATEGORIES[q.category] && (
            <FilterGroup label={t("Subcategory")}>
              <SelectFilter value={q.subCategory} onChange={(subCategory) => setQ({ subCategory })} options={CATEGORIES[q.category]} />
            </FilterGroup>
          )}
          <FilterGroup label={t("Where the work happens")}>
            <SelectFilter
              value={q.mode}
              onChange={(mode) => setQ({ mode, covers: "", ...(mode === "onsite" ? { sort: "distance" } : q.sort === "distance" ? { sort: "" } : {}) })}
              placeholder={N_("Online or on site")}
              options={[
                { value: "remote", label: N_("Online") },
                { value: "onsite", label: N_("At my place (on site)") },
              ]}
            />
          </FilterGroup>
          {atMyPlace ? (
            <FilterGroup label={t("Your wilaya")}>
              <CoversFilter value={q.covers} onChange={(covers) => setQ({ covers, location: "", near: "", radius: "" })} />
            </FilterGroup>
          ) : (
            <>
              <FilterGroup label={t("Country")}>
                <select
                  className="form-input"
                  aria-label={t("Country")}
                  value={q.country || ""}
                  onChange={(e) => setQ({ country: e.target.value })}
                >
                  <option value="">{t("All countries")}</option>
                  {countries.map((c) => (
                    <option key={c.code} value={c.code}>{c.label}</option>
                  ))}
                </select>
              </FilterGroup>
              <FilterGroup label={t("Seller location")}>
                <LocationFilter q={q} setQ={setQ} />
              </FilterGroup>
            </>
          )}
          <FilterGroup label={t("Budget (starting price)")}>
            <RangeFilter key={`${q.min}-${q.max}`} min={q.min} max={q.max} onApply={(min, max) => setQ({ min, max })} />
          </FilterGroup>
          <FilterGroup label={t("Delivery time")}>
            <SelectFilter value={q.maxDays} onChange={(maxDays) => setQ({ maxDays })} placeholder={N_("Any time")} options={DELIVERY.map(([value, label]) => ({ value, label }))} />
          </FilterGroup>
          <label className="flex items-center gap-2.5 min-h-[44px] text-sm font-semibold">
            <input type="checkbox" className="w-5 h-5 accent-fs-brand" checked={q.rated === "true"} onChange={(e) => setQ({ rated: e.target.checked ? "true" : "" })} />
            {t("Only services with reviews")}
          </label>
        </>
      }
    >
      {list.items.map((g) => (
        <GigCard key={g._id} gig={g} heading="h2" />
      ))}
    </ListingLayout>
  );
};

export default FindService;
