# Project workspace

Each project with at least one hire has a shared workspace at `/project/:id/workspace`. It is
used by:

- the **client**;
- the **hired freelancers** (the single freelancer, or one per role);
- the **supervisor**: the optional, independent, experienced intermediary hired by the client.

Admins can read it for support and moderation.

The workspace moves **no money**. Payments stay on orders and milestone contracts
([MILESTONES.md](MILESTONES.md)). A task can be linked to a milestone, so the team sees what each
payment covers.

Code:

- `api/models/workspace.model.js`
- `api/services/workspace.js` (roles, permissions, dependency rules, member replacement)
- `api/controllers/workspace.controller.js`
- `api/routes/workspace.route.js`
- UI: `frontend/src/pages/Workspace/Workspace.jsx`

Tests:

- `api/tests/workspace.test.js` (7 tests)
- `e2e/workspace.mjs` (browser, in CI)

## Permissions

| Permission | Client | Supervisor | Freelancer | Admin |
|---|---|---|---|---|
| View tasks, documents, scope, risks, activity | ✓ | ✓ | ✓ | ✓ (read-only) |
| Create tasks | ✓ | ✓ | ✓ (assigned to themselves) | |
| Assign, reassign, edit any task, cancel, reopen | ✓ | ✓ | own tasks only, no reassigning to others | |
| Start, block or unblock a task | ✓ | ✓ | when assigned | |
| Submit work on a task | | | when assigned | |
| Review: approve or ask for changes | ✓ | ✓ | | |
| Add documents and versions | ✓ | ✓ | ✓ | |
| Propose a scope change | ✓ | ✓ | ✓ | |
| Advise on a scope change | | ✓ | | |
| **Decide** a scope change | ✓ | | | |
| Raise a risk | ✓ | ✓ | ✓ | |
| Update any risk | ✓ | ✓ | the raiser or owner | |
| **Accept** the delivered project | ✓ | | | |

The supervisor coordinates (plans, assigns, reviews, advises) but **does not decide scope, accept
the project or move money**. This matches the thesis: the intermediary is hired by the client
and works for the client.

## Tasks

- **Workflow:** `todo → in_progress → review → done`, plus `blocked` (with a required reason) and
  `cancelled`. A task becomes **done only through an approved review**; there is no direct move
  to done.
- **Dependencies:**
  - A task can't start or be submitted while a task it depends on isn't done (cancelled
    dependencies don't block).
  - Self-dependencies, dependencies on other projects' tasks and **cycles** are refused. The
    cycle check walks the project's dependency graph breadth-first.
- **Submissions:**
  - Each submission keeps its note, files and links.
  - The review decision (approved, or changes requested with a required explanation) is stored
    on that submission, so the full **revision history** stays visible.
  - `revisionCount` counts change requests.
  - Nobody reviews their own submission.
- **Acceptance criteria** per task are listed for the reviewer.
- **Concurrency:** updates are conditional on the task's `rev` and `status`. Two people acting at
  once get a 409 instead of overwriting each other.

## Documents

A document is a title plus a list of **versions**: file, note, author and date, up to 50.
Uploading a new version never replaces history. Only the person who added a document, or the
client, can archive it.

## Scope changes

- Any member proposes a change, with an estimated cost and delay.
- The supervisor can **advise** (approve or reject, with a note). Only the client **decides**.
  The proposer can withdraw.
- An approved change with a cost doesn't spend anything by itself. The money is agreed through a
  milestone change on the contract or a new hire, both bounded by the budget.

## Risks

A risk register with likelihood × impact (1–5 each, score out of 25), an owner, a mitigation and a
status. A score of 15 or more notifies the team.

## Activity log

- Every action writes an entry: who, what, when, and a link to the task, document, scope change
  or risk.
- The collection is **append-only**: Mongoose hooks refuse updates and deletes, and a test checks
  this.

## Replacement

When a freelancer leaves, through an ended contract or a refunded or cancelled hire:

- they lose access to the workspace at once, because access is computed from the current team;
- their open tasks are **unassigned** and moved back to `todo`;
- the client is notified to reassign them.

Their submissions and the activity entries stay as history.

## Final acceptance

The client can accept the project when every non-cancelled task is done, no scope change or
contract amendment is waiting, every paid order and funded milestone is delivered, no agreed
milestone is left unfunded and nothing is in dispute. This is stored on the project (`acceptance`)
and announced to the team, with whatever payments are still open. After that the work is frozen.
Payments are still released per order or milestone. See [PROJECT_LIFECYCLE.md](PROJECT_LIFECYCLE.md)
for the full rules and how races with acceptance are closed.

## Limitations

- **No drag-and-drop on the board.** Status changes use the task's buttons, which keeps the
  workflow rules explicit.
- **No Gantt or critical-path view yet.** Dependencies and due dates are stored, so one can be
  added.
- **No time tracking.**
- **Activity paging is by date** (`?before=`). It shows 50 entries per page.
