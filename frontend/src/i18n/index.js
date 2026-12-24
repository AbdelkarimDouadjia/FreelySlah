// Interface languages: English, French and Arabic (right to left).
// Keys are the English text itself, so a string without a translation shows in English and pages can
// be translated one at a time (npm run i18n:check lists what is missing). Plurals use i18next's
// suffixes (_one, _other; Arabic also _zero, _two, _few, _many).
import "../utils/safeStorage"; // first: the language is the first thing read from storage
import i18n from "i18next";
import { initReactI18next } from "react-i18next";
import en from "./en.json"; // plurals only: the keys are the English text
import { typeset } from "./typeset.js";

// Only the language in use is downloaded
const TEXTS = { fr: () => import("./fr.json"), ar: () => import("./ar.json") };

export const LANGUAGES = [
  { code: "en", label: "English", dir: "ltr", intl: "en-GB" },
  { code: "fr", label: "Français", dir: "ltr", intl: "fr-DZ" },
  { code: "ar", label: "العربية", dir: "rtl", intl: "ar-DZ" },
];
const STORAGE_KEY = "lang";
const remember = (code) => {
  try {
    localStorage.setItem(STORAGE_KEY, code);
  } catch {
    /* private mode */
  }
};

const initial = () => {
  // ?lang=fr comes from search results, which list each language's version of a page
  const asked = typeof location !== "undefined" && new URLSearchParams(location.search).get("lang");
  if (LANGUAGES.some((l) => l.code === asked)) {
    remember(asked);
    return asked;
  }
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
  resources: { en: { translation: en } },
  partialBundledLanguages: true,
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
  remember(code);
});

const loadTexts = async (code) => {
  if (!TEXTS[code] || i18n.hasResourceBundle(code, "translation")) return;
  i18n.addResourceBundle(code, "translation", typeset(code, (await TEXTS[code]()).default));
};
/** Resolves when the first language's texts are there; the app renders after it (main.jsx). */
export const ready = loadTexts(i18n.language).catch(() => {}); // offline: the English keys still show

let wanted = "";
/** The choice is kept at once, so it holds even if the visitor moves on before the texts arrive. */
export const setLanguage = async (code) => {
  wanted = code;
  remember(code);
  try {
    await loadTexts(code);
  } catch {
    return; // connection lost: the page stays as it is, the next one tries again
  }
  if (wanted === code) await i18n.changeLanguage(code); // not if another language was chosen meanwhile
};
export const t = (...args) => i18n.t(...args);
/** Marks a string for translation where it is defined (module-level maps); translate it where it renders. */
export const N_ = (s) => s;
export default i18n;
