import ListingLayout, { FilterGroup, LocationFilter, RangeFilter, SelectFilter } from "../../components/ListingLayout.jsx";
import GigCard from "../../components/cards/GigCard.jsx";
import useList from "../../hooks/useList";
import useQueryParams from "../../hooks/useQueryParams";
import { CATEGORIES } from "../../constants/catalog";
import { t } from "../../i18n";

const LIMIT = 24;

const FindService = () => {
  const [q, setQ] = useQueryParams({ sort: "newest" });
  const page = Number(q.page) || 1;
  const list = useList("gigs", "/gigs", {
    search: q.search,
    category: q.category,
    subCategory: q.subCategory,
    min: q.min,
    max: q.max,
    sort: q.sort,
    location: q.location,
    near: q.near,
    radius: q.radius,
    page,
    limit: LIMIT,
  });

  return (
    <ListingLayout
      title={q.category || t("Find a service")}
      subtitle={t("Hire Algerian freelancers for any job, with your payment held safely until delivery.")}
      search={q.search}
      onSearch={(search) => setQ({ search })}
      searchPlaceholder="What service are you looking for?"
      query={list}
      total={list.total}
      page={page}
      pages={list.pages}
      onPage={(p) => setQ({ page: String(p) }, { resetPage: false })}
      sort={
        <select className="form-input !w-auto" value={q.sort} onChange={(e) => setQ({ sort: e.target.value })}>
          <option value="newest">{t("Newest")}</option>
          <option value="sales">{t("Best selling")}</option>
          <option value="rating">{t("Top rated")}</option>
          <option value="price_asc">{t("Price: low to high")}</option>
          <option value="price_desc">{t("Price: high to low")}</option>
          {q.near && <option value="distance">{t("Nearest first")}</option>}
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
          <FilterGroup label={t("Seller location")}>
            <LocationFilter q={q} setQ={setQ} defaultSort="newest" />
          </FilterGroup>
          <FilterGroup label={t("Budget (starting price)")}>
            <RangeFilter key={`${q.min}-${q.max}`} min={q.min} max={q.max} onApply={(min, max) => setQ({ min, max })} />
          </FilterGroup>
          <button type="button" className="text-sm text-gray-500 underline" onClick={() => setQ({ category: "", subCategory: "", min: "", max: "", search: "", location: "", near: "", radius: "" })}>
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
