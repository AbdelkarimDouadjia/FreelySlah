# Security

This file records the controls that are actually in the code, and the gaps that are known. It is not a penetration test report: none has been done.

## Controls in place

| Area | Control | Where |
|---|---|---|
| Sessions | JWT in an `httpOnly` cookie; `Secure` in production; `SameSite=Lax`; 7-day expiry | `middleware/jwt.js`, `config/env.js` |
| Passwords | bcrypt hashes; reset tokens by email | `controllers/auth.controller.js` |
| CSRF | Cookies are `SameSite=Lax` (not sent on cross-site POSTs); CORS allow-list (`CORS_ORIGINS`) with credentials | `app.js` |
| Headers | Helmet | `app.js` |
| Rate limits | General API, auth (15 min window), strict (password reset, contact), AI (20 per hour) | `middleware/security.js` |
| NoSQL injection | `$`- and dotted keys are stripped from body, params and query; query values forced to strings; zod validation on inputs | `middleware/security.js`, controllers |
| Mass assignment | Explicit `pick` and zod schemas | controllers |
| Uploads | Size and count limits, type allow-list checked against the file's bytes (no SVG, no executables), per-folder types; contents inspected: zips with executables, nested archives, traversal paths, encryption or bombs, Office macros, PDFs with JavaScript or `/Launch` are refused; RAR and 7z not accepted | `middleware/upload.js`, `services/fileSignature.js` |
| Private files | Messages, deliveries, proposals, workspace files, project briefs and credential documents are stored outside the public folder and served only by `/api/files/:id` after an access check at download time; short-lived signed links bound to their issuer and revoked with their access or sessions; attachments must be the user's own uploads for the same purpose, stored with server-built URLs; admin reads audited; legacy public copies migrated with a manifest, quarantine and restore. See [FILE_STORAGE.md](FILE_STORAGE.md) | `services/storage.js`, `services/fileAccess.js`, `services/fileMigration.js`, `tests/files.test.js` |
| WebSocket | Handshake requires a valid JWT; typing and messages are checked against conversation membership | `services/socket.js` |
| Authorization | Owner, participant and admin checks on orders, proposals, projects and payments; the supervisor sees proposals only on their own project | controllers; `marketplace.test.js` and `collaboration.test.js` cover 403 cases |
| Payments | Signed webhooks, replay protection, amount, currency and reference checks, idempotent state changes, ledger with unique keys | [PAYMENTS.md](PAYMENTS.md) |
| Production config | Refuses to start without a strong `JWT_KEY`, with mock payments on, or without transaction support | `config/env.js`, `server.js` |
| Database | MongoDB with a password and a keyfile, no published port, reachable only on the compose network | `docker-compose.yml` |
| Demo data | Seeding in production only with `DEMO_MODE=true`, which can't be combined with live payments; resetting a production DB refused | `scripts/seed.js`, `config/env.js` |
| Live payments | Off until `LIVE_PAYMENTS_APPROVED=true` and the provider is listed in `LIVE_PAYMENT_PROVIDERS`; a live key alone enables nothing | `services/payments/index.js` |
| CI | GitHub Actions with a read-only token and no secrets; audits fail the build on high-severity advisories | `.github/workflows/ci.yml` |
| Email verification | Hashed, single-use tokens (24 h; 1 h for an email change); resend cooldown 60 s and 5 per hour; ordering, posting projects and services, proposals, reviews and withdrawals need a verified address; a password reset also proves the address | `auth.controller.js`, `requireVerified` |
| Email change | Needs the password; nothing changes until the link sent to the new address is opened; the old address is told about the request and the change; every session ends afterwards; the profile endpoint can't change the email | `changeEmail`, `verifyEmail` |
| Password policy | NIST SP 800-63B style: 10+ characters, blocklist of common passwords (also with digits appended), no name or email inside, no composition rules | `services/passwordPolicy.js` |
| Lockout | 8 wrong passwords or 2FA codes lock the account for 15 minutes, on top of the per-IP rate limits; a password reset unlocks it | `login`, `mfaLogin` |
| Sessions | Every JWT carries the account's token version. A password change or reset, an email change, turning 2FA on or off, or "log out everywhere" ends every older session (HTTP and socket). Signing out ends that one session on the server, so a copied cookie stops working. A session is renewed at most once a day while it is used, up to 30 days after the password was typed; administrators are never renewed. Whatever ends a session (also a suspension) closes its live connections at once | `middleware/jwt.js`, `services/socket.js`, `tests/session.test.js`, `tests/liveConnections.test.js` |
| Two-factor authentication | TOTP (RFC 6238, checked against the RFC test vectors), ±1 step, a code can't be reused, 8 hashed single-use recovery codes. **Admins need a 2FA session in production** (`ADMIN_MFA_REQUIRED`) | `services/totp.js`, `requireAdmin` |
| Development mail | Mail capture at `/api/dev/mail`, never mounted in production; production refuses to start without SMTP while verification is on | `services/mailer.js`, `config/env.js` |
| Admin audit trail | Every state-changing admin request (refused ones too) is recorded with the admin, route, target, result, IP and whether the session used 2FA; secrets are redacted; the collection refuses updates and deletes at the application level. Admin → Audit log | `middleware/audit.js`, `models/adminAudit.model.js` |
| Account deletion | Anonymisation: name, contact details, profile, payout details and listings go; orders, payments and the ledger stay without personal data (accounting). Refused while orders, refunds, withdrawals or a wallet balance are open | `services/accounts.js` |
| Data export | `GET /users/me/export`: profile, listings, orders, messages sent, ledger, withdrawals, reports (Settings → Password & security) | `services/accounts.js` |
| Moderation | Users report services, products, projects, profiles, reviews and messages (a message only by a member of its conversation); one open report per person and target; moderators hide content or suspend the owner, which closes every report on that target and tells each reporter | `controllers/report.controller.js`, Admin → Reports |
| Logs | One JSON line per request and per error in production, with a request id (`X-Request-Id`, also returned in 5xx responses); signed-link signatures, reset and verification tokens, email addresses in URLs, passwords, cookies, JWTs, API keys and database passwords are redacted in the API's access, error and mail logs; the nginx access log has no query strings or referrers; reset pages send `Referrer-Policy: strict-origin-when-cross-origin` | `services/log.js`, `services/redact.js`, `frontend/nginx.conf`, `tests/logging.test.js` |
| Dependencies | API `npm audit`: 0. Frontend: 0 high or critical after React Router 7, Firebase 13, `react-quill-new` (Quill 2), Swiper removed; overrides for `@grpc/grpc-js` and `ws`. 2 low quill advisories remain upstream | `frontend/package.json` |

