import { useTranslation } from "react-i18next";
import { LANGUAGES, setLanguage } from "../i18n";

/** Interface language picker (English, Français, العربية). */
const LanguageSwitcher = ({ className = "" }) => {
  const { i18n, t } = useTranslation();
  return (
    <select
      aria-label={t("Language")}
      data-testid="language"
      value={i18n.language}
      onChange={(e) => setLanguage(e.target.value)}
      className={`border border-gray-300 rounded-lg bg-white text-sm px-2 py-1.5 ${className}`}
    >
      {LANGUAGES.map((l) => (
        <option key={l.code} value={l.code} lang={l.code}>
          {l.label}
        </option>
      ))}
    </select>
  );
};

export default LanguageSwitcher;
