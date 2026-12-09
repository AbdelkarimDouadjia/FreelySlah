# File storage and access

Before this change, every upload was written under `uploads/` and served by Express at `/uploads/…` to anyone who had the URL. Profile credentials, deliverables and chat attachments were therefore protected only by a hard-to-guess file name, and a URL that leaked once (in a log, a forwarded message or a browser history) was readable forever.

Files are now split into two classes, and private files are checked at download time.

## Classification

| Folder | Class | What goes there | Who can read it |
|---|---|---|---|
| `avatars`, `stores`, `news`, `products` | public | pictures only | anyone |
| `gigs` | public | pictures and videos of a service | anyone |
| `portfolio` | public | portfolio images, videos and PDFs | anyone |
| `projects` | public | attachments of a project **listing**, shown to every freelancer who may apply | anyone |
| `messages` | private | chat attachments | the conversation's participants |
| `deliveries` | private | order deliveries | buyer, seller, and the project's supervisor |
| `proposals` | private | files sent with a proposal | its author, the project's client and supervisor |
| `workspace` | private | task submissions and shared documents | the project's **current** client, supervisor and hired freelancers |
| `credentials` | private | licences, diplomas, certificates | the owner only |
| `misc` (and anything unknown) | private | everything else | the owner only |

The uploader can always read their own file, and admins can read every private file. An admin needs a two-factor session where that is required, as for every admin route, and each admin read is written to the admin audit log.

**Project listing attachments stay public on purpose**: the listing is how freelancers decide to apply. Confidential material belongs in the workspace, which only members can open. The project form says so.

## How it works

1. **Upload.** `POST /api/uploads?folder=…` checks the file's bytes against the declared type (`services/fileSignature.js`). It refuses executables (PE, ELF, Mach-O, `#!` scripts), SVG, and anything whose bytes don't match its label. Public folders also restrict types, so an avatar must be a picture.
2. **Private storage.** A private file is written under `PRIVATE_UPLOAD_DIR` (default `private_uploads`, mode 600 and never served), or to Cloudinary as an `authenticated` asset. It gets a `StoredFile` record: owner, type, size, SHA-256, backend and key. Its URL is `/api/files/<id>`.
3. **Attaching.** When a message, delivery, proposal, workspace submission or document, or credential references files, the server checks that each one is a private upload **of the same user** (`claimFiles`). It then records a binding such as `{ kind: "workspace", id: <projectId> }`. These are refused:
   - someone else's file id;
   - a public `/uploads` URL;
   - an outside link (workspace submissions have a separate `links` field for those).
4. **Download.** `GET /api/files/:id` reloads the file's bindings and checks them against the **current** state: the conversation's participants, the order's parties, the project's members. A freelancer removed from a project loses access to the other members' files immediately, but keeps their own uploads.
   - The response sends `Content-Disposition: attachment` (raster images inline), `nosniff`, a sandboxing CSP and `Cache-Control: private, no-store`.
   - A user without access gets `404`, the same as a missing file, so file ids can't be probed. Anonymous users get `401`.
5. **Signed links.** `GET /api/files/:id/link` returns a URL valid for `FILE_LINK_TTL_SEC` (default 5 minutes), for viewers that can't send the session cookie.
   - It is signed with HMAC-SHA-256 over the file id and the expiry, using a key derived from `JWT_KEY`.
   - Changing the file id, the expiry or the signature gives `403`.
   - On Cloudinary, a download redirects to a provider URL that expires after the same time.
6. **Static files.** `/uploads/<folder>/…` serves only the public folders, with `nosniff` and a sandboxing CSP. Anything else under `/uploads`, including files written there before this change, returns `404`.
7. **Housekeeping.**
   - Uploads not attached to anything within 24 hours are erased by an hourly job.
   - Removing a credential erases its document.
   - Deleting an account erases its credential documents and unattached uploads. Files shared in messages, deliveries, proposals or a workspace stay with the people they were shared with, as part of their records.

## Migrating existing data

Files uploaded before this change, in private contexts, still sit in the public folder. They are already unreachable, because step 6 refuses them, but their references are broken until migrated.

```bash
cd api && npm run migrate:files            # dry run: counts what would move
cd api && npm run migrate:files -- --apply # move into private storage, rewrite references, erase public copies
```

The migration covers message attachments, order deliveries, proposal attachments, workspace submissions and documents, and credential documents. It is idempotent.

Files on public Cloudinary URLs are only counted by default. With `--fetch-remote` they are copied into private storage, but the public original must then be deleted from the Cloudinary console. That step was not tested here, because no Cloudinary account is configured.

## Tests

`api/tests/files.test.js` has 11 tests. They cover:
- anonymous users and unrelated users being refused;
- conversation participants versus a third person;
- current versus former workspace members;
- order and proposal parties, the supervisor, and a competing freelancer;
- credential theft (declaring someone else's document);
- admin access with an audit entry;
- signed links that are valid, expired, tampered with, re-pointed at another file, or extended;
- disguised executables, SVG and mismatched types;
- the legacy public paths;
- orphan purging, erasure on account deletion, and the migration (dry run, apply, idempotence).

In the browser, `e2e/local.mjs` uploads a real certificate through the settings page. It then checks that the owner and an admin can open it, while an anonymous visitor (401) and another user (404) can't.

## Limits

- **Cloudinary private delivery is not tested against the real service.** The code uses the SDK's `authenticated` uploads and `private_download_url`, but no account is configured here. Test it in staging before relying on it.
- **No malware scanning.** Signature checks stop disguised executables and active content, but not, for example, a malicious macro inside a genuine Word file. A scanner such as ClamAV can be added at upload time if needed.
- **Retention.** Files shared in contracts are kept for as long as their records exist. No time-based retention rule is defined yet; that is a legal decision.
- **Signed links can be shared.** Anyone holding one can use it until it expires, which is what such a link is for. Keep the time-to-live short.
