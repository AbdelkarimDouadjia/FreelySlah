import { useEffect, useId, useRef, useState } from "react";
import PropTypes from "prop-types";
import { useTranslation } from "react-i18next";
import { FiGlobe, FiChevronDown } from "react-icons/fi";
import LanguageSwitcher from "./LanguageSwitcher.jsx";
import { CURRENCIES, MARKETS, marketOf, setPrefs, usePrefs } from "../prefs";

/** Country, language and display currency: three separate choices, each saying what it changes. */
export function PreferenceFields({ compact = false }) {
  const { t } = useTranslation();
  const prefs = usePrefs();
  const id = useId();
  const market = marketOf(prefs.country);
  return (
    <div className={`prefs-fields${compact ? " is-compact" : ""}`}>
      <label htmlFor={`${id}-country`}>
        <span>{t("Country")}</span>
        <select id={`${id}-country`} value={prefs.country} onChange={(e) => setPrefs({ country: e.target.value })}>
          {MARKETS.map((m) => <option key={m.code} value={m.code}>{t(m.name)}</option>)}
        </select>
      </label>
      <label>
        <span>{t("Language")}</span>
        <LanguageSwitcher />
      </label>
      <label htmlFor={`${id}-currency`}>
        <span>{t("Display currency")}</span>
        <select id={`${id}-currency`} value={prefs.currency} onChange={(e) => setPrefs({ currency: e.target.value })}>
          {CURRENCIES.filter((c) => market.currencies.includes(c.code)).map((c) => <option key={c.code} value={c.code}>{c.code} · {t(c.name)}</option>)}
        </select>
      </label>
      <p className="prefs-note">
        {market.local
          ? t("Local services are available in Algeria. Payments are in demo mode only (DZD).")
          : t("Outside Algeria you can browse and work remotely. Local services and payments are not available in your country yet.")}
      </p>
    </div>
  );
}
PreferenceFields.propTypes = { compact: PropTypes.bool };

/** The header's globe button: shows the current choices and opens the fields in a popover. */
export default function PreferencesMenu({ className = "" }) {
  const { t, i18n } = useTranslation();
  const prefs = usePrefs();
  const [open, setOpen] = useState(false);
  const box = useRef(null);
  const button = useRef(null);
  const panelId = useId();

  useEffect(() => {
    if (!open) return undefined;
    const outside = (e) => !box.current?.contains(e.target) && setOpen(false);
    const escape = (e) => {
      if (e.key !== "Escape") return;
      setOpen(false);
      button.current?.focus();
    };
    document.addEventListener("mousedown", outside);
    document.addEventListener("focusin", outside);
    document.addEventListener("keydown", escape);
    return () => {
      document.removeEventListener("mousedown", outside);
      document.removeEventListener("focusin", outside);
      document.removeEventListener("keydown", escape);
    };
  }, [open]);

  return (
    <div className={`prefs ${className}`} ref={box}>
      <button
        ref={button}
        type="button"
        className="prefs-button"
        aria-expanded={open}
        aria-controls={panelId}
        onClick={() => setOpen((o) => !o)}
      >
        <FiGlobe aria-hidden="true" />
        <span className="sr-only">{t("Region and language")}: </span>
        <span className="prefs-label">{prefs.country === "DZ" ? "DZ" : t("Global")} · {i18n.language.toUpperCase()} · {prefs.currency}</span>
        <FiChevronDown aria-hidden="true" />
      </button>
      {open && (
        <div className="prefs-panel" id={panelId} role="group" aria-label={t("Region and language")}>
          <PreferenceFields compact />
        </div>
      )}
    </div>
  );
}
PreferencesMenu.propTypes = { className: PropTypes.string };
