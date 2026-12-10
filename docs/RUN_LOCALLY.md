# Run FreelySlah on your own computer

This starts the whole site (database, API and web) on your computer with demo data and **test
payments only**. Nothing is published on the internet: the site is reachable only from your own
computer, at `http://localhost:8080`.

## What you need

- **Docker Desktop** (Windows or macOS), or Docker Engine with the Compose plugin (Linux). On
  Windows, use the WSL 2 backend (the installer's default).
- **Git**, to download the code.
- About 4 GB of free disk space and 4 GB of RAM for Docker.

## First start

1. Open **Docker Desktop** and wait until it says it is running.
2. Open **PowerShell** and download the `develop` branch:

   ```powershell
   git clone -b develop https://github.com/AbdelkarimDouadjia/FreelySlah.git
   ```

   ```powershell
   cd FreelySlah
   ```

3. Start it:

   ```powershell
   powershell -ExecutionPolicy Bypass -File deploy\local\start.ps1
   ```

   On Linux, macOS or WSL:

   ```bash
   bash deploy/local/start.sh
   ```

The first start builds the images and takes a few minutes. When it is ready, it prints the
accounts and opens `http://localhost:8080`.

| Account | Email | Password |
|---|---|---|
| Client (Aïn Defla) | `client@demo.freelyslah.com` | `password123` |
| Freelancer (Algiers) | `amina@demo.freelyslah.com` | `password123` |
| Writer (Blida) | `leila@demo.freelyslah.com` | `password123` |
| Admin | printed by the script | stored in `.env.local` |

The script creates `.env.local` the first time, with random secrets. It is ignored by Git; don't
share it. Your own `.env` (if you have one) is never read or changed.

## See the latest changes

```powershell
powershell -ExecutionPolicy Bypass -File deploy\local\start.ps1 update
```

This gets the latest code (`git pull`), rebuilds and restarts. **Your data is kept.** If you
changed code files yourself, it stops and asks you to commit or stash them first, so nothing is
mixed or lost. Running the script without `update` rebuilds the code you already have.

The start message and `http://localhost:8080/api/health` show which version is running: the
commit, its branch and date, and "with local changes" when the code differs from that commit.

## Things to try

- **AI project brief and team**: log in as the client, *Post a project*, describe it in French,
  Arabic or Darija, click *Analyse my project*, answer the questions, then *Build this team*.
- **Team builder**: on your project, the *Team builder* tab compares complete teams within the
  budget, and explains what is missing when none fits.
- **Workspace**: after hiring (choose *Test payment*), open the project's workspace: tasks with
  dependencies, documents, reports, and the lifecycle panel that says what still blocks acceptance.
- **Team before proposals**: as a freelancer, set *Settings → Availability*. On a team project,
  the client's *Find a team* tab suggests freelancers per role; they say they're interested with a
  price and dates, and the client proposes the team. If anyone changes their terms, everyone
  confirms the new version.
- **Deadline-aware teams**: give the project a deadline and a role that starts after another. The
  team builder only offers teams that finish in time, and a freelancer whose start moves must agree
  before being hired.
- **Appointments and quotes**: on a plumber's on-site service, pick a free time (Algerian time) and
  pay the visit fee; the plumber can confirm, reschedule and send a quote.
- **Shop**: products with variants (own stock and price), cash on delivery, parcel tracking, and
  returns with a refund.
- **Near me**: *Find a product* → *Near me* lists products near the client's wilaya first.
- **Arabic**: switch the language at the top; the layout turns right-to-left.
- **Admin**: log in as the admin for moderation, withdrawals and the reconciliation page.

## Stop, restart, reset

| Command (PowerShell; on Linux/macOS use `bash deploy/local/start.sh …`) | Your data |
|---|---|
| `powershell -ExecutionPolicy Bypass -File deploy\local\start.ps1 stop` | Kept |
| `powershell -ExecutionPolicy Bypass -File deploy\local\start.ps1` (start again) | Kept |
| `powershell -ExecutionPolicy Bypass -File deploy\local\start.ps1 reset` | **Erased**, after you type `RESET` |

`reset` erases the local database and uploaded files (the Docker volumes of the
`freelyslah-local` project) and starts again from fresh demo data. It prints a warning and does
nothing unless you type `RESET`. Your code, `.env.local` and other Docker projects are not
touched. Nothing else in these scripts deletes data.

## How this differs from a real deployment

| Setting | Local demo | Real deployment |
|---|---|---|
| Payments | Test payments only (`DEMO_MODE=true`) | Chargily/Stripe, after approval |
| Address | `http://localhost:8080`, this computer only | HTTPS on your domain |
| Email | No mail server: verification and admin 2FA are off | SMTP; verification and admin 2FA on |
| AI analysis | Built-in rules (`AI_PROVIDER=rules`) | Optionally a provider with an API key |
| Upload scanning | Off (ClamAV needs about 1.5 GB of RAM) | ClamAV; uploads fail closed if it is down |
| Backups and monitoring | None | Encrypted backups, Prometheus alerts ([OPERATIONS.md](OPERATIONS.md)) |
| Data | Docker volumes of the `freelyslah-local` project, separate from any other FreelySlah stack on the computer | Volumes on the server |

## If something goes wrong

- **Is it healthy?** `http://localhost:8080/api/health/ready` answers `"status":"ready"` when the
  database is writable and the background jobs run.

The script checks the usual problems before changing anything and says what to do:

- **"Docker is not running"**: start Docker Desktop and wait until it says it is running.
- **"Port 8080 is already used"**: another program uses the port. Change `WEB_PORT` in
  `.env.local` (for example `8081`), then run the script again.
- **"docker compose could not start the site"** with `429` or a timeout: Docker Hub limits
  downloads. Wait a few minutes and run the script again.
- **"Adding the demo data failed"**: the site runs but the demo accounts may be missing. Run the
  script again; if it still fails, `reset` starts from fresh demo data (it erases local data).
- **The API doesn't start**: show its logs:

  ```powershell
  docker compose --env-file .env.local -p freelyslah-local -f docker-compose.yml -f deploy/local/docker-compose.local.yml logs api
  ```
