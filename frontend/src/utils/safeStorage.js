// Imported first by i18n/index.js: the built site runs that file before main.jsx. Some browsers block storage (cookies switched off, strict privacy settings) or
// have none left. The site then keeps its data in memory: it works until the tab closes, instead of not
// opening at all. Everything else can use localStorage and sessionStorage as usual.
const PROBE = "storage-check";

const quietly = (fn) => {
  try {
    fn();
    return true;
  } catch {
    return false;
  }
};

/** `real` is the browser's own storage when only writing fails: what is changed or removed here must not stay there. */
const memory = (known, real) => {
  const data = new Map(known);
  return {
    getItem: (k) => data.get(String(k)) ?? null,
    setItem: (k, v) => {
      data.set(String(k), String(v));
      if (real && !quietly(() => real.setItem(k, v))) quietly(() => real.removeItem(k));
    },
    removeItem: (k) => {
      data.delete(String(k));
      if (real) quietly(() => real.removeItem(k));
    },
    clear: () => {
      data.clear();
      if (real) quietly(() => real.clear());
    },
    key: (i) => [...data.keys()][i] ?? null,
    get length() { return data.size; },
  };
};

/** The storage of a browser that is only full: still readable. */
const fullStore = (name) => {
  try {
    const store = window[name];
    return [Array.from({ length: store.length }, (_, i) => store.key(i)).map((k) => [k, store.getItem(k)]), store];
  } catch {
    return [];
  }
};

/** False when what is written is forgotten at the next reload. */
export const lasts = { localStorage: true, sessionStorage: true };

for (const name of ["localStorage", "sessionStorage"]) {
  try {
    window[name].setItem(PROBE, "1");
    window[name].removeItem(PROBE);
  } catch {
    lasts[name] = false;
    Object.defineProperty(window, name, { configurable: true, value: memory(...fullStore(name)) });
  }
}
