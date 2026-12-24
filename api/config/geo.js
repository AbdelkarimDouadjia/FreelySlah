// Distance between wilayas, from the coordinates of each wilaya's seat
// (chef-lieu). Accounts store a wilaya, not an address, so distances are
// seat-to-seat great-circle approximations: good for "within ~100 km" and for
// ordering results, not for delivery quotes. Road distance is typically
// 1.2–1.5× longer in the north and much more in the south.
import { WILAYAS, WILAYAS_AR } from "./catalog.js";

// [lat, lon] of each seat, in WILAYAS order (official numbering 1–69).
export const WILAYA_SEATS = [
  [27.874, -0.294], [36.165, 1.335], [33.800, 2.865], [35.875, 7.114], [35.556, 6.174], // 1–5
  [36.751, 5.056], [34.850, 5.728], [31.617, -2.217], [36.470, 2.828], [36.375, 3.902], // 6–10
  [22.785, 5.523], [35.404, 8.124], [34.878, -1.315], [35.371, 1.317], [36.712, 4.046], // 11–15
  [36.754, 3.059], [34.673, 3.263], [36.820, 5.766], [36.190, 5.414], [34.830, 0.152], // 16–20
  [36.876, 6.909], [35.190, -0.630], [36.900, 7.766], [36.462, 7.426], [36.365, 6.615], // 21–25
  [36.264, 2.753], [35.931, 0.089], [35.706, 4.542], [35.397, 0.140], [31.949, 5.325], // 26–30
  [35.697, -0.633], [33.683, 1.020], [26.483, 8.467], [36.073, 4.761], [36.766, 3.477], // 31–35
  [36.767, 8.313], [27.674, -8.147], [35.607, 1.811], [33.368, 6.867], [35.436, 7.143], // 36–40
  [36.286, 7.951], [36.589, 2.447], [36.450, 6.264], [36.264, 1.968], [33.267, -0.317], // 41–45
  [35.297, -1.140], [32.490, 3.674], [35.737, 0.556], [29.263, 0.231], [21.328, 0.948], // 46–50
  [34.418, 5.066], [30.131, -2.167], [27.197, 2.483], [19.567, 5.767], [33.106, 6.064], // 51–55
  [24.554, 9.485], [33.950, 5.920], [30.583, 2.883], [34.114, 2.097], [35.397, 5.366], // 56–60
  [35.217, 5.710], [34.749, 8.058], [34.223, -1.256], [35.217, 2.317], [35.449, 2.904], // 61–65
  [34.167, 3.500], [35.886, 2.751], [35.219, 4.182], [32.899, 0.544], //                  66–69
];

