# Phase 4 field review

Use the [independent kit](INDEPENDENT_EVALUATION.md) with two separate private directories for development and held-out evaluation. A custodian assigns contributors to just one split before anyone sees results. Keep near-duplicates and translations together. Freeze the ranking revision, pool, language slices and weight before unlocking held-out judgments. Record consent separately from the anonymous files. No contributed text goes to a provider, issue tracker or Git without separate permission.

## Contributor slip

Copy one slip per request. Participation is optional. Remove names, phone numbers, exact locations, addresses, shop identifiers and customer details before recording. Use wilaya at most. Keep original spelling and language switches.

- Random contributor code ___ and request code ___
- I consent to local research on this anonymized text [ ] yes [ ] no. Exclude refusals.
- What would you actually type to hire someone? Give a title and a short message.
- Que taperiez-vous pour trouver quelqu’un ? Donnez un titre et votre message habituel.
- واش تكتب باش تلقى واحد يخدم لك؟ اكتب العنوان والطلب كيما تكتبهم عادة.
- Title ___ Message ___ Optional category as entered ___ Optional wilaya ___
- Language ___ (fr, ar, darija-arab, darija-latn, mixed, en)
- Coordinator only — split ___ source ___ consent record ___ withdrawal code ___

Map into [template.jsonl](../api/eval/independent/template.jsonl) without the consent record or withdrawal code. Use contributed for real requests and written-for-eval for invented ones. Cover digital and local work, multi-role projects, negation, ambiguous budgets, spelling errors, mixed languages and missing or incorrect categories. Record coverage gaps. Ask an Algerian language reviewer to flag unnatural wording separately. Preserve the submitted version.

## Independent annotator slip

Annotator code ___ Language competence ___ Conflict check ___ Guide version ___ Batch ___
Brief ID ___ Profile ID ___ Relevance grade per guide ___ Evidence phrase ___ Uncertainty ___
Trade IDs ___ Wilaya ___ On site ___ DZD budget ___ Deadline stated ___

Generate the actual import sheets with the kit. Use a separate pseudonym for each of two or more independent judges. Neither sees rankings, developer opinions or the other's answers. Keep notes outside the import columns. Use the same exhaustive subset for all judges. Run from api with the physical checkout path, replacing D with the private split directory.

```
node eval/independent/kit.js validate --dir D
node eval/independent/kit.js sheets --dir D --annotator ann1 --lang fr --exhaustive 6
node eval/independent/kit.js sheets --dir D --annotator ann2 --lang ar --exhaustive 6
node eval/independent/kit.js import --dir D --annotator ann1
node eval/independent/kit.js import --dir D --annotator ann2
node eval/independent/kit.js agreement --dir D
node eval/independent/kit.js run --dir D --out D/report.json
```

Respect refusal and reliability flags. Publish counts, agreement by language, pooling sensitivity, missing categories, negative cases and uncertainty alongside retrieval metrics. No independent labels have been collected.

## Interface language review slip

Route ___ Role ___ Width ___ Language ___ Source key ___ Current wording ___ Proposed wording ___ Reason ___
Check mixed names, currency, dates, plurals, long labels, validation errors and spoken order. Record reviewer code and decision. Use only synthetic examples. Copy this slip for each correction.
