# Project lifecycle

A team project has two states that are tracked separately, on purpose:

- **work**: has the client signed off on the delivered work? (`in_progress`,
  `ready_for_acceptance`, `accepted`)
- **money**: where do the orders and milestones stand? (`none`, `awaiting_funding`,
  `in_escrow`, `awaiting_release`, `refund_pending`, `disputed`, `settled`)

The workspace, the contracts and the payments all compute them in one place,
`api/services/projectLifecycle.js`, so they can't tell different stories. `GET /api/workspace/:id`
returns the result as `lifecycle`, and the workspace page shows it above the progress bar.

**Acceptance never moves money.** Payments are still released one order or milestone at a time,
by the client, explicitly. Acceptance is refused while anything about the *work* is unfinished or
contested.

## What blocks acceptance

| Code | Meaning | How to clear it |
|---|---|---|
| `NO_TASKS` | Nothing in the workspace to sign off | Create the tasks |
| `TASKS_OPEN` | Tasks not done (to do, in progress, in review, blocked) | Finish or cancel them |
| `SCOPE_OPEN` | A proposed scope change isn't decided | Approve or reject it |
| `AMENDMENT_OPEN` | A contract amendment isn't decided | Accept or decline it |
| `PAYMENT_PENDING` | A hire or milestone payment is still in progress | Finish or cancel the payment |
| `WORK_UNDELIVERED` | A freelancer's paid order or milestone isn't delivered | The freelancer delivers |
| `MILESTONE_UNFUNDED` | An agreed milestone was never funded | Fund it, or cancel it by amendment |
| `CANCEL_REQUEST_OPEN` | A request to cancel a funded milestone awaits an answer | Answer it |
| `DISPUTE_OPEN` | An order or milestone is in dispute | Resolve the dispute |

The API refuses `POST /api/workspace/:id/accept` with `400 ACCEPTANCE_BLOCKED` and lists the
blockers in `details.blockers`. Each blocker has a stable `code`, an English `message` and, where
relevant, a `count`; the interface translates by code.

## What may stay open after acceptance

| Code | Meaning |
|---|---|
| `AWAITING_RELEASE` | Delivered work whose payment the client hasn't released yet |
| `SUPERVISOR_OPEN` | The supervisor's order, usually paid after the final status report |
| `REFUND_PENDING` | A refund on its way back to the client |

These are returned as `pending` and listed in the acceptance notification, so the client knows
what is still expected of them.

## After acceptance the work is frozen

Once the project is accepted:

- tasks can't be created, edited or moved;
- scope changes and contract amendments can't be proposed;
- the project stops taking proposals;
- ending a contract doesn't move the project back to `in_progress`.

These requests get `409 PROJECT_ACCEPTED`. Payments, reviews, reports and the supervisor's flow
keep working.

The project becomes `completed` when it is accepted and every order is paid out (or cancelled).
A project that has workspace tasks can't complete on payments alone: the client must accept it.
Without tasks (a plain hire), completion follows the orders, as before.

## Races

Every change to the work (creating or reopening a task, proposing a scope change or an amendment)
increments `project.workRev`, but only while the project isn't accepted. Acceptance reads
`workRev` before checking the blockers and then writes with
`findOneAndUpdate({ _id, "acceptance.at": null, workRev })`. So:

- if work changed while acceptance was checking, acceptance fails with 409 and the client tries
  again with fresh data;
- if acceptance landed first, the change is rolled back (the new task or scope change is deleted,
  the move is reverted, the amendment is withdrawn) and refused with 409.

`api/tests/lifecycle.test.js` checks the blockers one by one, the freeze, completion, and runs
concurrent acceptance and task creation several times.

## Limitations

- Accepting is all-or-nothing for the project. Partial acceptance of one role's work is done per
  order or milestone, through the payments.
- Reopening an accepted project isn't supported; a new project is needed for follow-up work.
