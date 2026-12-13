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

const normalize = ({ country, currency } = {}) => {
  const market = MARKETS.find((m) => m.code === country) || MARKETS.find((m) => m.code === DEFAULTS.country);
  return { country: market.code, currency: market.currencies.includes(currency) ? currency : market.currencies[0] };
};

const read = () => {
  try {
    return normalize(JSON.parse(localStorage.getItem(KEY) || "{}"));
  } catch {
    return DEFAULTS;
  }
};

let current = read();

export const setPrefs = (patch) => {
  current = normalize({ ...current, ...patch });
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
