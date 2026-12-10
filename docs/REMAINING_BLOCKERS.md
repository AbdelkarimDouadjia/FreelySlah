# Remaining blockers

Each blocker below is something the code alone can't solve. For each one: who can unblock it, and what stays disabled until then.

| Blocker | Why it matters | Who / what unblocks it | Until then |
|---|---|---|---|
| **Legality of holding client funds ("escrow") and paying out freelancers and supervisors** | Payments go into the platform's merchant account and are paid out later. That may need a licence or a specific agreement. | Chargily (describe the marketplace model), an Algerian lawyer or accountant | Chargily only in **test** mode; no live payments |
| Chargily **test** keys and a public HTTPS URL | Needed to run the real checkout and webhooks end to end (only simulated so far) | You: create a Chargily Pay account, copy the test secret key into `.env` as `CHARGILY_SECRET_KEY` with `CHARGILY_MODE=test`, and deploy to a domain | Test payments (`mock`) in development only |
| Stripe eligibility | Algeria isn't a supported Stripe merchant country | A company in a supported country, then Stripe Connect | Leave `STRIPE_SECRET_KEY` empty: the option is hidden |
| Email provider (SMTP or Resend) | Password reset, and the email verification to come | You: SMTP credentials in `.env` (`SMTP_*`, `MAIL_FROM`) | Reset emails are logged, not sent |
| `ANTHROPIC_API_KEY` | Claude-based planning (and the evaluation) | You: Claude Console → API key, into `.env` on the server, never in chat or git | The keyword planner, clearly labelled |
| Domain and VPS | Needed for any beta | You | Local or demo only |
| Cloudinary, Firebase (optional) | File hosting and Google sign-in | You | Files stored on disk; email login only |
| Alert receiver and uptime monitor | Prometheus evaluates the alert rules but has nowhere to send them | You: choose a channel (email, Telegram bot, SMS) and an external uptime service; the receiver credentials go into the server's Alertmanager config, never in git | Check `127.0.0.1:9090/alerts` by hand ([OPERATIONS.md](OPERATIONS.md#monitoring)) |
| Evaluation labels for AI and matching | Labels must be written by people who know the market | You, or recruited annotators (see [AI_EVALUATION.md](AI_EVALUATION.md)) | Matching stays a heuristic, no quality claims |

## Engineering work still open (not blocked)

See the backlog in [audit/CURRENT_STATE.md](audit/CURRENT_STATE.md#remediation-backlog-prioritised). Acceptance scenario: done and in CI ([ACCEPTANCE.md](ACCEPTANCE.md)), using test payments only. Next: the redesign, then the blockers above. Local professions: done ([LOCAL_PROFESSIONS.md](LOCAL_PROFESSIONS.md)); credential documents now use private storage ([FILE_STORAGE.md](FILE_STORAGE.md)), and the list of trades with a credential warning needs confirming with the relevant bodies. Geo search: distance between wilaya capitals done ([GEO_SEARCH.md](GEO_SEARCH.md)); no address or road distance. French and Arabic: every screen done ([I18N.md](I18N.md)); a native review and translated emails are open.

Done since: email verification, dependency upgrades, CI, admin moderation and audit screens, milestones, the collaborative workspace (with supervisor permissions for review and advice), the supervisor (intermediary) marketplace: profiles, directory, invites, conflict of interest, advice, reports, reputation ([SUPERVISION.md](SUPERVISION.md)).
