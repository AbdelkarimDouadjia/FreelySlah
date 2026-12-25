# Remaining blockers

Each blocker below is something code alone can't solve. For each one: why it matters, who can
unblock it, and what stays disabled or unproven until then. Development continues without them;
nothing here is needed to run the local demo or CI.

**Standing rules:**
- Live payments stay off.
- Nothing is bought or subscribed to without the owner's approval.
- Secrets never go in chat, issues, commits or any file in the repository.

## External accounts and infrastructure

| Blocker | Why it matters | Who unblocks it | Until then |
|---|---|---|---|
| **Legal approval of holding client funds and paying out** freelancers and supervisors | Payments go to the platform's merchant account and are paid out later. That may need a licence or a specific agreement. | An Algerian lawyer or accountant, and Chargily (describe the marketplace model to them) | No live payments: a live provider is never offered or charged unless `LIVE_PAYMENTS_APPROVED=true` and it is listed in `LIVE_PAYMENT_PROVIDERS` |
| **Chargily sandbox (test) keys** | The real checkout and its signed webhooks have only been simulated | You: a Chargily Pay account in test mode ([steps](#chargily-test-mode)) | Test payments (`mock`) in development and in the demo |
| **Own domain and paid hosting** | The public demo already has an HTTPS address, but on a free host that sleeps when idle and shares its domain name with other sites | You: a domain, then a paid plan or a small VPS ([DEPLOYMENT.md](DEPLOYMENT.md)) | The demo at [freelyslah.onrender.com](https://freelyslah.onrender.com), first page in about 50 seconds after a pause |
| **A new key for the mail service** | Email verification, password reset and admin two-factor setup need real mail. Brevo is connected, but refuses the current key | You: create a key in Brevo and put it in the host's settings ([steps](#smtp)) | No email leaves the public demo; the reset page and the admin overview say so |
| **Alert receiver and uptime monitor** | Prometheus evaluates the alert rules but has nowhere to send them | You: a channel (email, Telegram, SMS). The public site is already checked from outside every hour by GitHub, which emails you when it is down | Check `127.0.0.1:9090/alerts` by hand ([OPERATIONS.md](OPERATIONS.md#monitoring)) |
| Stripe eligibility | Algeria isn't a supported Stripe merchant country | A company in a supported country, then Stripe Connect | `STRIPE_SECRET_KEY` empty: the option is hidden |
| Cloudinary, Firebase (optional) | External file hosting and Google sign-in | You | Files on the server's disk; email login only |

## Evidence that needs people or hardware

| Blocker | Why it matters | Who unblocks it | Until then |
|---|---|---|---|
| **Optional LLM API testing** | The requirements analysis can use Claude; only the built-in rules are tested and measured | You: an API key on the server ([steps](#llm-api-key)), then the labelled set described in [AI_EVALUATION.md](AI_EVALUATION.md#still-to-do) | `AI_PROVIDER=rules`, labelled as such in the interface |
| **Independent human annotations** | Matching quality has only been measured on labels written by the developer | Two or more annotators who know the Algerian market and did not build the system ([INDEPENDENT_EVALUATION.md](INDEPENDENT_EVALUATION.md)); the runner refuses to report without two annotators and κ ≥ 0.4 | No relevance claims beyond the seed set, which is labelled as self-written |
| **Embeddings on independent data** | Three models were run on a CPU: on 12 self-written briefs none justified a change, but LaBSE alone did better than the hybrid when the category is missing ([AI_EVALUATION.md](AI_EVALUATION.md#embeddings-three-real-models-on-a-cpu)) | The same annotators as above, then the kit in [EMBEDDINGS.md](EMBEDDINGS.md) | The hybrid ranking, without embeddings |
| **Native language review** (French, Arabic, Darija) | Every screen is translated, but by the developer, not reviewed by native speakers | Native reviewers; the coverage report lists every string ([I18N.md](I18N.md)) | Translations are not described as reviewed |
| **Real user validation** | Nothing has been tried by real clients, freelancers or shops | A closed beta with a few real users | Results come from tests and synthetic data only |

## Secure configuration

Every credential goes into the server's `.env` file (or `.env.local` for the local demo), which
Git ignores. Edit it on the server itself, for example over SSH with `nano .env`, then restart
the API (`docker compose up -d api`).

Don't paste a key into a chat, an issue, a commit or a document. If one is exposed anywhere,
revoke it at the provider and create a new one. Check that the file is ignored:

```bash
git check-ignore .env
```

It should print `.env`.

### Chargily test mode

1. Create a Chargily Pay account and stay in **test mode**.
2. In its dashboard, copy the **test** secret key.
3. On the server, set in `.env`:

   ```
   CHARGILY_SECRET_KEY=<the test secret key>
   CHARGILY_MODE=test
   ENABLE_MOCK_PAYMENTS=false
   LIVE_PAYMENTS_APPROVED=false
   ```

4. In the Chargily dashboard, set the webhook URL to
   `https://<your domain>/api/payments/webhook/chargily`. Webhooks are verified with the
   signature Chargily sends; an unsigned or wrongly signed call is refused.
5. Pay a test order with a Chargily test card, then run `node scripts/reconcile.js` in the API
   container. It should report that everything reconciles.

`CHARGILY_MODE=live` stays unused until the legal approval above. Even with live keys, the
platform neither offers nor charges a live provider unless `LIVE_PAYMENTS_APPROVED=true` and the
provider is listed in `LIVE_PAYMENT_PROVIDERS`. A demo server (`DEMO_MODE=true`) refuses to start
with `LIVE_PAYMENTS_APPROVED=true`.

### SMTP

Brevo (works on hosts that block SMTP ports, such as Render's free plan):

```
BREVO_API_KEY=<API key, set only in the host's environment settings>
MAIL_FROM=FreelySlah <the sender address verified in Brevo>
```

Or any SMTP server:

```
SMTP_HOST=<host>
SMTP_PORT=587
SMTP_SECURE=false
SMTP_USER=<user>
SMTP_PASS=<password or app token>
MAIL_FROM=FreelySlah <no-reply@your-domain>
```

Use port 465 with `SMTP_SECURE=true` if the provider asks for it. After a restart, register a
test account: the verification email should arrive. Keep `EMAIL_VERIFICATION_REQUIRED=true` and
`ADMIN_MFA_REQUIRED=true` on any server reachable from the internet.

### LLM API key

```
AI_PROVIDER=anthropic
ANTHROPIC_API_KEY=<key from the Claude Console>
```

The provider receives what the client typed for the analysis (title, budget, description, answers to its questions) and the wilaya, deadline and needs the rules detected. It never receives account data, credentials, payment data or files. Clients should be told this before using it with real briefs.
The analysis only suggests skills, questions and roles. It can't post a project, hire anyone or
move money. Set a monthly spending limit in the provider's console. `AI_PROVIDER=rules` turns it
off again.

## Engineering work still open (not blocked)

See [RELEASE_READINESS.md](RELEASE_READINESS.md) for the current gaps, and the backlog in
[audit/CURRENT_STATE.md](audit/CURRENT_STATE.md#remediation-backlog-prioritised). Open items
include:
- matching latency above about 50,000 sellers ([AI_EVALUATION.md](AI_EVALUATION.md#still-to-do));
- human review and SMTP delivery checks for localized account emails, including fallback language;
- confirming, with the relevant bodies, the list of trades that carry a credential warning;
- road distances: geo search uses straight-line distances between wilaya capitals.
