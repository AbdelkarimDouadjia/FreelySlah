// Imported first by i18n/index.js: the built site runs that file before main.jsx. Some browsers block storage (cookies switched off, strict privacy settings) or
// have none left. The site then keeps its data in memory: it works until the tab closes, instead of not
// opening at all. Everything else can use localStorage and sessionStorage as usual.
const PROBE = "storage-check";

const memory = (known) => {
  const data = new Map(known);
  return {
    getItem: (k) => data.get(String(k)) ?? null,
    setItem: (k, v) => { data.set(String(k), String(v)); },
    removeItem: (k) => { data.delete(String(k)); },
    clear: () => data.clear(),
    key: (i) => [...data.keys()][i] ?? null,
    get length() { return data.size; },
  };
};

/** What can still be read, when only writing fails (storage is full). */
const readable = (name) => {
  try {
    const store = window[name];
    return Array.from({ length: store.length }, (_, i) => store.key(i)).map((k) => [k, store.getItem(k)]);
  } catch {
    return [];
  }
};

for (const name of ["localStorage", "sessionStorage"]) {
  try {
    window[name].setItem(PROBE, "1");
    window[name].removeItem(PROBE);
  } catch {
    Object.defineProperty(window, name, { configurable: true, value: memory(readable(name)) });
  }
}
