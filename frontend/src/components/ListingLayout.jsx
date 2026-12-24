import "./cards/directory.css";
import { NavLink, useSearchParams } from "react-router-dom";
import { FiMapPin, FiSliders, FiX } from "react-icons/fi";
import PropTypes from "prop-types";
import { createContext, useContext, useEffect, useRef, useState } from "react";
import SearchField from "./Search/SearchField.jsx";
import AppliedFilters, { appliedFilters } from "./AppliedFilters.jsx";
import NoResults from "./NoResults.jsx";
import { Container, ErrorState, Pagination } from "./ui";
import useMedia from "../hooks/useMedia";
import { useAuth } from "../context/AuthContext.jsx";
import { WILAYAS } from "../constants/catalog";
import { t, N_ } from "../i18n";

/** The filters on a phone or tablet: a full-height sheet whose button says how many results wait behind it. */
function FilterSheet({ clear, action, onClose, children }) {
  const sheet = useRef(null);
  useEffect(() => sheet.current?.showModal(), []);
  const close = () => sheet.current?.close();
  return (
    <dialog ref={sheet} className="filter-sheet catalogue-body" aria-labelledby="filter-sheet-title" onClose={onClose}
      onClick={(e) => e.target === e.currentTarget && close()}>
      <div className="filter-sheet-in">
        <header>
          <h2 id="filter-sheet-title">{t("Filters")}</h2>
          {clear}
          <button type="button" className="site-action" onClick={close} aria-label={t("Close")}><FiX aria-hidden="true" /></button>
        </header>
        <aside className="space-y-5">{children}</aside>
        <footer><button type="button" className="btn-primary w-full" onClick={close}>{action}</button></footer>
      </div>
    </dialog>
  );
}
FilterSheet.propTypes = { clear: PropTypes.node, action: PropTypes.node, onClose: PropTypes.func.isRequired, children: PropTypes.node };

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
  strip,
  suggest = false,
  grid = "grid-cols-1 sm:grid-cols-2 xl:grid-cols-3",
  children,
}) => {
  const [showFilters, setShowFilters] = useState(false);
  const [params, setParams] = useSearchParams();
  const results = useRef(null);
  const wide = useMedia("(min-width: 1024px)");
  const applied = appliedFilters(params);
  const clearFilters = () => {
    const next = new URLSearchParams();
    if (search) next.set("search", search);
    setParams(next, { replace: true });
  };
  const clear = applied.length > 0 && <button type="button" className="underline text-sm" onClick={clearFilters}>{t("Clear filters")}</button>;
  const directories = [
    ["/findservice", t("Services")],
    ["/findtalent", t("Freelancers")],
    ["/findjob", t("Projects")],
    ["/findproduct", t("Products")],
  ];
  return (
    <div className="catalogue">
      <Container>
        <div className="catalogue-head">
          <div>
            <h1 className="catalogue-title">{title}</h1>
            {subtitle && <p className="text-gray-500 mt-2">{subtitle}</p>}
          </div>
          <SearchField value={search || ""} onSearch={onSearch} placeholder={t(searchPlaceholder)} live={suggest} />
        </div>
        <nav className="catalogue-nav" aria-label={t("Search in")}>
          {directories.map(([path, label]) => (
            <NavLink key={path} to={{ pathname: path, search: search ? "?" + new URLSearchParams({ search }) : "" }}>
              {label}
            </NavLink>
          ))}
        </nav>
        {strip}
        <div className="catalogue-body">
          {filters && wide && (
            <aside id="catalogue-filters">
              <div className="catalogue-toolbar">
                <h2>{t("Filters")}</h2>
                {clear}
              </div>
              <div className="space-y-5">{filters}</div>
            </aside>
          )}
          {/* data-status/data-query say which request the list shows and whether it is final, so
              tests (and assistive tech, through aria-busy) don't read a list that is still loading */}
          <section
            ref={results} tabIndex={-1} className="min-w-0"
            data-testid="results"
            data-status={query.isFetching || query.isLoading ? "loading" : query.isError ? "error" : "ready"}
            data-query={new URLSearchParams(query.params || {}).toString()}
            aria-busy={query.isFetching || query.isLoading}
          >
            <div className="catalogue-toolbar">
              <p role="status" className="text-sm text-gray-500">
                {query.isFetching ? t("Searching…") : t("{{count}} result", { count: total })}
              </p>
              <div className="catalogue-tools">
                {filters && !wide && (
                  <button type="button" aria-haspopup="dialog" className="btn-outline" onClick={() => setShowFilters(true)}>
                    <FiSliders aria-hidden="true" /> {t("Filters")} {applied.length > 0 && <span>({applied.length})</span>}
                  </button>
                )}
                {sort}
              </div>
            </div>
            <AppliedFilters params={params} onChange={(next) => setParams(next, { replace: true })} />
            {query.isLoading ? (
              <div className={`grid catalogue-grid ${grid}`} aria-hidden="true">{Array.from({ length: 6 }, (_, i) => <div key={i} className="catalogue-placeholder" />)}</div>
            ) : query.isError ? (
              <ErrorState error={query.error} onRetry={query.refetch} />
            ) : total === 0 ? (
              empty || <NoResults search={search} filtered={applied.length > 0} onClear={clearFilters} />
            ) : (
              <div className={`grid catalogue-grid ${grid}`}>{children}</div>
            )}
            <Pagination page={page} pages={pages} onChange={onPage} />
          </section>
        </div>
      </Container>
      {filters && !wide && showFilters && (
        <FilterSheet clear={clear} onClose={() => setShowFilters(false)}
          action={query.isFetching ? t("Searching…") : t("Show {{count}} result", { count: total || 0 })}>
          {filters}
        </FilterSheet>
      )}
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
  strip: PropTypes.node,
  suggest: PropTypes.bool,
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

export const RangeFilter = ({ min, max, onApply, unit = "DA", maxOnly = false }) => {
  const [a, setA] = useState(min || "");
  const [b, setB] = useState(max || "");
  return (
    <form className="catalogue-range" onSubmit={(event) => {
      event.preventDefault();
      onApply(a, b);
    }}>
      {!maxOnly && <input className="form-input" type="number" min="0" step="any" aria-label={t("Min {{unit}}", { unit: t(unit) })} placeholder={t("Min {{unit}}", { unit: t(unit) })} value={a} onChange={(e) => setA(e.target.value)} />}
      <input className="form-input" type="number" min="0" step="any" aria-label={t("Max {{unit}}", { unit: t(unit) })} placeholder={t("Max {{unit}}", { unit: t(unit) })} value={b} onChange={(e) => setB(e.target.value)} />
      <button type="submit">{t("Go")}</button>
    </form>
  );
};
RangeFilter.propTypes = { maxOnly: PropTypes.bool, min: PropTypes.string, max: PropTypes.string, onApply: PropTypes.func, unit: PropTypes.string };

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
          data-testid="near-me" aria-pressed={nearMeOn}
          onClick={() =>
            nearMeOn
              ? setQ({ near: "", radius: "", [field]: "", ...nearSort(false) })
              : setQ({ near: mine, radius: "100", [field]: "", ...nearSort(true) })
          }
          className={`w-full text-start text-sm px-3 py-2 rounded-lg border ${nearMeOn ? "border-fs-brand bg-green-50 text-fs-ink" : ""}`}
        >
          <FiMapPin aria-hidden="true" className="inline me-1.5" />{t("Near me ({{wilaya}})", { wilaya: t(mine) })}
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
