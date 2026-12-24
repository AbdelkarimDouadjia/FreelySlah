import PropTypes from "prop-types";
import { FaHeart, FaRegHeart } from "react-icons/fa";
import { useSaved } from "../context/SavedContext.jsx";
import { t } from "../i18n";

/** Heart on a card (over the picture) or, with `label`, a button in a page. kind: gigs, products or users. */
export default function SaveButton({ kind, id, name, label = false, className = "" }) {
  const { isSaved, toggle } = useSaved();
  const on = isSaved(kind, id);
  const text = on ? t("Saved") : t("Save");
  return (
    <button type="button" className={`${label ? "save-text" : "save-heart"} ${className}`} aria-pressed={on} data-testid="save"
      aria-label={label ? undefined : t("Save {{name}}", { name })} title={text} onClick={() => toggle(kind, id)}>
      {on ? <FaHeart aria-hidden="true" /> : <FaRegHeart aria-hidden="true" />}
      {label && <span>{text}</span>}
    </button>
  );
}
SaveButton.propTypes = { kind: PropTypes.oneOf(["gigs", "products", "users"]).isRequired, id: PropTypes.string.isRequired, name: PropTypes.string, label: PropTypes.bool, className: PropTypes.string };
