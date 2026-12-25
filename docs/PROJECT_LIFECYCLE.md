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
| `ROLE_UNFILLED` | A team role nobody is hired for (or a solo project with no freelancer); lists the roles in `roles` | Hire someone, or remove the role with a scope change the client approves |
| `AGENT_WORK_OPEN` | A role held by an AI agent has no result the client accepted; lists the roles in `roles` | Run the agent and accept its result, or give the role back to people |
| `SUPERVISOR_UNFILLED` | The supervisor seat is enabled but empty | Hire a supervisor, or remove the seat the same way |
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
relevant, a `count` (and `roles` for `ROLE_UNFILLED` and `AGENT_WORK_OPEN`); the interface translates by code.

## Removing a seat once work has started

Before anyone is hired (`open`), the client edits roles freely. Once the project is `in_progress`,
a seat is part of what the team agreed to work within, so an **empty** role or supervisor seat is
removed only by a scope change carrying an action:

```
POST /api/workspace/:id/scope { title, action: { kind: "remove_role", roleId } }   # or { kind: "remove_supervisor" }
POST /api/workspace/:id/scope/:scopeId/decide { decision: "approve" }               # client only
```

- Anyone who may propose scope changes (client, supervisor, members) can propose it; the
  supervisor can advise; only the client approves. The team is notified and the activity log
  records the removal.
- The seat is removed **when approved**, in one transaction with the approval: refused (409) if
  the seat was filled meanwhile or a hire for it is being paid.
- A filled seat can't be targeted: end that freelancer's order or contract instead (a refund frees
  the seat, which then counts as unfilled again).
- Editing the project to drop an empty seat after work started gets `400
  SEAT_REMOVAL_NEEDS_SCOPE_CHANGE`.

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

The project becomes `completed` when it is accepted and every order is paid out (or cancelled),
**and no refund is still on its way back**: a refund that waits for the provider or an admin
keeps the project `in_progress` (money `refund_pending`), and confirming the refund completes it.

## Refunds before completion

Refunding a hire (seller cancellation or admin decision) frees its seat. The seat then blocks
acceptance as `ROLE_UNFILLED` until someone else is hired or the role is removed by an approved
scope change, so a client can't accept a team project whose role was silently abandoned. A
refunded milestone doesn't free the seat: the contract continues until someone ends it.
A project that has workspace tasks can't complete on payments alone: the client must accept it.
Without tasks (a plain hire), completion follows the orders, as before.

## Races and crashes

Acceptance reads `project.workRev`, checks the blockers, then writes with
`findOneAndUpdate({ _id, "acceptance.at": null, workRev })`. Everything the check depends on moves
that counter, **in the same transaction as the change itself** (`workChange` in
`projectLifecycle.js`), and the change is refused once the project is accepted:

| Change | How |
|---|---|
| create a task, move a task (including reopening) | `workChange`: guarded bump + write, one transaction |
| propose a scope change (with or without a seat removal); approve a seat removal | `workChange` |
| propose a contract amendment | `workChange` |
| hire (proposal accepted), start a hire at payment, end a contract, edit the project, apply a team option | bump of `hireSeq` and `workRev` in the same transaction as the hire |
| open a dispute on a project order | dispute and bump in one transaction (disputes stay possible after acceptance, for unreleased payments) |
| refund decision on a project order | bump inside the refund transaction |

Both acceptance and every change write the project document, so MongoDB serialises them:

- if a change committed while acceptance was checking, acceptance fails with 409 and the client
  sees the new blocker after a reload;
- if acceptance committed first, the change's guarded bump matches nothing and the change is
  refused with `409 PROJECT_ACCEPTED`.

Earlier versions wrote the change first and deleted it again if acceptance had won
("compensating rollback"); a crash between the two could leave a task behind on an accepted
project. Now nothing is written outside the transaction: a crash or an error inside it rolls
everything back (tested by throwing inside `workChange`).

Not covered by the counter, on purpose: task submissions and reviews (they only move a task
towards done, and a task in review already blocks acceptance), documents, risks and reports
(they don't gate acceptance).

`api/tests/lifecycle.test.js` checks the blockers one by one, the freeze, completion, and runs
concurrent acceptance and task creation several times. It also covers an unfilled role blocking
acceptance, removal by an approved scope change (not by editing, not by a member, not while a hire
is being paid, not once filled), a refund freeing a role, completion waiting for a pending refund,
disputes and refunds moving the counter, every work change moving it, and a crash inside a change
leaving nothing behind.

## Limitations

- Accepting is all-or-nothing for the project. Partial acceptance of one role's work is done per
  order or milestone, through the payments.
- Reopening an accepted project isn't supported; a new project is needed for follow-up work.
