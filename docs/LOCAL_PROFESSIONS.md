# Local professions: craftsmen, builders, tradespeople

**Thesis requirement R16:** "traditional professionals (tailors, craftsmen, builders…) as well as digital freelancers".

Before this work, a plumber could list a service but nothing in the platform was built for that. There was:
- no way to say the work happens at the client's place, or how far the professional travels;
- no search for "who comes to my wilaya";
- no way to show that a professional holds a licence or certificate;
- AI routing that sent cleaning, events and mechanics to the wrong categories.

## What exists now

### Catalog

- "Construction & Crafts": Building, Plumbing, Electrical, Carpentry, Tailoring, Painting, Tiling, Welding & Ironwork, Aluminium & Glazing, Air Conditioning, Gas & Heating.
- New "Home & Local Services": Cleaning, Moving, Appliance Repair, Car Mechanics, Hairdressing & Beauty, Events & Catering, Gardening.
- Both are translated into French and Arabic.

### Requirements analysis

- The concept lexicon now routes every local trade to its own subcategory. Before, painting, tiling and welding were all filed under "Building", and cleaning was filed under "Cooking".
- New concepts: gas and heating, moving, appliance repair, hairdressing, gardening. Each has French, Arabic and Darija wording; for example "déménageur", "ترحيل", "شوفاج", "frigidaire".
- All of these mark the need as on site, so the analysis asks for the wilaya.
- The matching evaluation is unchanged by the remapping (identical metrics on dev and test).

### Services: where the work happens

Each service has these new fields:
- `serviceMode`:
  - `remote` (online);
  - `onsite` (the professional travels to the client);
  - `both` (workshop or client's place).
- `serviceRadiusKm`: how far the professional travels, from the capital of their wilaya. 0 means their own wilaya only.
- `priceOnQuote`: the first package is a paid visit and estimate.

Services in the two local categories default to on-site. The professional sets all three on the last step of the service form (create and edit).

### Search: "at my place"

- On FindService, choose "Where the work happens → At my place", then your wilaya.
- The API call is `GET /api/gigs?covers=<wilaya>`. It returns on-site services whose travel radius reaches that wilaya, nearest first. It uses the distance between wilaya capitals from [GEO_SEARCH.md](GEO_SEARCH.md).
- `?mode=onsite|remote` filters by where the work happens.
- Services with no known location are excluded. MongoDB treats `null ≤ n` as true, and a test caught this.

### Cards and the service page

- **Cards:** "🏠 Comes to you · up to 60 km", and "Visit from …" instead of "From …" when the price is a visit fee.
- **Service page:**
  - where the professional is based and how far they travel;
  - how quote pricing works: pay the agreed price through FreelySlah so it stays in escrow;
  - for trades where clients usually ask for a credential (Electrical, Gas & Heating, Building, Air Conditioning), a warning when the professional has no verified credential.

### Credentials, checked by an admin

1. **Declaring.** In Settings → Credentials, a professional declares a licence, approval (agrément), certificate, diploma or trade registration. They give the issuer, year, number, an optional uploaded document, and the trades it covers.
2. **Admin review.**
   - An admin reviews it under Admin → Credentials: open the document, check it with the issuer, then verify or reject it.
   - A rejection must say why; the professional is notified either way.
   - Reviews are recorded in the admin audit log. Admins cannot review their own credentials.
3. **What others see.**
   - Verified credentials appear on the public profile: title, issuer, year and trades.
   - A "✔ Verified credential" badge appears on the services of those trades. This uses `verifiedTrades`, denormalised on the user.
   - **The number and the document are never shown to other users.** The field is `select: false`, and the public profile is filtered.
   - Deleting the account removes all credentials.
4. **What the owner can't do.**
   - They can't set `verifiedTrades` or `credentials` through the profile update; the update uses a whitelist, and a test checks this.
   - Removing a credential removes its badge.

### Demo data

The seed now includes:
- a plumber in Algiers (60 km);
- an electrician in Blida (80 km) with a verified certificate. It is marked "(demo)" and is not a real issuer.
- a traditional tailor in Aïn Defla (workshop or on site, 30 km);
- a mover in Médéa (300 km).

## Why this design

- **Travel radius, not a list of communes.**
  - Accounts store a wilaya, so a radius from the wilaya capital is the finest honest level.
  - It is one number for the professional to set.
  - It reuses the distance table, so there is nothing new to keep in sync when a profile changes: coverage is computed at query time.
- **Visit-and-estimate as the first package, not a new quote workflow.**
  - Tradespeople usually price after seeing the job. Using a normal first package keeps the money in the existing escrow flow.
  - The agreed price of the work can then be paid as a project with a proposal, or as a higher package.
  - A dedicated "custom offer" flow would be better (see limits).
- **The platform records checks; it does not decide the law.**
  - The list of trades with a warning is a product choice: safety-critical installations and structural work.
  - It is not a statement of which Algerian professions legally require which approval. That list must be confirmed with the relevant bodies before launch.

## Limits

- **Manual verification.** An admin has to check each credential with the issuer. There is no connection to any official registry, and the badge is only as good as that check.
- **Documents use public URLs.** Uploaded documents are stored like other uploads: under a random name, but readable by anyone who has the URL. Only the owner and admins are ever given the URL. Before launch they should move to private storage with signed links.
- **No custom offer or quote after a visit.** The price of the work after the visit goes through a project or a package.
- **No availability calendar or booking of time slots.**
- **Coverage is approximate.** Radius is measured between wilaya capitals, as the crow flies. See [GEO_SEARCH.md](GEO_SEARCH.md).
- **Unchecked content.** The trade list with warnings and the Arabic and French trade names need review by people from those trades and by native speakers.

## Tests

- `api/tests/local.test.js` (5 tests):
  - defaults and validation of the service mode;
  - `covers` (radius, own-wilaya-only, remote excluded, unknown location excluded, order);
  - credentials, end to end: validation, private until verified, admin-only review, reason required to reject, number and document hidden, badge on cards, cannot be set through the profile update, removal;
  - suspended profiles hidden;
  - AI routing of five local briefs in French and Arabic.
- `e2e/local.mjs` (4 steps, in CI):
  - on-site search for Algiers, in order, with badges;
  - on-site details on the service page;
  - a plumber declares a certificate;
  - an admin verifies it and the badge appears.

## Also fixed

- **Suspended profiles were visible to visitors.** The public profile query did not select `isSuspended`, so the existing check never triggered. Suspended profiles now return 404 to visitors, as the code intended.
- **The account e2e test hid the newest service.** It now reports a fixed demo service, so the outcome no longer depends on the seed order.
