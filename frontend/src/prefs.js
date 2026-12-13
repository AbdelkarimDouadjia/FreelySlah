// Region preferences, kept apart from the interface language (i18n/index.js owns that).
//   country  - where the visitor is; decides whether local, on-site services are offered
//   currency - the display currency; contracts and payments keep their own currency
// Only what actually works is offered: Algeria is the one market with local services and
// payments (DZD). Elsewhere, people can browse and work remotely.
import { useSyncExternalStore } from "react";
import { N_ } from "./i18n";

export const MARKETS = [
  { code: "DZ", name: N_("Algeria"), local: true, currencies: ["DZD"] },
  { code: "XX", name: N_("Another country"), local: false, currencies: ["DZD"] },
];
export const CURRENCIES = [{ code: "DZD", name: N_("Algerian dinar") }];

const KEY = "prefs";
const DEFAULTS = { country: "DZ", currency: "DZD" };
const listeners = new Set();

const read = () => {
  try {
    const saved = JSON.parse(localStorage.getItem(KEY) || "{}");
    const country = MARKETS.some((m) => m.code === saved.country) ? saved.country : DEFAULTS.country;
    const currency = CURRENCIES.some((c) => c.code === saved.currency) ? saved.currency : DEFAULTS.currency;
    return { country, currency };
  } catch {
    return DEFAULTS;
  }
};

let current = typeof localStorage === "undefined" ? DEFAULTS : read();

export const setPrefs = (patch) => {
  current = { ...current, ...patch };
  try {
    localStorage.setItem(KEY, JSON.stringify(current));
  } catch {
    /* private mode: kept for this visit only */
  }
  listeners.forEach((l) => l());
};

const subscribe = (l) => {
  listeners.add(l);
  return () => listeners.delete(l);
};

export const usePrefs = () => useSyncExternalStore(subscribe, () => current, () => DEFAULTS);
export const marketOf = (code) => MARKETS.find((m) => m.code === code) || MARKETS[0];
