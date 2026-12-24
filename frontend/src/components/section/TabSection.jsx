import { Link } from "react-router-dom";
import PropTypes from "prop-types";
import CategoryIcon from "../CategoryIcon.jsx";
import { CATEGORIES, slugify } from "../../constants/catalog";
import { t } from "../../i18n";
import "../cards/directory.css";

/** Categories in one scrolling row. */
export default function TabSection({ current }) {
  return (
    <nav className="trade-strip" aria-label={t("Categories")}>
      <Link to="/services">{t("All categories")}</Link>
      {Object.keys(CATEGORIES).map((name) => (
        <Link key={name} to={`/services/${slugify(name)}`} aria-current={current === name ? "true" : undefined}><CategoryIcon category={name} />{t(name)}</Link>
      ))}
    </nav>
  );
}
TabSection.propTypes = { current: PropTypes.string };
