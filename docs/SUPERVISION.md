# The intermediary (supervisor) marketplace

In the thesis, the intermediary is an **optional, independent, experienced professional whom the client hires** to organise, coordinate and supervise a project, in exchange for a percentage of the budget. The intermediary is **not FreelySlah**. FreelySlah's platform commission is a separate fee (see [REQUIREMENTS_TRACEABILITY.md](REQUIREMENTS_TRACEABILITY.md), R7 and R9).

## Who can supervise

A freelancer publishes a supervisor profile from **Settings → Supervisor profile** (`PUT /api/supervisors/me`). The API requires:

- a seller account with a verified email;
- at least **2 years** of project-management experience;
- at least one category;
- a fee range between 1 and 30 %, with the minimum no higher than the maximum.

The profile holds a headline, a bio, categories, skills, languages, certifications and an availability flag. Unpublishing removes the supervisor from the directory and makes the public page return 404.

A freelancer can apply for the supervisor seat only with a published profile. Without one, the API refuses with `SUPERVISOR_PROFILE_REQUIRED`, and the apply form links to the settings page.

## Finding and inviting a supervisor

- **Directory** (`/supervisors`, `GET /api/supervisors`): filter by category, wilaya, text, maximum fee and availability. Results are ranked by reputation.
- **Public page** (`/supervisors/:id`, `GET /api/supervisors/:id`): the offer, the track record and clients' reviews. A client can invite the supervisor to any of their open projects that has a free supervisor seat (`POST /api/supervisors/:id/invite`). The supervisor gets a notification and applies like anyone else; the client still decides.

## Track record (reputation)

`services/supervision.js → supervisorStats` computes the track record from real orders and reviews. Nothing is self-declared.

| Measure | Source |
|---|---|
| Projects supervised, active, completed, refunded | the supervisor's own supervision orders |
| Projects delivered, completion rate | completed supervision orders ÷ (completed + refunded) |
| Disputes | disputes on the work orders of the projects they supervised |
| Rating, rating count | reviews with `itemType: "hire"` and `role: "supervisor"` |
| Status reports sent | `SupervisorReport` documents |
| Score (ranking) | rating weighted by its count, plus completion rate, minus disputes |

The client reviews a hire (the supervisor or a freelancer) once the order is completed: `POST /api/reviews {itemType: "hire", gigId: orderId}`. There is one review per order, or one per contract for milestone hires.

## Conflict of interest

1. **One seat per person per project.** A supervisor can't also hold or apply for a work seat on the same project, and the reverse also applies. Enforced on apply, on accept and on invite (409 `CONFLICT_OF_INTEREST`).
2. **Disclosure of prior relationships.** `relationships(a, b)` finds earlier paid orders between two users, and earlier projects they worked on together. When the client (or the supervisor) lists proposals, each proposal carries its `relationships`: with the client, and with the project's supervisor. The UI shows them as a warning above the proposal.
3. **Declaration before recommending.** If the supervisor has any prior relationship with a freelancer, recommending that freelancer requires a written declaration of at least 10 characters (409 `CONFLICT_DECLARATION_REQUIRED` until one is given). The declaration is stored with the recommendation and shown to the client.
4. **Declaration on application.** A supervisor applicant can state any ties in `conflictDeclaration`; the client sees it next to the proposal.

## What the supervisor can and can't do

| Can | Can't |
|---|---|
| See every proposal on the project and recommend freelancers | Hire, reject or pay anyone |
| Read the work orders (`myRole: "supervisor"`) | See payment details, the platform fee or a freelancer's earning |
| Advise on a delivery (accept / ask for changes) or a dispute (release / refund) | Accept a delivery, release or refund money, or resolve a dispute |
| Plan and review tasks in the workspace, raise risks, advise on scope changes | Approve a scope change or accept the project (client only) |
| Send status reports (health, % done, done, next, blockers, recommendations) | Edit or delete a report after sending it |

Advice is recorded on the order (`supervisorAdvice[]`) and notified to the client. Advice on a dispute is also sent to the admins who decide it. **No money moves on advice**; the API tests and the browser test both check this.

## Status reports

Supervisors write them in the workspace's **Supervisor reports** tab (`POST /api/workspace/:projectId/reports`). The client is notified and acknowledges each report with an optional reply (`POST .../reports/:id/ack`). Both events go into the append-only activity log.

## Verified qualifications

The certifications on a supervisor profile are typed text and are labelled *declared, not checked*. A supervisor proves a qualification through the existing credentials flow (**Settings → Credentials**):

1. They upload the certificate, tick **It backs my supervisor profile**, and may give an expiry date. A date already in the past is refused.
2. An admin checks it in **Admin → Credentials**, where it carries a *Supervisor qualification* tag. The admin then verifies or rejects it, with a note.
3. A verified, unexpired certificate is copied to the public `supervisorQualifications` list: kind, title, issuer, year, expiry and verification date. The certificate number and the file stay private.
4. Removing the credential, or a later rejection, takes it off the list. An expired certificate stops counting from its expiry date; no job is needed.

What it changes:

- The directory and the public page show a **Verified qualification** badge. The directory can be filtered to verified supervisors (`verified=true`). Ranking by reputation is unchanged.
- A client can tick **Only supervisors with a verified qualification** when posting a team project (`supervisor.requireVerified`). With it set, the API refuses an invite, a supervisor proposal and a hire from a supervisor without one. The error code is `SUPERVISOR_NOT_VERIFIED`. The hire re-checks inside its transaction, so a qualification that expired or was revoked after the proposal blocks the hire.

What it does not do: the admin screen asks the reviewer to check the document with its issuer, but that check is manual and outside the platform. There is no link to an issuer's registry, and experience years are still self-declared.

## Tests

- `api/tests/supervision.test.js` (4 tests):
  - profile rules and the directory;
  - seat conflicts, disclosure and declarations;
  - advice without money powers and without payment details;
  - reports, reviews and the track record.
- `api/tests/qualifications.test.js` (2 tests):
  - only a verified, unexpired, supervision-tagged credential counts, and the public data leaves out the number and file;
  - a project that requires it refuses unverified invites and proposals, and re-checks at hire.
- `e2e/supervision.mjs` (in CI), run in the browser:
  - a freelancer publishes a profile;
  - with admin credentials set: they send a certificate, an admin verifies it, and the client sees the badge and the qualification (the number stays hidden);
  - the client finds and invites them;
  - they apply with a declaration;
  - they recommend a freelancer (re-runs also exercise the prior-relationship declaration);
  - they advise on a delivery and see no earning;
  - they send a report and the client acknowledges it;
  - the client reviews the supervision, and the review appears on the supervisor's page.

## Limitations

- Years of experience are self-declared. Certificates can be verified by an admin (see above), but any check with the issuer is manual and not recorded beyond the admin's note. There is no reference check.
- The relationship check sees only activity on FreelySlah, not ties outside the platform. The declaration covers those.
- The reputation score is a simple heuristic. With little data it favours supervisors who have at least a few reviews; there is no decay over time yet.
- A supervisor is always paid in one order, not per milestone.
