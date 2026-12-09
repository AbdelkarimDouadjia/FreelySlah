# Labelling guide (annotators)

You receive two files to fill in a spreadsheet (LibreOffice, Excel or Google Sheets), then save as CSV:
`<you>-relevance.csv` and `<you>-needs.csv`. Work alone: don't look at anyone else's labels. You are not told
which system found which freelancer, and the order of the rows means nothing.

## 1. Relevance (file `-relevance.csv`, column `relevance_0_3`)

For each row: is this freelancer someone the client should contact for **this** request, judging from the
profile alone?

| Grade | Meaning |
|---|---|
| 3 | A good fit: does exactly this kind of work, and can reach the client when the work is on site |
| 2 | Could do it: the right trade with a limitation (another wilaya for on-site work, a broader profile) |
| 1 | Related, but would not normally be hired for it |
| 0 | Not relevant |

- Judge the profile, not the name or the language it is written in. A French profile can fit a Darija request.
- On-site work (plumbing, electricity, building, sewing…) depends on distance. Remote work (web, design, translation) doesn't.
- Unsure between two grades: choose the lower one and write a note.
- Can't judge (you don't understand the request, say): leave the cell **empty**. Never guess.

Some requests list **every** freelancer instead of a selection. Label them the same way; they measure what the
selection would have missed.

## 2. Needs and details (file `-needs.csv`), one row per request

| Column | What to write |
|---|---|
| `needs` | The trades asked for, with the ids from `concepts.csv`, separated by `\|` (e.g. `web\|graphic`). `-` if none of the listed trades. Missing from the list: `-` and describe it in the note |
| `wilaya` | The wilaya where the work is, by name or number (e.g. `Blida` or `9`). `-` if the request doesn't say |
| `on_site` | `yes` if the work must be done on site (at the client's place), `no` if it can be done remotely |
| `budget_dzd` | The budget in dinars as a plain number (e.g. `15000`). Convert "1,5 million" = `15000` in old centimes only if the request makes it clear; if it is ambiguous, write `-` and explain in the note. `-` if no budget is given |
| `deadline` | `yes` if the request gives a date or a time limit ("before Ramadan", "in 2 weeks"), otherwise `no` |

Leave a cell empty when you can't decide; it will not be counted.

## Privacy

The requests and profiles were anonymised before you received them. If you still see a name, a phone number,
an address or anything that identifies someone, stop and tell the coordinator. Don't copy the files
anywhere else.
