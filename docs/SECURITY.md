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
| Uploads | Size and count limits, MIME allow-list, stored outside the code or on Cloudinary | `middleware/upload.js`, `services/storage.js` |
| WebSocket | Handshake requires a valid JWT; typing and messages are checked against conversation membership | `services/socket.js` |
| Authorization | Owner, participant and admin checks on orders, proposals, projects and payments; the supervisor sees proposals only on their own project | controllers; `marketplace.test.js` and `collaboration.test.js` cover 403 cases |
| Payments | Signed webhooks, replay protection, amount, currency and reference checks, idempotent state changes, ledger with unique keys | [PAYMENTS.md](PAYMENTS.md) |
| Production config | Refuses to start without a strong `JWT_KEY`, with mock payments on, or without transaction support | `config/env.js`, `server.js` |
| Database | MongoDB with a password and a keyfile, no published port, reachable only on the compose network | `docker-compose.yml` |
| Demo data | Seeding in production only with `DEMO_MODE=true`, which can't be combined with live payments; resetting a production DB refused | `scripts/seed.js`, `config/env.js` |
| Live payments | Off until `LIVE_PAYMENTS_APPROVED=true` and the provider is listed in `LIVE_PAYMENT_PROVIDERS`; a live key alone enables nothing | `services/payments/index.js` |
| CI | GitHub Actions with a read-only token and no secrets; audits fail the build on high-severity advisories | `.github/workflows/ci.yml` |
| Dependencies | API `npm audit`: 0. Frontend: 0 high or critical after React Router 7, Firebase 13, `react-quill-new` (Quill 2), Swiper removed; overrides for `@grpc/grpc-js` and `ws`. 2 low quill advisories remain upstream | `frontend/package.json` |

## Known gaps (open)

| Gap | Risk | Plan |
|---|---|---|
| No email verification | High (fake accounts, spam) | Backlog P1 |
| No account lockout or 2FA for admins | High | Backlog P1: TOTP for admins at least |
| Uploads trust the client's MIME type; no virus scan | Medium | Check magic bytes; use Cloudinary moderation or ClamAV |
| No audit log of admin actions (refunds, payouts, suspensions) beyond fields on the records | Medium | Append-only admin audit collection |
| No structured logs or error tracking | Medium | Sentry plus JSON logs |
| Data retention and account deletion policy not written | Medium (privacy) | Privacy notice plus a deletion flow |

## Reporting

Report security issues privately to the maintainer, not in public issues.
