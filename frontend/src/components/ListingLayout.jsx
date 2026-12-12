import PropTypes from "prop-types";
import { createContext, useContext, useEffect, useState } from "react";
import { GoSearch } from "react-icons/go";
import { Container, EmptyState, ErrorState, Pagination, Spinner } from "./ui";
import { useAuth } from "../context/AuthContext.jsx";
import { WILAYAS } from "../constants/catalog";
import { t, N_ } from "../i18n";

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
  useEffect(() => setText(search || ""), [search]);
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
          className="directory-search mb-6" role="search"
        >
          <div className="flex items-center flex-1 bg-white border border-[#E9E9E9] rounded-lg px-3">
            <GoSearch className="text-gray-400" />
            <input
              type="search" aria-label={t(searchPlaceholder)} value={text}
              onChange={(e) => setText(e.target.value)}
              placeholder={t(searchPlaceholder)}
              className="w-full outline-none px-2 py-2.5 bg-transparent"
            />
          </div>
          <button className="btn-primary">{t("Search")}</button>
          <button type="button" aria-expanded={showFilters} className="btn-outline lg:hidden" onClick={() => setShowFilters((v) => !v)}>
            {t("Filters")}
          </button>
        </form>
        <div className="flex flex-col lg:flex-row gap-8">
          {filters && (
            <aside className={`lg:w-[270px] shrink-0 ${showFilters ? "" : "hidden lg:block"}`}>
              <div className="bg-white border border-[#E9E9E9] rounded-xl p-5 space-y-5 lg:sticky lg:top-24">{filters}</div>
            </aside>
          )}
          {/* data-status/data-query say which request the list shows and whether it is final, so
              tests (and assistive tech, through aria-busy) don't read a list that is still loading */}
          <section
            className="flex-1 min-w-0"
            data-testid="results"
            data-status={query.isFetching || query.isLoading ? "loading" : query.isError ? "error" : "ready"}
            data-query={new URLSearchParams(query.params || {}).toString()}
            aria-busy={query.isFetching || query.isLoading}
          >
            <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
              <p role="status" className="text-sm text-gray-500">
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

const FilterName = createContext(undefined);
export const FilterGroup = ({ label, children }) => (
  <FilterName.Provider value={label}><div>
    <p className="text-sm font-semibold text-[#222] mb-2">{label}</p>
    {children}
  </div></FilterName.Provider>
);
FilterGroup.propTypes = { label: PropTypes.node, children: PropTypes.node };

export const SelectFilter = ({ value, onChange, options, placeholder = "All" }) => (
  <select aria-label={useContext(FilterName)} className="form-input" value={value || ""} onChange={(e) => onChange(e.target.value)}>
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

const RADII = [
  { value: "same", label: N_("This wilaya only") },
  { value: "50", label: N_("Within 50 km") },
  { value: "100", label: N_("Within 100 km") },
  { value: "200", label: N_("Within 200 km") },
  { value: "500", label: N_("Within 500 km") },
  { value: "any", label: N_("Anywhere, nearest first") },
];

/**
 * Wilaya filter with distance: pick a wilaya, then "this wilaya only" (exact
 * match on `field`) or a radius around it (?near=&radius=, nearest first).
 * "Near me" uses the wilaya on the user's profile.
 */
export const LocationFilter = ({ q, setQ, field = "location", defaultSort = "" }) => {
  const { currentUser } = useAuth();
  const home = currentUser?.state || currentUser?.city;
  const mine = home && WILAYAS.find((w) => w.toLowerCase() === String(home).toLowerCase());
  const wilaya = q.near || q[field] || "";
  const mode = q.near ? q.radius || "any" : "same";
  const nearSort = (on) => (on ? { sort: "distance" } : q.sort === "distance" ? { sort: defaultSort } : {});

  const setWilaya = (w) => {
    if (!w) return setQ({ near: "", radius: "", [field]: "", ...nearSort(false) });
    if (q.near) return setQ({ near: w });
    return setQ({ [field]: w });
  };
  const setMode = (m) => {
    if (m === "same") return setQ({ [field]: wilaya, near: "", radius: "", ...nearSort(false) });
    return setQ({ [field]: "", near: wilaya, radius: m === "any" ? "" : m, ...nearSort(true) });
  };
  const nearMeOn = Boolean(mine && q.near === mine);

  return (
    <div className="space-y-2" data-testid="location-filter">
      {mine && (
        <button
          type="button"
          data-testid="near-me"
          onClick={() =>
            nearMeOn
              ? setQ({ near: "", radius: "", [field]: "", ...nearSort(false) })
              : setQ({ near: mine, radius: "100", [field]: "", ...nearSort(true) })
          }
          className={`w-full text-start text-sm px-3 py-2 rounded-lg border ${nearMeOn ? "border-[#5BBB7B] bg-green-50 text-[#1F4B3F]" : ""}`}
        >
          {t("📍 Near me ({{wilaya}})", { wilaya: t(mine) })}
        </button>
      )}
      <select className="form-input" aria-label={t("Wilaya")} data-testid="wilaya" value={wilaya} onChange={(e) => setWilaya(e.target.value)}>
        <option value="">{t("All Algeria")}</option>
        {WILAYAS.map((w) => (
          <option key={w} value={w}>
            {t(w)}
          </option>
        ))}
      </select>
      {wilaya && (
        <select className="form-input" aria-label={t("Distance")} data-testid="radius" value={mode} onChange={(e) => setMode(e.target.value)}>
          {RADII.map((r) => (
            <option key={r.value} value={r.value}>
              {t(r.label)}
            </option>
          ))}
        </select>
      )}
      {q.near && <p className="text-xs text-gray-500">{t("Distances are measured between wilaya capitals, as the crow flies.")}</p>}
    </div>
  );
};
LocationFilter.propTypes = { q: PropTypes.object.isRequired, setQ: PropTypes.func.isRequired, field: PropTypes.string, defaultSort: PropTypes.string };
