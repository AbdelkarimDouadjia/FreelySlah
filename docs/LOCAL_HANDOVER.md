# Local handover (cloud → owner's Windows computer)

Read this first when you resume work locally. It records what the local takeover found on
2026-12-12, so a new agent doesn't have to repeat it. The authoritative project context is still
[RELEASE_CANDIDATE.md](RELEASE_CANDIDATE.md), [REMAINING_BLOCKERS.md](REMAINING_BLOCKERS.md) and
[RUN_LOCALLY.md](RUN_LOCALLY.md). This file contains no secrets. Keep it that way.

## Repository state at takeover

- Branch `develop` tracks `origin/develop`. At takeover both were at
  `67264cc4b2ee02cd8a937ab81db3dcf115cb9213`, the verified checkpoint.
- CI run [48594077067](https://github.com/AbdelkarimDouadjia/FreelySlah/actions/runs/48594077067)
  on that commit was checked through the public GitHub API: completed, success, all 4 jobs green.
- The local clone had been sitting on old `main` (`5b4883e`, the 2024 codebase) with 42
  uncommitted files from an earlier local session. They are preserved, unpushed, on the local
  branch `preserve/local-wip-2026-10` (commit `2cedc16`). They target the old codebase, not
  `develop`. Don't merge them. Nothing was discarded.
- The remote branch `claude/amazing-pascal-8rvoex` has no commits that aren't in `develop`
  (`git cherry` is empty). No cloud-only work was found in Git.
- Repair done: `.git/refs/remotes/origin/HEAD` was filled with null bytes, probably from moving the
  folder between drives, and that broke `git fetch`. It was removed and regenerated with
  `git remote set-head origin --auto`. `git fsck` is clean.

## The machine (differs from earlier assumptions)

| Item | Found |
|---|---|
| OS / CPU / RAM | Windows 11 Pro, Intel i7-8550U (4 cores, 2017), 24 GB |
| Disk free | C: about 16 GB, F: about 31 GB. The repo is on F: |
| GPU | **NVIDIA GeForce MX130, 2 GB VRAM, compute capability 5.0**, driver 561.09. **Not an RTX 5060** |
| PyTorch | 2.3.0 **CPU-only** build. No CUDA toolkit |
| Node / npm | Node **23.10.0** (CI uses 24; Node 23 is past end of life), npm 11.16 |
| Python | 3.12.1, `uv` available |
| Docker | **Not installed.** WSL 2 is present (Ubuntu, stopped) |
| MongoDB | Not installed |
| Git / gh | Git for Windows, `core.autocrlf=true`; `gh` signed in through the OS keyring |

Consequences:
- `deploy\local\start.ps1` can't run until Docker Desktop is installed (WSL 2 backend). Docker
  needs several GB, and C: has little room. Consider moving Docker's disk image to F:.
- The embedding experiments in [EMBEDDINGS.md](EMBEDDINGS.md) assumed an RTX 5060. On this
  machine, either use a different computer with that GPU, or run the small benchmark
  (24 briefs × 61 profiles) on the CPU, which is slow but feasible. Check that the chosen PyTorch
  CUDA build still supports compute capability 5.0 before relying on the MX130.

## Local hazards

- **`api/.env` is a leftover from the 2024 codebase** and is gitignored. It defines `MONGO`
  (an old cloud database), `STRIPE` and `JWT_KEY`. `api/config/env.js` loads it with dotenv
  and accepts `STRIPE` as a fallback for `STRIPE_SECRET_KEY`. Effects:
  - backend tests run from `api/` enable Stripe and fail (`marketplace.test.js`);
  - a native `npm run dev` in `api/` would connect to the old cloud database.

  The Docker demo uses `.env.local` and isn't affected. Rename or retire `api/.env` (owner's
  decision) before any native run. Until then, run tests with those variables blanked (below).
- The remote URL in `.git/config` contains a GitHub token in plain text. It is redundant because
  `gh` is already authenticated. The owner should run
  `git remote set-url origin https://github.com/AbdelkarimDouadjia/FreelySlah.git`, then revoke
  that token on GitHub.

## Windows portability notes

- `npm test` in `api/` uses POSIX syntax (`NODE_ENV=test node …`), which `cmd.exe` can't run.
  Run the same command from Git Bash.
