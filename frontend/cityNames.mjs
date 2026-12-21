import { readFileSync } from "node:fs";

// Split the installed dataset once. The browser only needs names for one country.
export function cityNames() {
  const id = "virtual:city-names";
  let countries;
  return {
    name: "freely-city-names",
    resolveId(source) {
      if (source === id || /^virtual:city-names\/[A-Z]{2}$/.test(source)) return "\0" + source;
    },
    load(source) {
      if (!source.startsWith("\0" + id)) return;
      if (!countries) {
        countries = new Map();
        const file = new URL("./node_modules/country-state-city/lib/assets/city.json", import.meta.url);
        for (const [name, country, state] of JSON.parse(readFileSync(file, "utf8"))) {
          if (!/^[A-Z]{2}$/.test(country)) throw new Error("Unexpected country code in city data");
          if (!countries.has(country)) countries.set(country, Object.create(null));
          const region = countries.get(country);
          (region[state] ??= []).push(name);
        }
        for (const region of countries.values()) {
          for (const names of Object.values(region)) names.sort();
        }
      }
      if (source === "\0" + id) {
        const entries = Array.from(countries.keys(), code => `${code}: () => import("${id}/${code}")`);
        return `export default { ${entries.join(",")} };`;
      }
      return "export default " + JSON.stringify(countries.get(source.slice(-2))) + ";";
    },
  };
}
