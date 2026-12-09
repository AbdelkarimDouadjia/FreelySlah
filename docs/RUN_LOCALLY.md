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
git pull
```

```powershell
powershell -ExecutionPolicy Bypass -File deploy\local\start.ps1
```

Running the script again rebuilds with the new code and keeps your data.

## Things to try

- **AI project brief and team**: log in as the client, *Post a project*, describe it in French,
  Arabic or Darija, click *Analyse my project*, answer the questions, then *Build this team*.
- **Team builder**: on your project, the *Team builder* tab compares complete teams within the
  budget, and explains what is missing when none fits.
- **Workspace**: after hiring (choose *Test payment*), open the project's workspace: tasks with
  dependencies, documents, reports, and the lifecycle panel that says what still blocks acceptance.
- **Near me**: *Find a product* → *Near me* lists products near the client's wilaya first.
- **Arabic**: switch the language at the top; the layout turns right-to-left.
- **Admin**: log in as the admin for moderation, withdrawals and the reconciliation page.

## Stop, restart, reset

Stop (data is kept):

```powershell
docker compose --env-file .env.local -p freelyslah-local -f docker-compose.yml -f deploy/local/docker-compose.local.yml down
```

Start again: run the start script.

Erase everything and start from fresh demo data (deletes the database and uploaded files):

```powershell
docker compose --env-file .env.local -p freelyslah-local -f docker-compose.yml -f deploy/local/docker-compose.local.yml down -v
```

## How this differs from a real deployment

| Setting | Local demo | Real deployment |
|---|---|---|
| Payments | Test payments only (`DEMO_MODE=true`) | Chargily/Stripe, after approval |
| Address | `http://localhost:8080`, this computer only | HTTPS on your domain |
| Email | No mail server: verification and admin 2FA are off | SMTP; verification and admin 2FA on |
| AI analysis | Built-in rules (`AI_PROVIDER=rules`) | Optionally a provider with an API key |

## If something goes wrong

- **"docker compose failed"**: Docker Desktop isn't running, or is still starting.
- **Port 8080 is busy**: change `WEB_PORT` in `.env.local`, then run the script again.
- **The API doesn't start**: show its logs:

  ```powershell
  docker compose --env-file .env.local -p freelyslah-local -f docker-compose.yml -f deploy/local/docker-compose.local.yml logs api
  ```