- `new URL(..., import.meta.url).pathname` breaks on Windows: it doubles the drive letter, and
  the space in this repo's path becomes `%20`. Fixed in `frontend/scripts/i18n-check.mjs` and
  `api/eval/embeddings/export-texts.js` with `fileURLToPath`. Use `fileURLToPath` in new scripts.
- `api/tests/collaboration.test.js` waited a fixed 300 ms for fire-and-forget matching
  notifications. On this CPU they took 227 to 437 ms, so the test failed intermittently. It now
  polls for up to 5 s; the assertions are unchanged.

## Running the backend tests without Docker

Use a disposable MongoDB 7 replica set on port 27018 (never 27017, which is reserved for a demo
database), with a throwaway data directory. The portable Windows zip from
`fastdl.mongodb.org` works without installation; check its `.sha256` file before unzipping. Start
it, then initiate the replica set once:

```bash
mongod --replSet rs0 --port 27018 --bind_ip 127.0.0.1 --dbpath <throwaway dir>
# initiate once (from api/, uses the driver bundled with mongoose):
node -e 'const{MongoClient}=require("mongodb");(async()=>{const c=await MongoClient.connect("mongodb://127.0.0.1:27018/?directConnection=true");await c.db("admin").command({replSetInitiate:{_id:"rs0",members:[{_id:0,host:"127.0.0.1:27018"}]}});await c.close()})()'
```

Then, from `api/` in Git Bash:

```bash
MONGO_TEST="mongodb://127.0.0.1:27018/freelyslah_test?replicaSet=rs0" NODE_ENV=test \
STRIPE= MONGO= JWT_KEY= VITE_FIREBASE_API_KEY= \
node --test --test-concurrency=1 tests/*.test.js
```

The full suite takes about 9 minutes on this CPU (much longer than on CI).

## Local baseline (2026-12-12, commit 67264cc plus the fixes below)

| Check | Result |
|---|---|
| Frontend lint (`npx eslint src --ext .js,.jsx`) | Pass |
| Frontend build (`npx vite build`) | Pass |
| Strict translation check | Pass after the path fix: fr 2241/2241, ar 2241/2241 (same as CI) |
| Backend tests, legacy `api/.env` active | 247/249. Both failures are environmental: Stripe enabled by the legacy `STRIPE` variable, and a 300 ms notification wait in `collaboration.test.js` under full-suite load. Both files pass alone with a clean environment (collaboration 3/3 runs) |
| Backend tests, clean environment, before the test fix | 248/249. Only the collaboration notification test failed |
| Backend tests, clean environment, with the test fix | **249/249** (same as CI) |
| Browser suites, financial reconciliation, local site on :8080 | Not run: they need Docker (or a native API and web setup), which isn't installed |

## Native demo without Docker (Phase 4)

While Docker is not installed, the demo runs natively. Nothing about it is in the repository,
because the launcher holds generated local secrets.

- Data: `%LOCALAPPDATA%\FreelyPhase4\db`, MongoDB 7 replica set `rs4` on `127.0.0.1:27019`,
  database `phase4_demo`. **Keep this folder: it is the demo data.**
- MongoDB binary: `%LOCALAPPDATA%\FreelyPhase4\mongodb-7.0.14\bin\mongod.exe`.
- Launcher: `%LOCALAPPDATA%\FreelyPhase4\resume.cjs`, run from the repository root. It starts
  the API on `127.0.0.1:8800` with demo mode, mock payments and blank legacy variables (it never
  reads `api/.env`). Vite serves the web on `8080` and proxies `/api` to 8800.
- Run Vite from the physical `F:\…` path, not through the `C:\Users\…\Desktop` junction:
  through the junction, Vite served raw JSX and the page stayed blank.
- Browser suites and destructive tests use other databases (`phase4_<tag>`) on the same server,
  never `phase4_demo`.

## Next steps

1. Owner: decide whether to install Docker Desktop, retire `api/.env`, and remove the token from
   the remote URL.
2. Once Docker works: `start.ps1`, then verify the items in RUN_LOCALLY.md and run the browser
   suites against a **separate** disposable stack, not the demo volumes.
3. Install Node 24 (as in CI) through a version manager, not as a second global install.
4. Embeddings: confirm which computer has the RTX 5060 before planning GPU work.
