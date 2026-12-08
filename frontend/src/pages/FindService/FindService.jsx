import ListingLayout, { FilterGroup, LocationFilter, RangeFilter, SelectFilter } from "../../components/ListingLayout.jsx";
import GigCard from "../../components/cards/GigCard.jsx";
import useList from "../../hooks/useList";
import useQueryParams from "../../hooks/useQueryParams";
import { CATEGORIES } from "../../constants/catalog";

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
    page,
    limit: LIMIT,
  });

  return (
    <ListingLayout
      title={q.category || "Find a service"}
      subtitle="Hire Algerian freelancers for any job, with your payment held safely until delivery."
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
          <option value="newest">Newest</option>
          <option value="sales">Best selling</option>
          <option value="rating">Top rated</option>
          <option value="price_asc">Price: low to high</option>
          <option value="price_desc">Price: high to low</option>
        </select>
      }
      filters={
        <>
          <FilterGroup label="Category">
            <SelectFilter
              value={q.category}
              onChange={(category) => setQ({ category, subCategory: "" })}
              options={Object.keys(CATEGORIES)}
            />
          </FilterGroup>
          {q.category && CATEGORIES[q.category] && (
            <FilterGroup label="Subcategory">
              <SelectFilter value={q.subCategory} onChange={(subCategory) => setQ({ subCategory })} options={CATEGORIES[q.category]} />
            </FilterGroup>
          )}
          <FilterGroup label="Seller location">
            <LocationFilter value={q.location} onChange={(location) => setQ({ location })} />
          </FilterGroup>
          <FilterGroup label="Budget (starting price)">
            <RangeFilter key={`${q.min}-${q.max}`} min={q.min} max={q.max} onApply={(min, max) => setQ({ min, max })} />
          </FilterGroup>
          <button type="button" className="text-sm text-gray-500 underline" onClick={() => setQ({ category: "", subCategory: "", min: "", max: "", search: "", location: "" })}>
            Clear filters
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
