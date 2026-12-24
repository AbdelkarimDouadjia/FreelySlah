# Finding things: search, categories and public pages

How a visitor gets from "I need a plumber" to a person, and how search engines see the same pages.

## The catalogue has one source

`api/config/taxonomy.js` holds the 15 service categories, their 132 trades and the 21 product
categories, each with its French and Arabic name and the words people use for it.

- `npm run catalog:sync` (in `api/`) writes `frontend/src/constants/catalog.js` from it. A test fails when the copy is stale.
- To add a trade, add one line to the taxonomy, run the script, and add nothing else: menus, filters, search, category pages and the sitemap follow.
- Wilayas (69) are in `api/config/geo.js`.

## Search (`api/services/search.js`)

`parseSearch` reads the text once and returns the wilaya, the trades it names and the remaining words.

- A trade is recognised in English, French, Arabic and common Darija, with or without accents. `tests/search.test.js` checks that **every** word of the vocabulary finds its trade, alone and inside a longer request.
- One or two typing mistakes are accepted in words of five letters or more, when the first letter is right.
- A wilaya in the text ("plombier Oran") puts the nearest first. It hides nobody.
- Results are ordered by relevance (title, then trade, then text) unless the visitor picks a sort.
- `GET /api/meta/suggest?q=` answers the suggestion list.

Limits: the vocabulary is written by hand, so a trade called by a word that is not in the list is found only if a listing contains that word. There is no learning from past searches.

## Category pages

`/services` lists everything; `/services/plumbing` and `/services/plumbing/oran` are the pages of a trade, nationwide or in a wilaya. The price guide shows the lowest, typical and highest starting price, and only appears with at least three real listings.

## Saved items

The heart on a card keeps a service, product or professional. A visitor's list stays in the browser and moves to the account at sign-in (`/api/users/me/saved`). It is deleted with the account.

## What search engines get (`api/services/pageMeta.js`)

The API writes the title, description, canonical address, language alternatives (`?lang=fr|ar|en`) and structured data into the page before sending it.

- Unknown pages and deleted listings answer **404** and are not indexed. A test checks that every route of the web app is known to the server.
- Prices and ratings are left out of the structured data while `DEMO_MODE` is on: sample listings must not appear as real offers.
- `/sitemap.xml` lists the pages, trades with listings, listings, profiles and news.

## Page security headers

`webHeaders` in `api/app.js` sets a Content-Security-Policy (scripts only from this site and Google sign-in), a Permissions-Policy and the opener policy Google sign-in needs. `frontend/nginx.conf` repeats them for the Docker Compose deployment: change both together.

## When a page breaks

`pages/Crash/Crash.jsx` replaces the page and keeps the header and footer. A tab that was open during a deployment reloads itself once, because the files of the old version are gone.
