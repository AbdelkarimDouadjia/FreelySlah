# The site assistant

"Ask FreelySlah" is a help chat on every page. It answers from the help topics, or with an AI provider when one is configured (`ASSISTANT_PROVIDERS`). The public demo has no provider key, so it uses the help topics.

Under an answer the site can also show a card. A card shows or opens something. It never orders, hires, pays, publishes or runs anything: each of those stays on its own page, behind its own button.

| Card | When | What it holds | What it opens |
|---|---|---|---|
| Services | A trade is named and wanted: "Find a plumber in Oran", "سباك في وهران" | Up to three published services, the closest first when a wilaya is named; the published prices when the question is about cost | The service, the page of the trade, or the project form when nobody offers it |
| Project draft | A need told at length, or one with several trades | The category, roles, budget, deadline and wilaya read in the person's own words | The project form with those words. Nothing is saved or published before the person does it |
| AI agent | The task is one an agent does: a sales table, a specification, a delivery to check | The agent and what it does | The agent's page, where a run is prepared and approved |
| Waiting | A signed-in person asks what they have to do | What waits on them: codes and counts, never contents | The place where each can be done |

## Where the cards come from

`api/services/assistantCards.js` works them out from the question with fixed rules and the site's own data. The AI model does not write them, so a service or a price in a card cannot be invented. They are the same with or without a provider.

The model is only told which kinds of cards are shown. It never receives what waits on a person. A visitor who is not signed in gets no such card, and the waiting list is never kept in the chat's browser storage: the card reads the current list live from the signed-in session.

The rules know the words we wrote in English, French, Arabic and some Darija. A need said in another way gets an answer without a card. There is no measured accuracy on real questions yet: that needs real users.

## What waits on a person

`api/services/waiting.js` gives one list for both home pages (`GET /api/users/me/waiting`) and the assistant, so "Nothing waits on you right now" is said only when nothing does. It covers disputes, late and delivered work, appointments and quotes to answer, a schedule or a team place to accept, proposals to compare, roles held by an agent and not run yet, tasks to do or to review, scope changes, unread messages and money to withdraw.

## Tests

- `api/tests/assistant.test.js`: which question gives which card in three languages, questions that must give none, and the check that nothing private reaches the provider.
- `api/tests/waiting.test.js`: the list itself.
- `e2e/assistant.mjs` (in CI): the cards in a browser, a draft that survives signing in, the same list in the assistant and on both home pages, Arabic on a small phone.
