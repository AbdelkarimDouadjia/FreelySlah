import ListingLayout, { FilterGroup, RangeFilter, SelectFilter } from "../../components/ListingLayout.jsx";
import ProductCard from "../../components/cards/ProductCard.jsx";
import useList from "../../hooks/useList";
import useQueryParams from "../../hooks/useQueryParams";
import { PRODUCT_CATEGORIES, WILAYAS } from "../../constants/catalog";

const LIMIT = 24;

const FindProduct = () => {
  const [q, setQ] = useQueryParams({ sort: "newest" });
  const page = Number(q.page) || 1;
  const list = useList("products", "/products", {
    search: q.search,
    category: q.category,
    condition: q.condition,
    location: q.location,
    min: q.min,
    max: q.max,
    sort: q.sort,
    page,
    limit: LIMIT,
  });

  return (
    <ListingLayout
      title="Shop products"
      subtitle="Handmade, new and second-hand products from sellers across the 58 wilayas."
      search={q.search}
      onSearch={(search) => setQ({ search })}
      searchPlaceholder="Search products"
      query={list}
      total={list.total}
      page={page}
      pages={list.pages}
      onPage={(p) => setQ({ page: String(p) }, { resetPage: false })}
      grid="grid-cols-2 md:grid-cols-3 xl:grid-cols-4"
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
            <SelectFilter value={q.category} onChange={(category) => setQ({ category })} options={PRODUCT_CATEGORIES} />
          </FilterGroup>
          <FilterGroup label="Condition">
            <SelectFilter
              value={q.condition}
              onChange={(condition) => setQ({ condition })}
              options={[
                { value: "new", label: "New" },
                { value: "used", label: "Used" },
                { value: "handmade", label: "Handmade" },
              ]}
            />
          </FilterGroup>
          <FilterGroup label="Wilaya">
            <SelectFilter value={q.location} onChange={(location) => setQ({ location })} options={WILAYAS} />
          </FilterGroup>
          <FilterGroup label="Price">
            <RangeFilter key={`${q.min}-${q.max}`} min={q.min} max={q.max} onApply={(min, max) => setQ({ min, max })} />
          </FilterGroup>
        </>
      }
    >
      {list.items.map((p) => (
        <ProductCard key={p._id} product={p} />
      ))}
    </ListingLayout>
  );
};

export default FindProduct;
