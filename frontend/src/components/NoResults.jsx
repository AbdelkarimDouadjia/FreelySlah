import PropTypes from "prop-types";
import { Link } from "react-router-dom";
import CategoryIcon from "./CategoryIcon.jsx";
import useSuggest from "../hooks/useSuggest";
import { CATEGORIES, slugify } from "../constants/catalog";
import { t } from "../i18n";

/** An empty list is a dead end unless it offers the next step: loosen the search, pick a category, or post the need. */
export default function NoResults({ search = "", filtered, onClear }) {
  const { items } = useSuggest(search);
  const trades = items.filter((x) => x.kind === "trade").slice(0, 6);
  const ways = trades.length ? trades : Object.keys(CATEGORIES).slice(0, 6).map((name) => ({ id: name, category: name, label: t(name), to: `/services/${slugify(name)}` }));
  return (
    <div className="no-results" data-testid="no-results">
      <div>
        <h2>{search ? t("Nothing found for “{{q}}”", { q: search }) : t("Nothing found")}</h2>
        <p>{filtered ? t("The filters may be too narrow. Remove one, or describe what you need and let professionals come to you.") : t("Try a simpler word, or describe what you need and let professionals come to you.")}</p>
      </div>
      <div className="flex flex-wrap gap-3">
        <Link to="/createproject" state={search ? { studioIdea: search } : undefined} className="btn-primary">{t("Post what you need")}</Link>
        {filtered && <button type="button" className="btn-outline" onClick={onClear}>{t("Clear filters")}</button>}
      </div>
      <nav className="trade-strip" aria-label={t("Categories")}>
        {ways.map((x) => <Link key={x.id} to={x.to}><CategoryIcon category={x.category} />{x.label}</Link>)}
      </nav>
    </div>
  );
}
NoResults.propTypes = { search: PropTypes.string, filtered: PropTypes.bool, onClear: PropTypes.func };
