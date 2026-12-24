// The marketplace on the home page: search first, then every category, then real services.
import "./explore.css";
import { useRef } from "react";
import { Link } from "react-router-dom";
import { FiArrowUpRight } from "react-icons/fi";
import CategoryIcon from "../../components/CategoryIcon.jsx";
import SearchField from "../../components/Search/SearchField.jsx";
import { useCategoryCounts } from "../Categories/Categories.jsx";
import { PopularServices } from "./Shelves.jsx";
import { CATEGORIES, slugify } from "../../constants/catalog";
import { useReveal } from "../../motion";
import { t } from "../../i18n";

const POPULAR = ["Plumbing", "Web Development", "Logo Design", "Electrical", "Translation", "Cleaning"];

/** The search bar under the headline. */
export function HomeSearch() {
  return (
    <div className="home-search">
      <SearchField large placeholder={t("Plumber in Oran, logo, maths lessons…")} />
      <p><span>{t("Popular:")}</span>{POPULAR.map((name) => <Link key={name} to={`/services/${slugify(name)}`}>{t(name)}</Link>)}</p>
    </div>
  );
}

export default function Explore() {
  const scope = useRef(null);
  const counts = useCategoryCounts();
  useReveal(scope);
  return (
    <section className="explore" id="explore" aria-labelledby="explore-title" ref={scope}>
      <div className="explore-head" data-reveal>
        <h2 id="explore-title">{t("Someone near you does this.")}</h2>
        <Link to="/services">{t("All categories")} <FiArrowUpRight aria-hidden="true" /></Link>
      </div>
      <ul className="explore-grid">
        {Object.entries(CATEGORIES).map(([name, subs]) => (
          <li key={name} data-reveal>
            <Link to={`/services/${slugify(name)}`}>
              <CategoryIcon category={name} />
              <b>{t(name)}</b>
              <small>{subs.slice(0, 3).map((s) => t(s)).join(t(", "))}</small>
              {counts.get(name) > 0 && <span className="explore-count">{t("{{count}} service", { count: counts.get(name) })}</span>}
            </Link>
          </li>
        ))}
      </ul>
      <div className="explore-shelf"><PopularServices /></div>
    </section>
  );
}
