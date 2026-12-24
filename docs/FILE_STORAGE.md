# File storage and access

Before this change, every upload was written under `uploads/` and served by Express at `/uploads/…` to anyone who had the URL. Profile credentials, deliverables and chat attachments were therefore protected only by a hard-to-guess file name, and a URL that leaked once (in a log, a forwarded message or a browser history) was readable forever.

Files are now split into two classes, and private files are checked at download time.

## Classification

| Folder | Class | What goes there | Who can read it |
|---|---|---|---|
| `avatars`, `stores`, `news`, `products` | public | pictures only | anyone |
| `gigs` | public | pictures and videos of a service | anyone |
| `portfolio` | public | portfolio images, videos and PDFs | anyone |
| `projects` | private | attachments of a project brief | the client, supervisor and hired freelancers; while the project is **open**, also signed-in freelancers (to quote) |
| `messages` | private | chat attachments | the conversation's participants |
| `deliveries` | private | order deliveries | buyer, seller, and the project's supervisor |
| `proposals` | private | files sent with a proposal | its author, the project's client and supervisor |
| `workspace` | private | task submissions and shared documents | the project's **current** client, supervisor and hired freelancers |
| `credentials` | private | licences, diplomas, certificates (PDF or picture only) | the owner only |
| `misc` (and anything unknown) | private | everything else | the owner only |

The uploader can always read their own file, and admins can read every private file. An admin needs a two-factor session where that is required, as for every admin route, and each admin read is written to the admin audit log.

**Project brief attachments used to be public** (anyone with the URL). They are private since Phase 3B: anonymous visitors and accounts that aren't freelancers can't open them, and once the project is staffed only the team can. The listing still shows the file names. Older brief files in the public `projects` folder are refused at once (step 6) and moved by the migration below.

Closing an account erases the portrait, portfolio and shop photos it uploaded (each public upload records its owner in `PublicFile`; the hourly sweep retries what failed). Photos of its listings stay for the orders that show them, and photos uploaded before the record existed have no known owner.

## How it works

1. **Upload.** `POST /api/uploads?folder=…` checks the file's bytes against the declared type (`services/fileSignature.js`). It refuses executables (PE, ELF, Mach-O, `#!` scripts), SVG, and anything whose bytes don't match its label. Folders also restrict types, so an avatar must be a picture and a credential a PDF or a picture. Then it looks inside (see *Risky file types* below).
2. **Private storage.** A private file is written under `PRIVATE_UPLOAD_DIR` (default `private_uploads`, mode 600 and never served), or to Cloudinary as an `authenticated` asset. It gets a `StoredFile` record: owner, type, size, SHA-256, backend and key. Its URL is `/api/files/<id>`.
   - **Hosts without a lasting disk.** With `FILES_IN_DB=true` (`services/fileVault.js`) every upload, public or private, is also written to MongoDB (GridFS bucket `filevault`). The disk is then a cache: a missing file is brought back before it is read, after the same access checks. `FILES_DB_USER_MB` and `FILES_DB_MAX_MB` limit what one account and everyone together can keep. It is ignored when Cloudinary is set.
   - **Public photos** are resized in the browser before they are sent (`frontend/src/utils/shrinkPhoto.js`). The new copy has no camera data, so a photo doesn't reveal where it was taken.
