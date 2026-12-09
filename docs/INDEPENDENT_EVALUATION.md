# Independent evaluation: dataset, labelling guide and procedure

The matching numbers in [AI_EVALUATION.md](AI_EVALUATION.md) come from `matching.v1-seed`. Its briefs, profiles and relevance rules were written by the same people who built the ranking, so they show that the code behaves as designed, not that it serves real Algerian clients. This document describes how to get numbers that can be quoted:
- briefs written by other people (including Darija, in Arabic and Latin script);
- relevance judged by at least two people who know the market and did not build the system;
- agreement between those people measured and reported;
- a result refused when the labels are not good enough.

The tooling is `api/eval/independent/kit.js`, tested in `api/tests/independentKit.test.js`. **No labelled data exists yet.** Nothing in this repository is an independent result until the files described here are filled in by annotators.

## What is measured

1. **Matching:** for each brief, how well each system ranks the freelancers. The systems are the production `hybrid` and the `baseline`, `bm25` and `bm25c` alternatives. Metrics: nDCG@10, P@5, R@10 and MRR, overall and per language.
2. **Needs extraction:** which trades the lexicon behind the requirements analysis finds in a brief (`findConcepts`), against the trades the annotators name. Metrics: precision and recall per language.
3. **Other requirements-analysis aspects:** the rules analysis (`readFacts`, the same code the project form uses) against the annotators, per brief. Metric: accuracy per aspect and per language. The aspects:
   - the wilaya where the work is (or none);
   - whether the work is on site;
   - the budget in dinars (or none, counting an ambiguous amount as "none found");
   - whether a deadline is given.
4. **Pooling bias:** on a sample of briefs labelled against *every* profile, how many relevant profiles the usual pool would have missed, and each system's recall@10 with full labels vs as the pool sees it.

The Claude-based analysis is not run by the kit. It would send briefs to an external provider, which contributed text must not be sent to without the contributors' explicit agreement.

## Files

Everything sits in one folder (default `api/eval/independent/data/`; any folder with `--dir`):

| File | Written by | Content |
|---|---|---|
| `briefs.jsonl` | Contributors | One brief per line. See `api/eval/independent/template.jsonl` |
| `profiles.jsonl` | Contributors | One freelancer profile per line, same shape as the matching documents |
| `sheets/<annotator>-relevance.csv` | `kit.js sheets`, then the annotator | Pairs to judge (not committed: `.gitignore`) |
| `sheets/<annotator>-needs.csv` | `kit.js sheets`, then the annotator | Trades each brief asks for |
| `sheets/concepts.csv` | `kit.js` | The trade ids with their English, French and Arabic names |
| `sheets/guide-<lang>.md` | `kit.js sheets --lang en\|fr\|ar` | The annotator's guide in their language (from `api/eval/independent/guides/`) |
| `labels/<annotator>.json` | `kit.js import` | The annotator's labels, committed with the data |

Languages (`lang`): `fr`, `ar` (Modern Standard Arabic), `darija-arab` (Darija in Arabic script), `darija-latn` (Darija in Latin script, with or without digits such as 3, 7, 9), `en`, `mixed` (several in one brief, which is common).

## Privacy and consent (checked by `kit.js validate`)

- **Anonymise before anything enters the files.** Remove names, phone numbers, emails, addresses, shop names and anything else that identifies a person. Keep the wording, the spelling mistakes and the mix of languages: those are what is being tested.
- **Real requests** (`"source": "contributed"`) need the person's agreement, recorded as `"consent": true`. Without it the brief is refused.
- **Written for the evaluation** (`"source": "written-for-eval"`): say who wrote them in `contributor`, using a pseudonym. Briefs written by the system's authors should be kept apart from the rest and reported separately; they are not independent.
- `validate` refuses obvious leftovers: emails, Algerian mobile numbers and long account-like numbers. It cannot catch everything, so read the briefs.
- **Annotators are named by pseudonyms** (`--annotator ann1`). The kit refuses names with spaces.
- **Nothing leaves the machine.** The kit makes no network call.

## How many

To compare systems per language, aim for at least:
- 30 briefs per language you report (Darija in Latin script and in Arabic script count as separate languages);
- 40 or more profiles, with several plausible candidates per brief and some near misses (for example, an electrician for a plumbing brief).

With fewer, report the per-language numbers as indicative only.

Each pair is labelled by **two annotators at least**, independently, without seeing each other's labels or which system found the profile. The kit shuffles the pairs into a blind order and gives every annotator the same pairs.

## Labelling guide

### Relevance (0–3), for "brief × freelancer" pairs

Judge whether this freelancer is someone the client should contact for **this** request, from the profile alone:

