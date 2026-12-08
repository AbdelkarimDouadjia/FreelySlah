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
| Demo data | Seeding refused in production; resetting a production DB refused | `scripts/seed.js` |
| Dependencies | API `npm audit`: 0. Frontend: the non-breaking fixes were applied; the rest is listed below | — |

## Known gaps (open)

| Gap | Risk | Plan |
|---|---|---|
| `react-router-dom` 6: open-redirect advisories in `<Link>` and `useNavigate` with crafted paths | High | Upgrade to 7.x and re-run the browser tests. **Mitigated:** the only user-controlled navigation (`?next=` after login) now goes through `safeNextPath`, which rejects `//host`, `/\host` and control characters (checked in a browser on 2026-12-08). Before this fix, `?next=//evil.com` was accepted. |
| `swiper` 11: prototype pollution | High (exploitable only with attacker-controlled options) | Upgrade to 14.x |
| `react-quill` / quill 1.x: XSS | Medium (server-side HTML sanitising mitigates it) | Replace with a maintained editor |
| `firebase` 10: bundled undici/grpc advisories, which mostly affect Node use rather than the browser | Medium | Upgrade to the current major version |
| No email verification | High (fake accounts, spam) | Backlog P1 |
| No account lockout or 2FA for admins | High | Backlog P1: TOTP for admins at least |
| Uploads trust the client's MIME type; no virus scan | Medium | Check magic bytes; use Cloudinary moderation or ClamAV |
| No audit log of admin actions (refunds, payouts, suspensions) beyond fields on the records | Medium | Append-only admin audit collection |
| No structured logs or error tracking | Medium | Sentry plus JSON logs |
| Data retention and account deletion policy not written | Medium (privacy) | Privacy notice plus a deletion flow |

## Reporting

Report security issues privately to the maintainer, not in public issues.