## Known gaps (open)

| Gap | Risk | Plan |
|---|---|---|
| Virus scanning is by signature (ClamAV, required in production, fails closed; flagged files go to an admin quarantine), so a new exploit in a valid file can still pass; content is also checked against its declared type and inspected for executables, macros and scripts, and private files are served as downloads in a sandbox | Low | Keep ClamAV signatures updated (the image does it); check the scanner with the EICAR file in staging |
| Errors are recorded and administrators are told (Admin → Errors). GitHub checks the public site from outside every hour (`.github/workflows/uptime.yml`), so an outage can last up to about an hour before anyone knows | Low | A monitor that checks every minute, before real payments |

## Incidents

### Password hashes in public user cards (fixed in 2d3ba27)

**What happened.** The `password` field of the user model was declared with `select: true`. In
Mongoose that doesn't just allow the field, it forces it into every projection, including the
short "user card" projections (`USER_CARD_FIELDS`) used with `.lean()`. `.lean()` skips the
`toJSON` transform that normally strips the field, so the bcrypt hash of the author was returned
by `GET /api/gigs`, and by contract, proposal and workspace responses that embed a user card.

**Exposure.** From the first version of the rebuilt API (December 2026) until the fix. The project
has not been deployed publicly, so as far as is known only local and CI test accounts were
exposed. Hashes are bcrypt with cost 10, which makes cracking slow but not impossible for weak or
reused passwords.

**Fix.** The field is now `select: false`; every place that checks a password (login, password
change, email change, 2FA setup and disable, account deletion) ask for it with `+password`.
`api/tests/security.test.js` walks the public and member endpoints and fails if any response
contains a bcrypt hash; it was checked to fail with the old setting.

**If this had been in production.** Treat every hash as exposed: increment every account's
`tokenVersion` to end sessions, ask everyone to change their password at next login, tell users
what happened, and check the logs for bulk listing requests.

## Reporting

Report security issues privately to the maintainer, not in public issues.
