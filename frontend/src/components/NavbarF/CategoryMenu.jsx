import { useState } from "react";
import PropTypes from "prop-types";
import { Link } from "react-router-dom";
import { FiArrowRight, FiChevronRight } from "react-icons/fi";
import CategoryIcon from "../CategoryIcon.jsx";
import { CATEGORIES, slugify } from "../../constants/catalog";
import { t } from "../../i18n";

const NAMES = Object.keys(CATEGORIES);

/** Every category with its trades, in the header. Categories are links too: the panel only previews them. */
export default function CategoryMenu({ onNavigate }) {
  const [current, setCurrent] = useState(NAMES[0]);
  return (
    <div className="mega" onClick={(e) => e.target.closest("a") && onNavigate()}>
      <div className="mega-side">
        {NAMES.map((name) => (
          <Link key={name} to={`/services/${slugify(name)}`} data-on={current === name || undefined}
            onMouseEnter={() => setCurrent(name)} onFocus={() => setCurrent(name)}>
            <CategoryIcon category={name} /><span>{t(name)}</span><FiChevronRight aria-hidden="true" className="flip-rtl" />
          </Link>
        ))}
      </div>
      <div className="mega-main">
        <div className="mega-head">
          <b>{t(current)}</b>
          <Link to="/services">{t("All categories")} <FiArrowRight aria-hidden="true" className="flip-rtl" /></Link>
        </div>
        <div className="mega-trades">
          {CATEGORIES[current].map((sub) => <Link key={sub} to={`/services/${slugify(sub)}`}>{t(sub)}</Link>)}
        </div>
      </div>
    </div>
  );
}
CategoryMenu.propTypes = { onNavigate: PropTypes.func.isRequired };