const fold = (s) =>
  String(s || "")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[’'`-]/g, " ")
    .replace(/\s+/g, " ")
    .trim();

const INDEX = new Map();
WILAYAS.forEach((w, i) => {
  INDEX.set(fold(w), i);
  INDEX.set(fold(WILAYAS_AR[i]), i);
});
// Common alternative spellings
for (const [alias, name] of [
  ["alger", "Algiers"], ["algiers", "Algiers"], ["el djazair", "Algiers"], ["الجزائر", "Algiers"],
  ["bejaia", "Béjaïa"], ["bougie", "Béjaïa"], ["setif", "Sétif"], ["tebessa", "Tébessa"],
  ["msila", "M'Sila"], ["bba", "Bordj Bou Arréridj"], ["sba", "Sidi Bel Abbès"], ["sidi bel abbes", "Sidi Bel Abbès"],
  ["tamanghasset", "Tamanrasset"], ["ghardaia", "Ghardaïa"], ["naama", "Naâma"], ["ain defla", "Aïn Defla"],
  ["ain temouchent", "Aïn Témouchent"], ["el meghaier", "El M'Ghair"], ["el mghair", "El M'Ghair"], ["el golea", "El Meniaa"],
  ["beni abbes", "Béni Abbès"], ["boumerdes", "Boumerdès"], ["medea", "Médéa"], ["saida", "Saïda"], ["ain ouessara", "Aïn Oussera"], ["ain oussara", "Aïn Oussera"],
  ["boussaada", "Bou Saâda"], ["bousaada", "Bou Saâda"], ["el bayadh sidi cheikh", "El Abiodh Sidi Cheikh"], ["el abiod sidi cheikh", "El Abiodh Sidi Cheikh"],
]) {
  INDEX.set(fold(alias), WILAYAS.indexOf(name));
}

/** Canonical wilaya name for free text ("alger", "Algiers, Bab Ezzouar", "وهران"), or null. */
export function canonicalWilaya(text) {
  const f = fold(text);
  if (!f) return null;
  if (INDEX.has(f)) return WILAYAS[INDEX.get(f)];
  // "City, Wilaya" or "Wilaya - district": try each part
  for (const part of f.split(/[,/|(]/)) {
    const p = part.replace(/\)/g, "").trim();
    if (INDEX.has(p)) return WILAYAS[INDEX.get(p)];
  }
  return null;
}

const R = 6371; // km
const rad = (d) => (d * Math.PI) / 180;

/** Great-circle distance in km between two wilaya seats (null if either is unknown). */
export function distanceKm(a, b) {
  const ia = WILAYAS.indexOf(canonicalWilaya(a));
  const ib = WILAYAS.indexOf(canonicalWilaya(b));
  if (ia < 0 || ib < 0) return null;
  if (ia === ib) return 0;
  const [la1, lo1] = WILAYA_SEATS[ia];
  const [la2, lo2] = WILAYA_SEATS[ib];
  const h = Math.sin(rad(la2 - la1) / 2) ** 2 + Math.cos(rad(la1)) * Math.cos(rad(la2)) * Math.sin(rad(lo2 - lo1) / 2) ** 2;
  return Math.round(2 * R * Math.asin(Math.sqrt(h)));
}

/** Distances from one wilaya to all of them, in WILAYAS order. */
export const distancesFrom = (origin) => WILAYAS.map((w) => distanceKm(origin, w));

/** Wilayas whose seat is within `km` of the origin's seat, nearest first. */
export function wilayasWithin(origin, km) {
  const d = distancesFrom(origin);
  return WILAYAS.map((w, i) => [w, d[i]])
    .filter(([, x]) => x !== null && x <= km)
    .sort((a, b) => a[1] - b[1])
    .map(([w]) => w);
}

/**
 * Proximity score in [0, 1] for ranking: 1 in the same wilaya, decaying with
 * distance (half at `halfKm`). Unknown location scores 0.
 */
export function proximity(a, b, halfKm = 150) {
  const d = distanceKm(a, b);
  if (d === null) return 0;
  return 1 / (1 + d / halfKm);
}

/**
 * Parse ?near=<wilaya>&radius=<km> from a query. Returns null when absent or
 * unknown; otherwise { origin, radius, names } where names are the wilayas a
 * listing filter should accept (all spellings stored in the database).
 */
export function parseNear(q) {
  const origin = canonicalWilaya(q.near);
  if (!origin) return null;
  const r = Number(q.radius);
  const radius = Number.isFinite(r) && r >= 0 ? Math.min(r, 3000) : null;
  const names = radius === null ? WILAYAS : wilayasWithin(origin, radius);
  return { origin, radius, names };
}

/**
 * $addFields stage giving `distanceKm` from the origin to a document's wilaya,
 * read from the first of `fields` that holds a known wilaya (English name in
 * any case, or Arabic). Unknown locations get distanceKm null and _geoUnknown 1
 * so that a sort can put them last.
 */
export function distanceStage(origin, fields) {
  const dist = distancesFrom(origin);
  const keys = [...WILAYAS.map((w) => w.toLowerCase()), ...WILAYAS_AR];
  const vals = [...dist, ...dist];
  const idx = (f) => ({ $indexOfArray: [keys, { $toLower: { $trim: { input: { $ifNull: [`$${f}`, ""] } } } }] });
  const [first, ...rest] = [].concat(fields);
  const pick = rest.reduce((acc, f) => ({ $cond: [{ $gte: [acc, 0] }, acc, idx(f)] }), idx(first));
  return [
    { $addFields: { _geoIdx: pick } },
    {
      $addFields: {
        distanceKm: { $cond: [{ $gte: ["$_geoIdx", 0] }, { $arrayElemAt: [vals, "$_geoIdx"] }, null] },
        _geoUnknown: { $cond: [{ $gte: ["$_geoIdx", 0] }, 0, 1] },
      },
    },
  ];
}

/** Case-insensitive filter matching any of the given wilaya names (English or Arabic). */
export function wilayaIn(names) {
  const all = names.flatMap((w) => [w, WILAYAS_AR[WILAYAS.indexOf(w)]]);
  const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return new RegExp(`^\\s*(${all.map(esc).join("|")})\\s*$`, "i");
}
