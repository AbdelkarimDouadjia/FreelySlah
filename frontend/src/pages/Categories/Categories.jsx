import "./categories.css";
import { Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import CategoryIcon from "../../components/CategoryIcon.jsx";
import SearchField from "../../components/Search/SearchField.jsx";
import { Container } from "../../components/ui";
import newRequest from "../../utils/newRequest";
import { CATEGORIES, slugify } from "../../constants/catalog";
import { t } from "../../i18n";

/** Services per category and trade, from the live listings. */
export const useCategoryCounts = () => {
  const { data = [] } = useQuery({ queryKey: ["category-counts"], queryFn: async () => (await newRequest.get("/meta/categories")).data, staleTime: 300_000 });
  return new Map(data.flatMap((c) => [[c.category, c.count], ...c.subs.map((s) => [s.name, s.count])]));
};

export default function Categories() {
  const counts = useCategoryCounts();
  return (
    <Container className="cat-index">
      <header className="cat-index-head">
        <h1>{t("What do you need done?")}</h1>
        <SearchField large />
      </header>
      <nav className="cat-jump" aria-label={t("Categories")}>
        {Object.keys(CATEGORIES).map((name) => <a key={name} href={`#${slugify(name)}`}><CategoryIcon category={name} />{t(name)}</a>)}
      </nav>
      <div className="cat-list">
        {Object.entries(CATEGORIES).map(([name, subs]) => (
          <section key={name} id={slugify(name)} aria-labelledby={`h-${slugify(name)}`}>
            <h2 id={`h-${slugify(name)}`}>
              <Link to={`/services/${slugify(name)}`}><CategoryIcon category={name} />{t(name)}</Link>
              {counts.get(name) > 0 && <small>{t("{{count}} service", { count: counts.get(name) })}</small>}
            </h2>
            <ul>
              {subs.map((sub) => (
                <li key={sub}><Link to={`/services/${slugify(sub)}`}>{t(sub)}{counts.get(sub) > 0 && <span className="cat-count">{counts.get(sub)}</span>}</Link></li>
              ))}
            </ul>
          </section>
        ))}
      </div>
    </Container>
  );
}
