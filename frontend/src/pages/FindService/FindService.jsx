import ListingLayout, { FilterGroup, LocationFilter, RangeFilter, SelectFilter } from "../../components/ListingLayout.jsx";
import GigCard from "../../components/cards/GigCard.jsx";
import useList from "../../hooks/useList";
import useQueryParams from "../../hooks/useQueryParams";
import { CATEGORIES, WILAYAS } from "../../constants/catalog";
import { useAuth } from "../../context/AuthContext.jsx";
import { t, N_ } from "../../i18n";
import PropTypes from "prop-types";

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
        <button type="button" className="text-sm underline text-[#1F4B3F]" onClick={() => onChange(mine)}>
          {t("Use my wilaya ({{wilaya}})", { wilaya: t(mine) })}
        </button>
      )}
      <p className="text-xs text-gray-500">{t("Only professionals who travel to this wilaya are shown, nearest first.")}</p>
    </div>
  );
};
CoversFilter.propTypes = { value: PropTypes.string, onChange: PropTypes.func.isRequired };

const FindService = () => {
  const [q, setQ] = useQueryParams({ sort: "newest" });
  const atMyPlace = q.mode === "onsite";
  const page = Number(q.page) || 1;
  const list = useList("gigs", "/gigs", {
    search: q.search,
    category: q.category,
    subCategory: q.subCategory,
    min: q.min,
    max: q.max,
    sort: q.sort,
    mode: q.mode,
    ...(atMyPlace && q.covers ? { covers: q.covers } : { location: q.location, near: q.near, radius: q.radius }),
    page,
    limit: LIMIT,
  });

  return (
    <ListingLayout
      title={q.category ? t(q.category) : t("Find a service")}
      subtitle={t("Hire Algerian freelancers for any job, with your payment held safely until delivery.")}
      search={q.search}
      onSearch={(search) => setQ({ search })}
      searchPlaceholder={t("What service are you looking for?")}
      query={list}
      total={list.total}
      page={page}
      pages={list.pages}
      onPage={(p) => setQ({ page: String(p) }, { resetPage: false })}
      sort={
        <select aria-label={t("Sort by")} className="form-input !w-auto" value={q.sort} onChange={(e) => setQ({ sort: e.target.value })}>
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
              onChange={(mode) => setQ({ mode, covers: "", ...(mode === "onsite" ? { sort: "distance" } : q.sort === "distance" ? { sort: "newest" } : {}) })}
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
            <FilterGroup label={t("Seller location")}>
              <LocationFilter q={q} setQ={setQ} defaultSort="newest" />
            </FilterGroup>
          )}
          <FilterGroup label={t("Budget (starting price)")}>
            <RangeFilter key={`${q.min}-${q.max}`} min={q.min} max={q.max} onApply={(min, max) => setQ({ min, max })} />
          </FilterGroup>
          <button type="button" className="text-sm text-gray-500 underline" onClick={() => setQ({ category: "", subCategory: "", min: "", max: "", search: "", location: "", near: "", radius: "", mode: "", covers: "" })}>
            {t("Clear filters")}
          </button>
        </>
      }
    >
      {list.items.map((g) => (
        <GigCard key={g._id} gig={g} />
      ))}
    </ListingLayout>
  );
};

export default FindService;
