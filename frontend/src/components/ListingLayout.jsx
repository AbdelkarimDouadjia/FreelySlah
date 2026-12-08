import PropTypes from "prop-types";
import { useState } from "react";
import { GoSearch } from "react-icons/go";
import { Container, EmptyState, ErrorState, Pagination, Spinner } from "./ui";
import { useAuth } from "../context/AuthContext.jsx";
import { WILAYAS } from "../constants/catalog";
import { t } from "../i18n";

/** Shared page shell for searchable listings: title, search box, filters sidebar, results grid, pagination. */
const ListingLayout = ({
  title,
  subtitle,
  search,
  onSearch,
  searchPlaceholder = "Search…",
  filters,
  sort,
  query,
  total,
  page,
  pages,
  onPage,
  empty,
  grid = "grid-cols-1 sm:grid-cols-2 xl:grid-cols-3",
  children,
}) => {
  const [text, setText] = useState(search || "");
  const [showFilters, setShowFilters] = useState(false);
  return (
    <div className="py-10">
      <Container>
        <div className="mb-8">
          <h1 className="text-3xl md:text-4xl font-semibold text-[#222]">{title}</h1>
          {subtitle && <p className="text-gray-500 mt-2">{subtitle}</p>}
        </div>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            onSearch(text.trim());
          }}
          className="flex gap-2 mb-6"
        >
          <div className="flex items-center flex-1 bg-white border border-[#E9E9E9] rounded-lg px-3">
            <GoSearch className="text-gray-400" />
            <input
              value={text}
              onChange={(e) => setText(e.target.value)}
              placeholder={t(searchPlaceholder)}
              className="w-full outline-none px-2 py-2.5 bg-transparent"
            />
          </div>
          <button className="btn-primary">{t("Search")}</button>
          <button type="button" className="btn-outline lg:hidden" onClick={() => setShowFilters((v) => !v)}>
            {t("Filters")}
          </button>
        </form>
        <div className="flex flex-col lg:flex-row gap-8">
          {filters && (
            <aside className={`lg:w-[270px] shrink-0 ${showFilters ? "" : "hidden lg:block"}`}>
              <div className="bg-white border border-[#E9E9E9] rounded-xl p-5 space-y-5 lg:sticky lg:top-24">{filters}</div>
            </aside>
          )}
          <section className="flex-1 min-w-0">
            <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
              <p className="text-sm text-gray-500">
                {query.isFetching ? t("Searching…") : t("{{count}} result", { count: total })}
              </p>
              {sort}
            </div>
            {query.isLoading ? (
              <Spinner />
            ) : query.isError ? (
              <ErrorState error={query.error} onRetry={query.refetch} />
            ) : total === 0 ? (
              empty || <EmptyState title={t("Nothing found")} text={t("Try other keywords or remove some filters.")} />
            ) : (
              <div className={`grid gap-5 ${grid}`}>{children}</div>
            )}
            <Pagination page={page} pages={pages} onChange={onPage} />
          </section>
        </div>
      </Container>
    </div>
  );
};

ListingLayout.propTypes = {
  title: PropTypes.node,
  subtitle: PropTypes.node,
  search: PropTypes.string,
  onSearch: PropTypes.func,
  searchPlaceholder: PropTypes.string,
  filters: PropTypes.node,
  sort: PropTypes.node,
  query: PropTypes.object,
  total: PropTypes.number,
  page: PropTypes.number,
  pages: PropTypes.number,
  onPage: PropTypes.func,
  empty: PropTypes.node,
  grid: PropTypes.string,
  children: PropTypes.node,
};

export const FilterGroup = ({ label, children }) => (
  <div>
    <p className="text-sm font-semibold text-[#222] mb-2">{label}</p>
    {children}
  </div>
);
FilterGroup.propTypes = { label: PropTypes.node, children: PropTypes.node };

export const SelectFilter = ({ value, onChange, options, placeholder = "All" }) => (
  <select className="form-input" value={value || ""} onChange={(e) => onChange(e.target.value)}>
    <option value="">{t(placeholder)}</option>
    {options.map((o) => {
      const v = typeof o === "string" ? o : o.value;
      const l = typeof o === "string" ? o : o.label;
      return (
        <option key={v} value={v}>
          {t(l)}
        </option>
      );
    })}
  </select>
);
SelectFilter.propTypes = { value: PropTypes.string, onChange: PropTypes.func, options: PropTypes.array, placeholder: PropTypes.string };

export const RangeFilter = ({ min, max, onApply, unit = "DA" }) => {
  const [a, setA] = useState(min || "");
  const [b, setB] = useState(max || "");
  return (
    <div className="flex items-center gap-2">
      <input className="form-input" type="number" min="0" placeholder={t("Min {{unit}}", { unit: t(unit) })} value={a} onChange={(e) => setA(e.target.value)} />
      <input className="form-input" type="number" min="0" placeholder={t("Max {{unit}}", { unit: t(unit) })} value={b} onChange={(e) => setB(e.target.value)} />
      <button type="button" className="text-sm text-[#5BBB7B] font-medium" onClick={() => onApply(a, b)}>
        {t("Go")}
      </button>
    </div>
  );
};
RangeFilter.propTypes = { min: PropTypes.string, max: PropTypes.string, onApply: PropTypes.func, unit: PropTypes.string };

export default ListingLayout;

/** Wilaya filter with a one-click "Near me" based on the user's profile. */
export const LocationFilter = ({ value, onChange }) => {
  const { currentUser } = useAuth();
  const home = currentUser?.state || currentUser?.city;
  const mine = home && WILAYAS.find((w) => w.toLowerCase() === String(home).toLowerCase());
  return (
    <div className="space-y-2">
      {mine && (
        <button
          type="button"
          onClick={() => onChange(value === mine ? "" : mine)}
          className={`w-full text-start text-sm px-3 py-2 rounded-lg border ${value === mine ? "border-[#5BBB7B] bg-green-50 text-[#1F4B3F]" : ""}`}
        >
          {t("📍 Near me ({{wilaya}})", { wilaya: t(mine) })}
        </button>
      )}
      <SelectFilter value={value} onChange={onChange} options={WILAYAS} placeholder={t("All Algeria")} />
    </div>
  );
};
LocationFilter.propTypes = { value: PropTypes.string, onChange: PropTypes.func };
