import "./search.css";
import { useState } from "react";
import PropTypes from "prop-types";
import { useNavigate } from "react-router-dom";
import { FiSearch } from "react-icons/fi";
import useSuggest from "../../hooks/useSuggest";
import Suggestions from "./Suggestions.jsx";
import useCombobox from "./useCombobox";
import { t } from "../../i18n";

/** A search bar with live suggestions. Without `onSearch` it opens the services list. */
export default function SearchField({ value = "", onSearch, placeholder, large = false, live = true }) {
  const navigate = useNavigate();
  const [text, setText] = useState(value);
  const [seen, setSeen] = useState(value);
  if (value !== seen) { // the address changed (back button, a cleared filter): follow it
    setSeen(value);
    setText(value);
  }
  const [open, setOpen] = useState(false);
  const { items } = useSuggest(live ? text : "");
  const pick = (item) => {
    setOpen(false);
    navigate(item.to);
  };
  const box = useCombobox({ items, open, onPick: pick, onClose: () => setOpen(false) });
  const submit = (e) => {
    e.preventDefault();
    setOpen(false);
    const q = text.trim();
    if (onSearch) onSearch(q);
    else navigate(`/findservice${q ? `?search=${encodeURIComponent(q)}` : ""}`);
  };
  const label = placeholder || t("What service are you looking for?");
  return (
    <form role="search" onSubmit={submit} className={`search-field ${large ? "is-large" : ""}`}
      onBlur={(e) => !e.currentTarget.contains(e.relatedTarget) && setOpen(false)}>
      <FiSearch aria-hidden="true" />
      <input type="search" value={text} aria-label={label} placeholder={label} enterKeyHint="search"
        onChange={(e) => { setText(e.target.value); setOpen(true); }} onFocus={() => setOpen(true)} {...box.inputProps} />
      <button type="submit" className="btn-primary">{t("Search")}</button>
      {box.shown && <div className="search-pop"><Suggestions id={box.id} items={items} active={box.active} onHover={box.setActive} onPick={pick} /></div>}
    </form>
  );
}
SearchField.propTypes = { value: PropTypes.string, onSearch: PropTypes.func, placeholder: PropTypes.string, large: PropTypes.bool, live: PropTypes.bool };
