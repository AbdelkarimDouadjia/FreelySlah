# Finding services, products and talent near the client

**Requirement R5 in the abstract:** "find services and products closest to the client".

## What exists

- **Distance between wilayas.** `api/config/geo.js` holds the coordinates of the capital of each of the 58 wilayas. Distances between them are great-circle distances, in km. They were checked against known straight-line references (in `tests/geo.test.js`):
  - Algiers–Oran ≈ 350 km;
  - Algiers–Constantine ≈ 320 km;
  - Algiers–Blida ≈ 40 km.
- **Recognising wilaya names.** English, French and Arabic names, common alternative spellings (alger, bejaia, sba…), and "district, wilaya" text all resolve to a wilaya.
- **Listing search.** It works for services (`GET /api/gigs`), products (`GET /api/products`) and talent (`GET /api/users`):
  - `?near=<wilaya>` adds `distanceKm` to every result. Results come nearest first, unless the client chose another sort.
  - `?near=<wilaya>&radius=<km>` keeps only results whose wilaya capital is within that radius.
  - Results with an unknown location come last, or are excluded when a radius is set.
  - The old `?location=<wilaya>` exact filter still works.
  - The search runs as one aggregation that returns ids and distances in order. The documents are then loaded with the model's usual projection and serialisation, so private user fields stay hidden; a test checks this. Paging and `X-Total-Count` work as before.
- **Interface** (FindService, FindProduct, FindTalent):
  - a wilaya, then "This wilaya only", "Within 50 / 100 / 200 / 500 km" or "Anywhere, nearest first";
  - "📍 Near me" uses the wilaya on the profile with 100 km;
  - "Nearest first" sort;
  - "≈ 38 km" on cards;
  - a note that distances are straight lines between wilaya capitals.
- **Matching.** Location now counts by distance, not only same wilaya.
  - Before, the hybrid ranking added the location weight only for the same wilaya.
  - Now the weight decays with distance: `1 / (1 + d / half)`.
  - `half` is 60 km for on-site work (plumbing, tailoring…) and 150 km for remote work.
  - As a result, a plumber in Blida now ranks above an otherwise equal plumber in Oran for a job in Algiers. Before, both scored the same.

## Why this design

- **Accounts store a wilaya, not an address or GPS position.** Asking users for their precise location would mean a new privacy question and a form change. Wilaya-to-wilaya distance needs neither and is enough to answer "who is reasonably close?".
- **No MongoDB geospatial index.** With 58 possible locations, a precomputed distance table inside the aggregation is exact for this model and needs no data migration or schema change.

## Limits (honest)

- **Distances are straight lines between wilaya capitals, not road distances or travel times.**
  - Road distance is usually 1.2–1.5 times longer in the north, and much longer in the south.
  - Two people in the same large wilaya (Djelfa, Tamanrasset…) count as 0 km apart, even though they may be hundreds of km apart.
  - Two neighbours on either side of a wilaya border count as the distance between the two capitals.
- **Coordinates are approximate** (about 1 km) and were entered by hand. They cover the 58 wilayas in the current catalog. If the administrative map changes, both `WILAYAS` and `WILAYA_SEATS` need updating.
- **Locations are a copy.** Products keep the location typed by the seller. Services copy the seller's wilaya when they are created. Text that isn't a recognised wilaya ("Algeria") has no distance.
- **The matching evaluation cannot show a gain.** Its labels only know "same wilaya". With the decay, dev nDCG@10 for the hybrid ranking went from 0.994 to 0.993; test is unchanged. The neighbour-first behaviour is checked by a unit test, not measured on real outcomes.
- **No commune level and no map view.**

## Tests

- `api/tests/geo.test.js` (5 tests):
  - distance references and symmetry;
  - name recognition;
  - ranking decay;
  - radius filter, order, paging and the "explicit sort wins" rule for services;
  - products and talent with Arabic stored names and private fields hidden.
- `e2e/geo.mjs` (6 steps, in CI): radius, order, anywhere, this wilaya only, talent, and "Near me" for the demo client in Aïn Defla.
