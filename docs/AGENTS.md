# AI agents

Agents are code reviewed and versioned in this repository (`api/services/agents/registry.js`). Users do not upload agents.

| Agent | What it does | What produces the result |
|---|---|---|
| Brief analyst | Turns a brief into deliverables, skills, roles, a budget split, open questions and risks | The AI provider when one is configured, otherwise the rules engine |
| Document reader | Lists the requirements, dates, amounts and undecided points of a specification, each with its line | Text patterns, no model |
| Data analyst | Checks a table and adds it up by column, by group and over time | Plain calculation, no model |
| Delivery checker | Compares a delivery note with a list of requirements | Word matching, no model |

The page of each agent says which engine is in use on that server.

## What an agent can do

An agent receives a copy of the validated input and a signal that stops it. It returns a result. It has no database, shell, file or network access; the only exception is the brief analyst's call to the configured AI provider. No agent can hire, pay, message or publish.

A chosen Excel, Word, CSV or text file is read in the person's browser (`frontend/src/utils/readFile.js`). Only the text they see in the form is sent.

## A run

`awaiting_approval → queued → running → awaiting_review → completed | rejected`

- Nothing runs before the owner approves the exact input.
- Cancel and timeout stop the work itself: the provider's request is closed, and a calculation is ended with its thread (`compute.js`).
- Calculations run in their own thread, so a big table does not hold up other requests.
- A running run holds a 45-second lease. After a deploy, only runs whose lease ran out are marked as interrupted.
- One person can have three runs in progress. A server runs four at once (`AGENTS_PARALLEL`).
- Runs are deleted after 180 days, or at once by their owner.

## Holding a role in a team

The data analyst and the document reader can hold a role of a team project when they cover every skill it asks for. The rules, the plan and the effects are in [TEAM_FORMATION.md](TEAM_FORMATION.md#people-and-ai-agents-in-one-team-apiservicesagentsseatsjs-teamworkjs). The team sees the accepted result only, never the input.

## Contact details

The data analyst counts the phone numbers and emails of a table but does not repeat them, does not add them up and does not group by them on its own. One inside another value (a name column where some people wrote their email) is hidden the same way. One detector serves both agents (`contacts.js`). If the person chooses a contact column to group by, its values appear. The document reader warns when a document holds some.

## Evaluation

`node api/eval/agents/run-agents.js --misses` prints the scores and writes `api/eval/results/agents-v1.json`. A test fails if the text published in the catalog no longer matches them.

| | Cases | Result |
|---|---|---|
| Data analyst | 8 tables, 72 figures computed separately in Python (`make-tables.py`) | 72 right |
| Document reader, unseen documents | 8 documents, 53 requirements | 41 found (77%), none invented; 16 of 16 dates and amounts |
| Document reader, documents used to correct the rules | 18 documents, 100 requirements | 99 found |

How to read this:

- We wrote and labelled every case ourselves. They are not clients' documents, and nobody outside the project checked the labels.
- Only the unseen score says how the reader behaves on a new document. Before any correction, the first runs gave 49 of 61 and then 24 of 39.
- Every requirement it missed in these sets is shown in the report, either under "Sentences it could not classify" or beside a date or an amount.
- If a rule is changed because of a document in `documents-unseen.js`, move that document to `documents.js` and write a new one first.

The brief analyst and the delivery checker have no published evaluation yet; their pages say so.
