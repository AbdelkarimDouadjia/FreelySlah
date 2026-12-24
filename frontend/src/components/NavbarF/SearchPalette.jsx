// Site search as a command palette: one button in the header, "/" or Ctrl/⌘+K from anywhere.
// Typing proposes categories and real listings; Enter searches the chosen section.
import "../Search/search.css";
import { useEffect, useRef, useState } from "react";
import PropTypes from "prop-types";
import { useNavigate } from "react-router-dom";
import { FiSearch, FiArrowRight, FiClock, FiCornerDownLeft } from "react-icons/fi";
import useSuggest from "../../hooks/useSuggest";
import useCombobox from "../Search/useCombobox";
import Suggestions from "../Search/Suggestions.jsx";
import { t, N_ } from "../../i18n";

const TARGETS = [
  { id: "Services", path: "/findservice", hint: N_("Fixed-price services, online or on site") },
  { id: "Talent", path: "/findtalent", hint: N_("Freelancers by skill and wilaya") },
  { id: "Projects", path: "/findjob", hint: N_("Open projects looking for people") },
  { id: "Products", path: "/findproduct", hint: N_("Products from local shops") },
];
const QUICK = [
  [N_("All categories"), "/services"],
  [N_("Start a project"), "/createproject"],
  [N_("Explore AI agents"), "/agents"],
  [N_("Services near you"), "/findservice?mode=onsite"],
  [N_("Find a supervisor"), "/supervisors"],
  [N_("Help centre"), "/help"],
];

const RECENT = "recent-searches";
const readRecent = () => {
  try {
    const v = JSON.parse(localStorage.getItem(RECENT));
    return Array.isArray(v) ? v.filter((x) => typeof x?.q === "string" && TARGETS.some((tg) => tg.id === x.target)).slice(0, 4) : [];
  } catch {
    return [];
  }
};

export default function SearchPalette({ open, onClose }) {
  const navigate = useNavigate();
  const dialog = useRef(null);
  const input = useRef(null);
  const [q, setQ] = useState("");
  const [target, setTarget] = useState("Services");
  const [recent, setRecent] = useState(readRecent);

  useEffect(() => {
    const d = dialog.current;
    if (!d) return;
    if (open && !d.open) {
      d.showModal();
      setRecent(readRecent());
      setTimeout(() => input.current?.focus(), 30);
    } else if (!open && d.open) d.close();
  }, [open]);

  const { items } = useSuggest(open ? q : "");
  const go = (path) => {
    onClose();
    setQ("");
    navigate(path);
  };
  const box = useCombobox({ items, open, onPick: (item) => go(item.to) });

  const search = (text, where) => {
    if (text) {
      try {
        localStorage.setItem(RECENT, JSON.stringify([{ q: text, target: where }, ...readRecent().filter((x) => x.q !== text)].slice(0, 4)));
      } catch {
        /* private mode */
      }
    }
    go(`${TARGETS.find((x) => x.id === where).path}${text ? `?search=${encodeURIComponent(text)}` : ""}`);
  };
  const submit = (e) => {
    e.preventDefault();
    search(q.trim(), target);
  };
  const forget = () => {
    localStorage.removeItem(RECENT);
    setRecent([]);
  };

  return (
    <dialog ref={dialog} className="palette" aria-label={t("Search FreelySlah")} onClose={onClose}
      onClick={(e) => e.target === dialog.current && onClose()}>
      <form onSubmit={submit} className="palette-box">
        <div className="palette-input">
          <FiSearch aria-hidden="true" />
          <input ref={input} type="search" value={q} onChange={(e) => setQ(e.target.value)} aria-label={t("Search")} enterKeyHint="search"
            placeholder={t("Search services, people, projects…")} {...box.inputProps} />
          <button type="button" className="palette-esc" onClick={onClose} aria-label={t("Close")}><kbd aria-hidden="true">{"Esc"}</kbd></button>
        </div>
        <div className="palette-targets" role="radiogroup" aria-label={t("Search in")}>
          {TARGETS.map((tg) => (
            <button key={tg.id} type="button" role="radio" aria-checked={target === tg.id} onClick={() => { setTarget(tg.id); input.current?.focus(); }}>
              <b>{t(tg.id)}</b>
              {!box.shown && <span>{t(tg.hint)}</span>}
            </button>
          ))}
        </div>
        <button type="submit" className="palette-go">
          {q.trim() ? t("Search “{{q}}” in {{where}}", { q: q.trim(), where: t(target) }) : t("Browse {{where}}", { where: t(target) })}
          <FiCornerDownLeft aria-hidden="true" />
        </button>
        {box.shown ? (
          <div className="palette-list"><Suggestions id={box.id} items={items} active={box.active} onHover={box.setActive} onPick={(item) => go(item.to)} /></div>
        ) : (
          <div className="palette-list">
            {recent.length > 0 && (
              <>
                <p className="palette-label">{t("Recent searches")} <button type="button" onClick={forget}>{t("Clear")}</button></p>
                <ul className="palette-quick">
                  {recent.map((r) => (
                    <li key={r.q}><button type="button" onClick={() => search(r.q, r.target)}><span><FiClock aria-hidden="true" /> <bdi>{r.q}</bdi></span><small>{t(r.target)}</small></button></li>
                  ))}
                </ul>
              </>
            )}
            <p className="palette-label">{t("Quick links")}</p>
            <ul className="palette-quick">
              {QUICK.map(([label, path]) => (
                <li key={path}><button type="button" onClick={() => go(path)}>{t(label)}<FiArrowRight aria-hidden="true" /></button></li>
              ))}
            </ul>
          </div>
        )}
      </form>
    </dialog>
  );
}
SearchPalette.propTypes = { open: PropTypes.bool, onClose: PropTypes.func };