3. **Attaching.** When a message, delivery, proposal, workspace submission or document, project brief or credential references files, the server checks that each one is a private upload **of the same user** (`claimFiles`). It then records a binding such as `{ kind: "workspace", id: <projectId> }`. These are refused:
   - someone else's file id;
   - a public `/uploads` URL;
   - an outside link (workspace submissions have a separate `links` field for those);
   - an `/api/files/<id>` URL on **another origin** (only this API's `API_PUBLIC_URL` counts);
   - a file uploaded for something else: a credential document can't be attached to a chat, nor a chat upload declared as a credential (`misc` uploads are accepted everywhere except credentials).

   The stored reference is **rebuilt by the server**: canonical URL `API_PUBLIC_URL/api/files/<id>`, name, type and size from the `StoredFile` record. Nothing the client sent (query strings, fragments, a different name or size) is kept, and a file listed twice is attached once.
   - **Concurrency.** The orphan sweep claims a record (`deletedAt`) only if it is still unattached, with a conditional update; `claimFiles` binds only records not deleted and then re-reads them. So a file attached at the moment of a sweep is either attached and kept, or refused with `409` and removed, never referenced while deleted.
4. **Download.** `GET /api/files/:id` reloads the file's bindings and checks them against the **current** state: the conversation's participants, the order's parties, the project's members. A freelancer removed from a project loses access to the other members' files immediately, but keeps their own uploads.
   - The response sends `Content-Disposition: attachment` (raster images inline), `nosniff`, a sandboxing CSP and `Cache-Control: private, no-store`.
   - A user without access gets `404`, the same as a missing file, so file ids can't be probed. Anonymous users get `401`.
5. **Signed links.** `GET /api/files/:id/link` returns a URL valid for `FILE_LINK_TTL_SEC` (default 5 minutes), for viewers that can't send the session cookie.
   - It is signed with HMAC-SHA-256 over the file id, the expiry, the issuing user, their session version (`tokenVersion`) and their two-factor flag, using a key derived from `JWT_KEY`.
   - **Revocation.** Every download reloads the issuer and checks their access again. The link dies as soon as the issuer is removed from the project (or the conversation, order…), logs out everywhere or changes password (`tokenVersion`), is suspended, or deleted. Rotating `JWT_KEY` kills every link.
   - Changing the file id, the expiry, the user, the two-factor flag or the signature gives `403`.
   - Credential documents never get links: they are only streamed to a logged-in session.
   - On Cloudinary, a download redirects to a provider URL that expires after the same time.
   - Signed links never reach a log: the API's access and error logs and the nginx access log redact `sig`, `token`, `email` and similar parameters (`services/redact.js`, `frontend/nginx.conf`).
6. **Static files.** `/uploads/<folder>/…` serves only the public folders, with `nosniff` and a sandboxing CSP. Anything else under `/uploads`, including files written there before this change, returns `404`.
7. **Housekeeping.**
   - Uploads not attached to anything within 24 hours are erased by an hourly job.
   - Removing a credential erases its document.
   - Deleting an account erases its credential documents and unattached uploads. Files shared in messages, deliveries, proposals or a workspace stay with the people they were shared with, as part of their records.

## Migrating existing data

Files uploaded before private storage, in private contexts, may still sit in the public folder: chat attachments, deliveries, proposals, workspace files, credentials and (since they became private) **project brief attachments**. Very old projects may also hold a brief's raw bytes inside the project document (`attachments.fileData`, never served). All of these are already unreachable, because step 6 refuses every non-public folder, but their references are broken until migrated.

```bash
cd api && npm run migrate:files                          # dry run: counts what would move
cd api && npm run migrate:files -- --apply               # move, rewrite references, quarantine public copies
cd api && npm run migrate:files -- --restore <runId>     # dry run of undoing a run
cd api && npm run migrate:files -- --restore <runId> --apply
```

How it stays safe:

- **Idempotent and crash-safe.** Each moved file remembers where it came from (`StoredFile.legacyUrl`). A rerun, or a run that stopped half way, reuses that copy instead of making another; references that are already private are skipped. Public copies are only touched after every reference has been rewritten.
- **Auditable.** Each run writes a manifest, `PRIVATE_UPLOAD_DIR/_migrations/<runId>.json`, rewritten after each document: for every reference the collection, document id, old and new URL, file id and SHA-256, plus where each public copy went and a summary.
- **Recoverable.** Public copies are not deleted but **moved to quarantine** in private storage, `PRIVATE_UPLOAD_DIR/_quarantine/<runId>/` (never served). `--restore <runId>` moves them back, puts the old URLs (and old projects' raw bytes) back, and deletes the private copies that run created. Once the site has been checked, delete the quarantine folder by hand.
- Uploads and private storage are separate Docker volumes, so moves fall back to copy-then-delete.

**Cloudinary: explicitly unverified.** Files on public Cloudinary URLs are only counted by default. With `--fetch-remote` they are copied into private storage, but the public original must then be deleted from the Cloudinary console, and `--restore` cannot restore Cloudinary-hosted copies. None of this has been run against a real Cloudinary account; do it in staging first.

## Tests

`api/tests/files.test.js` has 18 tests and `api/tests/logging.test.js` 6. They cover:
- anonymous users and unrelated users being refused;
- conversation participants versus a third person;
- current versus former workspace members;
- order and proposal parties, the supervisor, and a competing freelancer;
- project briefs: anonymous, non-freelancer, freelancer while open, outsider once staffed, team member, detaching a removed attachment;
- credential theft (declaring someone else's document);
- admin access with an audit entry;
- signed links that are valid, expired, tampered with, re-pointed at another file or user, extended, or with a forged two-factor flag; links dying when the issuer is removed from the project, logs out everywhere, is suspended or deleted; no links for credentials;
- disguised executables, SVG and mismatched types; zips holding executables, nested archives, traversal paths, encryption or a bomb; macros in `.docx` and `.doc`; PDFs with JavaScript or a hex-escaped `/Launch`; RAR and 7z;
- attachment URLs on another origin, duplicates, client-supplied names and sizes, files uploaded for something else, and the race between attaching and the orphan sweep;
- the legacy public paths;
- orphan purging, erasure on account deletion, and the migration: dry run, apply, a crashed run rerun without duplicates, raw bytes in old projects, quarantine, manifest, restore;
- logs: redaction of URLs, referrers, error messages and objects, the development mail log, and request ids.

In the browser, `e2e/local.mjs` uploads a real certificate through the settings page. It then checks that the owner and an admin can open it, while an anonymous visitor (401) and another user (404) can't.

## Risky file types

What is accepted is a short list (`middleware/upload.js`): raster images, PDF, Office documents, zip, plain text and CSV, common video and audio. On top of the byte-signature check, `inspectContent` (`services/fileSignature.js`) looks inside:

| Type | Refused |
|---|---|
| zip | executables, scripts, installers, disk images, shortcuts and macro-enabled Office files inside (by extension); nested archives (they can't be checked); `..` or absolute paths; password-protected entries; more than 5,000 entries; more than 1 GiB unpacked, or a suspicious compression ratio (bomb); ZIP64; a damaged directory |
| `.docx` / `.xlsx` / `.pptx` | a VBA project (`vbaProject.bin`): macros |
| `.doc` / `.xls` / `.ppt` | a VBA storage (`_VBA_PROJECT`, `VBA`, `Macros`) |
| PDF | `/JavaScript`, `/JS`, `/Launch`, `/RichMedia`, also when hex-escaped (`/#4Aavascript`) |
| RAR, 7z | always: their contents can't be listed here |

Limits of these checks:
- names inside a zip are checked, not contents; a renamed executable inside (`photo.jpg`) passes, though it would not run by double-click;
- a PDF can hide JavaScript inside a compressed object stream, which is not decompressed here;
- old binary Office files are checked by marker, not parsed;
- every private file is downloaded as an attachment (never rendered inline except raster images), with `nosniff` and a sandboxing CSP, which limits what a bad file can do in the browser.

## Malware scanning and quarantine

Every upload, public or private, is scanned by ClamAV before anything is written (`services/malwareScan.js`). The API speaks clamd's `INSTREAM` protocol over TCP, so there is no extra library.

- **Clean:** stored as before. Private records get `scannedAt`.
- **Infected:** refused with 422 (*“notes.txt” looks like malware (Eicar-Test-Signature) and was not accepted*). The bytes are kept in `PRIVATE_UPLOAD_DIR/_quarantine/malware/` with a `QuarantinedFile` record (owner, folder, name, size, SHA-256, signature). That folder is never served: not by `/uploads`, not by `/api/files`.
- **Scanner unreachable, timed out or answering with an error:** the upload is refused with 503 and nothing is stored. A scanner outage pauses uploads; it never lets an unscanned file in.
- **Admin → Quarantine** lists the flagged files: owner, signature, and whether the file was refused at upload or found by a rescan. It never offers the bytes for download. Erasing is audited.
- **Files stored before scanning was on:** `node scripts/scanFiles.js` scans private files without `scannedAt` and every public upload, including those only kept in the database. An infected private file is copied to the quarantine and unlinked (its links stop working); an infected public file is moved out of the served folder. Run it once after enabling scanning, and again after a signature update if you want old files rechecked. Files on Cloudinary are only scanned at upload.

**Configuration:**
- `MALWARE_SCAN=clamav`, `CLAMAV_HOST`, `CLAMAV_PORT`, `CLAMAV_TIMEOUT_MS`.
- Production refuses to start without `MALWARE_SCAN=clamav`, except the local demo (`DEMO_MODE=true`).
- The compose file has a `clamav` service behind the `scan` profile: `docker compose --profile scan up -d`. It needs about 1.5 GB of RAM and a few minutes to load its signatures on first start; uploads are refused until it answers.
- The local demo runs without it.

**Tests:** `api/tests/malware.test.js` (5 tests). A fake clamd speaks the real protocol and flags the standard EICAR test string. The tests cover:
- clean uploads, including multi-chunk files and public folders;
- an infected file refused, quarantined, never served, and listed and erased by admins only (the erasure is audited);
- the scanner down or answering with an error: uploads refused, nothing stored;
- the production configuration check;
- the rescan of old files.

Two mutations were checked: skipping the scan fails 3 tests, and a scanner that fails open fails the outage test.

**Limits:**
- ClamAV catches known malware by signature. A new or targeted exploit in a valid JPEG or PDF can still get through. The structural checks below and the sandboxed downloads stay in place for that reason.
- Not tested against a real clamd here: only against the protocol it documents. Check it in staging with the EICAR file.

## Limits

- **Cloudinary private delivery is not tested against the real service.** The code uses the SDK's `authenticated` uploads and `private_download_url`, but no account is configured here. Test it in staging before relying on it.
- **Signature scanning only.** ClamAV and the structural checks catch known malware and risky formats, not a new exploit hidden in a valid file (see above).
- **Retention.** Files shared in contracts are kept for as long as their records exist. No time-based retention rule is defined yet; that is a legal decision.
- **Signed links can be shared.** Anyone holding one can use it until it expires, which is what such a link is for. Keep the time-to-live short.
