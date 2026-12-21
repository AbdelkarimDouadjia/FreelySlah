// Site search as a command palette: one button in the header, "/" or Ctrl/⌘+K from anywhere.
// Replaces the inline search box that pushed the header onto two lines on wide screens.
import { useEffect, useRef, useState } from "react";
import PropTypes from "prop-types";
import { useNavigate } from "react-router-dom";
import { FiSearch, FiArrowRight, FiCornerDownLeft } from "react-icons/fi";
import { t, N_ } from "../../i18n";

const TARGETS = [
  { id: "Services", path: "/findservice", hint: N_("Fixed-price services, online or on site") },
  { id: "Talent", path: "/findtalent", hint: N_("Freelancers by skill and wilaya") },
  { id: "Projects", path: "/findjob", hint: N_("Open projects looking for people") },
  { id: "Products", path: "/findproduct", hint: N_("Products from local shops") },
];
const QUICK = [
  [N_("Start a project"), "/createproject"],
  [N_("Explore AI agents"), "/agents"],
  [N_("Services near you"), "/findservice?mode=onsite"],
  [N_("Find a supervisor"), "/supervisors"],
  [N_("Help centre"), "/help"],
];

export default function SearchPalette({ open, onClose }) {
  const navigate = useNavigate();
  const dialog = useRef(null);
  const input = useRef(null);
  const [q, setQ] = useState("");
  const [target, setTarget] = useState("Services");

  useEffect(() => {
    const d = dialog.current;
    if (!d) return;
    if (open && !d.open) {
      d.showModal();
      setTimeout(() => input.current?.focus(), 30);
    } else if (!open && d.open) d.close();
  }, [open]);

  const go = (path) => {
    onClose();
    navigate(path);
  };
  const submit = (e) => {
    e.preventDefault();
    const tg = TARGETS.find((x) => x.id === target);
    go(`${tg.path}${q.trim() ? `?search=${encodeURIComponent(q.trim())}` : ""}`);
  };

  return (
    <dialog ref={dialog} className="palette" aria-label={t("Search FreelySlah")} onClose={onClose}
      onClick={(e) => e.target === dialog.current && onClose()}>
      <form onSubmit={submit} className="palette-box">
        <div className="palette-input">
          <FiSearch aria-hidden="true" />
          <input ref={input} type="search" value={q} onChange={(e) => setQ(e.target.value)} aria-label={t("Search")}
            placeholder={t("Search services, people, projects…")} />
          <kbd aria-hidden="true">{"Esc"}</kbd>
        </div>
        <div className="palette-targets" role="radiogroup" aria-label={t("Search in")}>
          {TARGETS.map((tg) => (
            <button key={tg.id} type="button" role="radio" aria-checked={target === tg.id} onClick={() => { setTarget(tg.id); input.current?.focus(); }}>
              <b>{t(tg.id)}</b>
              <span>{t(tg.hint)}</span>
            </button>
          ))}
        </div>
        <button type="submit" className="palette-go">
          {q.trim() ? t("Search “{{q}}” in {{where}}", { q: q.trim(), where: t(target) }) : t("Browse {{where}}", { where: t(target) })}
          <FiCornerDownLeft aria-hidden="true" />
        </button>
        <p className="palette-label">{t("Quick links")}</p>
        <ul className="palette-quick">
          {QUICK.map(([label, path]) => (
            <li key={path}><button type="button" onClick={() => go(path)}>{t(label)}<FiArrowRight aria-hidden="true" /></button></li>
          ))}
        </ul>
      </form>
    </dialog>
  );
}
SearchPalette.propTypes = { open: PropTypes.bool, onClose: PropTypes.func };
