# Requirements analysis

When a client posts a project, **✨ Analyse my project** reads the title and description and returns:

- what is needed: skills, a team with a budget split, and whether a supervisor would help;
- what the client stated: budget, deadline, wilaya, and whether the work is on site;
- what is missing, as **at most 5 clarification questions in the client's own language**;
- risks worth knowing before hiring.

The client answers in place (free text or one tap on an option) and presses **Update the analysis**. Answered questions disappear, and the answers can be added to the description so freelancers see them too.

Nothing is applied automatically. The client chooses to use the skills, build the team, or fill in the facts.

## Languages

| Written in | Detected as | Questions in |
|---|---|---|
| English | `en` | English |
| French | `fr` | French |
| Modern Standard Arabic | `ar` | Arabic |
| Algerian Darija, Arabic script ("بغيت سيت ويب للحانوت تاعي") | `darija` / `arab` | Darija |
| Algerian Darija, Latin "arabizi" ("n7eb site ta3 vente") | `darija` / `latn` | Darija in arabizi |

Detection compares script counts, then looks for Darija marker words ("تاع", "واش", "بزاف", "n7eb", "chhal") and arabizi digits (3, 7, 9 inside words). Otherwise it counts French and English function words. Explanations ("why we ask") are in Arabic for Darija in Arabic script, and in French for arabizi.

Arabic text is normalised before matching: diacritics and tatweel are removed, and alef forms, ta marbuta and alef maqsura are unified. Latin accents are removed. Amounts inside Arabic text are wrapped in Unicode bidi isolates, so "150 000 دج" isn't reordered.

## Local knowledge built in

- **34 needs** (`services/ai/lexicon.js`), each with aliases in the four languages. They cover:
  - digital work (web, e-commerce, mobile, design, marketing, writing, video, data…);
  - business services (accounting, business plans including ANSEJ/ANADE files, legal);
  - local trades done on site: builder, plumber, electrician, carpenter, house painter, tiler, aluminium/PVC, AC technician, welder, tailor (caftan, karakou), mechanic, cleaning, events.
- **58 wilayas** in Latin and Arabic spelling, plus common local names (Dzayer, Wahran, Bgayet…). "الجزائر" alone is read as the country, not the capital.
- **Money**:
  - "150 000 DA", "80k" and "ميزانية 80000" are read as amounts.
  - In everyday speech a **"million" without "DA" usually means a million centimes (10,000 DZD)**. Such amounts are never guessed. The client is asked "do you mean 150,000 DZD or 15,000,000 DZD?", with both as one-tap options.
- **Payments**: e-commerce briefs ask about cash on delivery, CIB/Edahabia or BaridiMob. Choosing a card raises a risk note that card payment needs a provider contract (such as Chargily).
- **Deadlines**: durations ("2 simanat", "3 أسابيع"), urgency words ("مستعجل", "zerba"), months, and Ramadan or Eid.

## Architecture

```
POST /api/ai/analyze {title, description, budget?, answers?: [{id, answer}]}
        │
        ├─ rules: readFacts → language, needs, budget, wilaya, deadline, what is mentioned
        │         analyzeWithRules → a complete draft (always computed)
        │
        ├─ provider (if configured): structured({system, prompt, schema}) → draft
        │         any error, refusal, empty or invalid output → use the rules draft
        │
        └─ finalize(draft, facts) → the same guarantees whichever path answered
```

**Provider independence** (`services/ai/providers.js`): the app talks to one interface, `structured({ system, prompt, schema })`, which returns a plain object or `null`.

- The Claude adapter is the only vendor implemented. Another vendor is one function plus one line in `make`.
- `AI_PROVIDER=rules` turns external calls off completely. `auto` (the default) uses Claude when `ANTHROPIC_API_KEY` is set.
- The response says which path answered (`source: "ai" | "rules"`, `provider`), and the UI shows it. Rules output is never presented as AI.

**Guarantees enforced by `finalize`, whatever the model says:**

- the category and subcategory exist in the catalog, otherwise they are empty;
- skills use canonical spellings ("reactjs" becomes "React", "ترجمة" becomes "Translation"), with at most 10;
- there are at most 6 roles; shares are whole percents adding up to exactly 100; amounts are rounded down to 100 DZD and **never exceed the budget**;
- the budget comes from the form, an answer, or an unambiguous amount, never from the model;
- the wilaya must be a real one, otherwise the rules' finding is used;
- there are at most 5 questions, none already answered, with unique ids;
- the questions the facts make necessary are always kept, even if the model skipped them: the budget ambiguity, the wilaya for on-site work, a missing budget, and an unknown need.

**Safety:** the brief is sent to the model as data, and the system prompt says so. Output only fills the form after the client clicks. The endpoint needs a login and is limited to 20 calls per user per hour. Project text leaves the server only when a provider is configured.

## Tests

- `api/tests/ai.test.js` (7 tests):
  - language detection for all five forms;
  - the same need recognised in every language, plus false-positive guards ("appartement" isn't an app; a kitchen leak isn't carpentry);
  - wilayas and amounts, including the colloquial million;
  - the HTTP answer loop: the ambiguous budget is resolved by an answer, and answered questions disappear;
  - Darija questions in both scripts;
  - a fake provider that returns an invalid category, 9 roles, shares adding up to 450 %, an answered question, an unknown wilaya and a skipped on-site question, with every guarantee checked;
  - provider failures (null, a wrong shape, an exception) falling back to the rules.
- `e2e/collaboration.mjs`: the client analyses a brief in the browser, answers the deadline question, adds it to the description, updates the analysis (the question disappears and the checklist turns green), then builds the team.

## Limitations (honest)

- **Quality has not been measured.** No labelled dataset exists yet. The rules were checked on a handful of hand-written briefs, which is not an evaluation. The evaluation harness is the next phase ([AI_EVALUATION.md](AI_EVALUATION.md)).
- The **Claude path has not run in this environment** (no API key). Its prompt and schema are covered only through the fake provider.
- The **Darija and Arabic wording, and the aliases, were written by the developer** and need review by native speakers. Darija varies by region; the arabizi spellings cover common forms only.
- The rules can't tell "I sell caftans" from "I need a tailor" in every case. With an online store, garments are treated as products, but other mixes can still produce an extra role. The client sees and edits everything.
- The 15,000 DZD per role "small budget" threshold is a rough guide, not market data.
- Tamazight is offered as a site language, but briefs written in Tamazight aren't detected.
