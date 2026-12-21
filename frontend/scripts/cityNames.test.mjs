import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { cityNames } from "../cityNames.mjs";

test("the location picker preserves country and state membership without shipping coordinates", () => {
  const plugin = cityNames();
  const load = id => plugin.load(plugin.resolveId(id));
  const manifest = load("virtual:city-names");
  const source = JSON.parse(readFileSync(new URL("../node_modules/country-state-city/lib/assets/city.json", import.meta.url)));
  const expected = new Map();
  for (const [name, country, state] of source) {
    if (!expected.has(country)) expected.set(country, {});
    (expected.get(country)[state] ??= []).push(name);
  }
  assert.ok(expected.has("DZ"));
  assert.ok(!manifest.includes("Algiers"));
  for (const [country, states] of expected) {
    const id = "virtual:city-names/" + country;
    assert.ok(manifest.includes('import("' + id + '")'));
    for (const names of Object.values(states)) names.sort();
    const actual = JSON.parse(load(id).slice("export default ".length, -1));
    assert.deepEqual(actual, states);
  }
});
