import ListingLayout, { FilterGroup, RangeFilter, SelectFilter, LocationFilter } from "../../components/ListingLayout.jsx";
import ProductCard from "../../components/cards/ProductCard.jsx";
import useList from "../../hooks/useList";
import useQueryParams from "../../hooks/useQueryParams";
import { PRODUCT_CATEGORIES } from "../../constants/catalog";
import { t } from "../../i18n";

const LIMIT = 24;

const FindProduct = () => {
  const [q, setQ] = useQueryParams();
  const order = q.sort || (q.search ? "relevance" : "newest");
  const page = Number(q.page) || 1;
  const list = useList("products", "/products", {
    search: q.search,
    category: q.category,
    condition: q.condition,
    location: q.location,
    near: q.near,
    radius: q.radius,
    min: q.min,
    max: q.max,
    sort: order,
    page,
    limit: LIMIT,
  });

  return (
    <ListingLayout
      title={t("Shop products")}
      subtitle={t("Handmade, new and second-hand products from sellers across the 69 wilayas.")}
      search={q.search}
      onSearch={(search) => setQ({ search })}
      searchPlaceholder={t("Search products")}
      query={list}
      total={list.total}
      page={page}
      pages={list.pages}
      onPage={(p) => setQ({ page: String(p) }, { resetPage: false })}
      grid="grid-cols-2 md:grid-cols-3 2xl:grid-cols-4"
      sort={
        <select aria-label={t("Sort by")} className="form-input !w-auto" value={order} onChange={(e) => setQ({ sort: e.target.value })}>
          {q.search && <option value="relevance">{t("Best match")}</option>}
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
            <SelectFilter value={q.category} onChange={(category) => setQ({ category })} options={PRODUCT_CATEGORIES} />
          </FilterGroup>
          <FilterGroup label={t("Condition")}>
            <SelectFilter
              value={q.condition}
              onChange={(condition) => setQ({ condition })}
              options={[
                { value: "new", label: t("New") },
                { value: "used", label: t("Used") },
                { value: "handmade", label: t("Handmade") },
              ]}
            />
          </FilterGroup>
          <FilterGroup label={t("Wilaya")}>
            <LocationFilter q={q} setQ={setQ} />
          </FilterGroup>
          <FilterGroup label={t("Price")}>
            <RangeFilter key={`${q.min}-${q.max}`} min={q.min} max={q.max} onApply={(min, max) => setQ({ min, max })} />
          </FilterGroup>
        </>
      }
    >
      {list.items.map((p) => (
        <ProductCard key={p._id} product={p} heading="h2" />
      ))}
    </ListingLayout>
  );
};

export default FindProduct;