| Grade | Meaning | Example: "n7taj wa7ed ysla7li robinet f kouzina, f Blida" |
|---|---|---|
| **3** | A good fit: does exactly this kind of work, and can reach the client when the work is on site | A plumber in Blida |
| **2** | Could do it: the right trade with a limitation (another wilaya for on-site work, a broader profile) | A plumber in Algiers (about 50 km) |
| **1** | Related, would not normally be hired for it | A general handyman whose profile does not mention plumbing |
| **0** | Not relevant | A web developer |

Rules:
- Judge the **profile**, not the name or the language it is written in. A profile in French can fit a brief in Darija.
- On-site work (plumbing, electricity, building, tailoring…) depends on distance. Remote work (web, design, translation) does not.
- When unsure between two grades, choose the lower one and write a note.
- Leave the cell **empty** if you cannot judge, for example a brief you don't understand. Empty cells are never guessed; they are reported as unlabelled.

### Needs, per brief

List the trades the brief asks for, using the ids from `concepts.csv`, separated by `|`: for example `web|graphic`. Write `-` if the brief asks for none of the listed trades. If a needed trade is missing from the list, write `-` and describe it in the note: that is a gap in the lexicon worth knowing about.

## Procedure

```bash
cd api
node eval/independent/kit.js validate                       # format, consent, personal data
node eval/independent/kit.js sheets --annotator ann1 --lang fr --exhaustive 6   # one pair of sheets per annotator
node eval/independent/kit.js sheets --annotator ann2 --lang ar --exhaustive 6
```

`--lang` chooses the guide given to the annotator: `en`, `fr` or `ar`. The French and Arabic guides are translations by the developer, **not yet reviewed by native speakers**; the English one is the reference.

`--exhaustive N` puts every profile, not only the pool, in front of the annotators for N briefs. The N briefs are chosen by a hash of their id: the same for every annotator, and not chosen by any system. **Every annotator must get the same N.** It costs N × (profiles − pool size) more judgements: with 60 profiles and a pool of about 25, six briefs add about 210 rows. Six briefs per reported language is a reasonable start.

1. Annotators fill in their two CSV files in a spreadsheet: LibreOffice, Excel or Google Sheets, exported back to CSV. Semicolon-separated files from French Excel are accepted. Then import them:

```bash
node eval/independent/kit.js import --annotator ann1
node eval/independent/kit.js import --annotator ann2
node eval/independent/kit.js agreement                      # Cohen's kappa per pair of annotators and per language
node eval/independent/kit.js run --out eval/results/independent-v1.json
```

2. **Adjudication:**
   - Each pair gets the **median** of its grades. With an even number of annotators it gets the lower of the two middle grades, which is the cautious choice.
   - A pair whose grades differ by 2 or more is listed under `disputed`. It should be discussed, and the labels corrected in the sheets if someone misread, before the result is quoted.
   - A trade is a need of a brief when a majority of annotators named it.
   - An aspect (wilaya, on site, budget, deadline) gets the value a strict majority gave. Without a majority it is not scored for that brief.
   - Aspect columns left empty are not counted. Yes/no answers are accepted as `yes/no`, `oui/non` and `نعم/لا`. A wilaya is accepted by name (French or Arabic) or official number.
   - A pair labelled by only one annotator is not used.
3. **Status** (printed first, and in the JSON):
   - `not-independent`: fewer than two annotators.
   - `unreliable`: the linearly weighted Cohen's kappa between some pair of annotators is below 0.4. The guide or the annotators' understanding of it needs work.
   - `ok`: a result that may be quoted, together with the agreement figures, the number of briefs per language and the known biases below.

## Known biases (to state with any result)

- **Pooling.** Annotators only judge what one of the systems put in its top 10, plus 5 random profiles per brief. A relevant freelancer no system found counts as not relevant, which flatters the pooled systems against a future one.
  - Re-pool and label again when a new system (an embedding model, for example) is added.
  - The exhaustive briefs measure the bias: `pooling.poolCoverage` is the share of relevant profiles the pool contains, and `pooling.recallAt10` shows each system's recall with full labels next to the pooled view.
  - On the pooled view, recall is overestimated whenever relevant profiles fall outside the pool. Report both.
- **The baseline and the alternatives** are the systems that exist today. A better system unknown to the pool cannot be judged fairly from these labels.
- **Profiles written for the evaluation** are cleaner than real ones. Real, consented profiles are better as soon as there are any.
- **Ratings, verification and other signals** in the profiles affect the `hybrid` ranking. Keep them realistic, or set them to zero for every profile.

## What is not done

- No labels, so no independent result yet.
- The Claude-based requirements analysis is not evaluated by the kit (see above). Only the rules path is.
- The requirements analysis's questions and its role and budget split have no labels; only the facts above are scored.
- The other direction (projects recommended to a freelancer) has no labelling sheet yet.
