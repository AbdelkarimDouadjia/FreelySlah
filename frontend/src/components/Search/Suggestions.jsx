import PropTypes from "prop-types";
import { FiShoppingBag } from "react-icons/fi";
import CategoryIcon from "../CategoryIcon.jsx";
import { t, N_ } from "../../i18n";

const HEADS = { trade: N_("Categories"), service: N_("Services"), product: N_("Products") };

/** The list under a search box: categories, then real listings. The input keeps the focus; `active` is the row the arrow keys are on. */
export default function Suggestions({ id, items, active, onPick, onHover }) {
  return (
    <ul id={id} role="listbox" aria-label={t("Suggestions")} className="suggest">
      {items.map((item, i) => (
        <li key={item.id} role="presentation">
          {item.kind !== items[i - 1]?.kind && <p className="suggest-head" aria-hidden="true">{t(HEADS[item.kind])}</p>}
          <div role="option" id={`${id}-${i}`} aria-selected={i === active} className="suggest-row"
            onMouseEnter={() => onHover(i)} onMouseDown={(e) => e.preventDefault()} onClick={() => onPick(item)}>
            <span className="suggest-icon">{item.kind === "product" ? <FiShoppingBag aria-hidden="true" /> : <CategoryIcon category={item.category} />}</span>
            <span className="suggest-text"><b dir="auto">{item.label}</b><small>{item.hint}</small></span>
          </div>
        </li>
      ))}
    </ul>
  );
}
Suggestions.propTypes = { id: PropTypes.string, items: PropTypes.array, active: PropTypes.number, onPick: PropTypes.func, onHover: PropTypes.func };
