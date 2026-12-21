// Interface languages: English, French and Arabic (right to left).
// Keys are the English text itself, so a string without a translation shows in English and pages can
// be translated one at a time (npm run i18n:check lists what is missing). Plurals use i18next's
// suffixes (_one, _other; Arabic also _zero, _two, _few, _many).
import i18n from "i18next";
import { initReactI18next } from "react-i18next";
import fr from "./fr.json";
import ar from "./ar.json";
import en from "./en.json";

export const LANGUAGES = [
  { code: "en", label: "English", dir: "ltr", intl: "en-GB" },
  { code: "fr", label: "Français", dir: "ltr", intl: "fr-DZ" },
  { code: "ar", label: "العربية", dir: "rtl", intl: "ar-DZ" },
];
const STORAGE_KEY = "lang";

const initial = () => {
  const saved = typeof localStorage !== "undefined" && localStorage.getItem(STORAGE_KEY);
  if (LANGUAGES.some((l) => l.code === saved)) return saved;
  const nav = (typeof navigator !== "undefined" && navigator.language) || "en";
  return LANGUAGES.find((l) => nav.toLowerCase().startsWith(l.code))?.code || "en";
};

export const langInfo = (code = i18n.language) => LANGUAGES.find((l) => l.code === code) || LANGUAGES[0];

const applyToDocument = (code) => {
  if (typeof document === "undefined") return;
  const info = langInfo(code);
  document.documentElement.lang = info.code;
  document.documentElement.dir = info.dir;
};

i18n.use(initReactI18next).init({
  resources: { en: { translation: en }, fr: { translation: fr }, ar: { translation: ar } },
  lng: initial(),
  fallbackLng: "en",
  keySeparator: false,
  nsSeparator: false,
  returnEmptyString: false,
  interpolation: { escapeValue: false }, // React escapes
  react: { useSuspense: false },
});
applyToDocument(i18n.language);
i18n.on("languageChanged", (code) => {
  applyToDocument(code);
  try {
    localStorage.setItem(STORAGE_KEY, code);
  } catch {
    /* private mode */
  }
});

export const setLanguage = (code) => i18n.changeLanguage(code);
export const t = (...args) => i18n.t(...args);
/** Marks a string for translation where it is defined (module-level maps); translate it where it renders. */
export const N_ = (s) => s;
export default i18n;
