# Development and reproducible checks

Use Python 3.13+, uv and Node 22.12+. Docker with Linux containers is needed for
the PostgreSQL gate. Dependencies are locked in uv.lock and frontend/package-lock.json;
do not upgrade them as a side effect of running checks. No private artifacts or
working credentials are required for the commands below.

## Install and verify

From the repository root, install Python dependencies:

```sh
uv sync --frozen
```

Frontend dependencies, tests and production assets:

```sh
cd frontend
npm ci
npm test -- --maxWorkers=2
npm run build
npm run format:check
cd ..
```

On PowerShell, use npm.cmd if npm.ps1 is blocked by execution policy.

Run the full backend gate against disposable PostgreSQL:

```sh
uv run --frozen python scripts/test_postgresql.py
uv run --frozen python manage.py check --settings=config.test_settings
uv run --frozen python manage.py makemigrations --check --dry-run --settings=config.test_settings
uv run --frozen python manage.py spectacular --validate --fail-on-warn --settings=config.test_settings
node tests/frontend_regressions.cjs
node tests/graph_interactions.cjs
uv run --frozen python scripts/check_compose.py
uv run --frozen python scripts/check_docs.py
```

The PostgreSQL runner uses an owned PostgreSQL 17 container with tmpfs, a random
loopback port/password, no persistent volumes and offline settings. It always uses
the explicit labels **apps tests**, removes only its ownership-verified container
and propagates test failure. Docker may download the PostgreSQL image on first use.
It does not load .env, connect to the native database, use Redis or call sources/models.

For a faster check without Docker:

```sh
uv run --frozen python manage.py test apps tests --settings=config.test_settings
```

This uses isolated SQLite and skips PostgreSQL-specific cases; it is not a
replacement for the database gate. Root test.py is a personal learning file and
must not be discovered as an application test. Compose checks use synthetic
configuration and do not start application services. The docs checker verifies
local Markdown/HTML links, images and heading anchors, not remote website availability.

A GitHub Actions workflow (.github/workflows/ci.yml) runs these gates; remote branch protection is not configured.
These commands are reproducible locally; automating them remains a release task.
Controlled diagnostic scripts and old reports under artifacts/ are not required
to execute the standard gates. Live collection, real inference and target-host
testing are separate, explicitly authorised activities.

## Native development

Use a separate development PostgreSQL database and prepare a private .env from
[.env.example](../.env.example). Configure only the sources you are authorised
to access; running the web server does not start collection. Verify a current
backup before migrating an existing database.

After installing Python/frontend dependencies:

```sh
uv run --frozen python manage.py migrate
uv run --frozen python manage.py collectstatic --noinput
uv run --frozen python manage.py runserver
```

On Windows, `scripts/iz2.ps1` (or double-click `scripts/iz2.cmd`) starts the
local workspace in one step: Docker Desktop and the `redis` container, a check
of the PostgreSQL service, and `runserver --noreload` on 127.0.0.1:8000 in the
background. It passes `SITE_URL` (the start of email links) as the address it
prints, so links follow a new Wi-Fi address at the next start. `-Lan` binds
0.0.0.0:8000 instead, updates the LAN address in .env
when the private `artifacts/local/update-lan-host.ps1` exists, and prints a
phone link as well, but only when the default gateway's address and MAC match
`artifacts/local/home-network.json` (written by `-TrustHomeNetwork` on the home
network); on any other network `-Lan` is refused and the server stays on
127.0.0.1. The admin answers only `ADMIN_ALLOWED_CIDRS` (loopback by default),
whatever the bind address. It never migrates or changes saved data. When a file
the frontend build reads has changed since the last build, it builds the frontend
first, so the phone never gets an old interface; `-NoBuild` skips this.

```powershell
.\scripts\iz2.ps1                 # site only
.\scripts\iz2.ps1 -Collect        # site and opt-in background collection
.\scripts\iz2.ps1 -Build          # rebuild the frontend even if nothing changed
.\scripts\iz2.ps1 -Action Status
.\scripts\iz2.ps1 -Action Stop    # site and background collection
.\scripts\iz2.ps1 -Lan           # listen on the Wi-Fi network too
```

To watch a branch while it is being changed, double-click `scripts/preview.cmd`
and leave its window open. It starts the site as above plus Vite, opens
`http://127.0.0.1:5173/`, and takes new commits every 20 seconds (fast-forward
only, so local changes are never overwritten). Django restarts when Python code,
templates or files in `static/` changed. When a lock file changed, start it again: it
installs exactly the locked packages first. Migrations are reported, not applied.
`scripts\preview.cmd -Stop` stops Vite, the site and background collection.

Locally, account emails (confirmation and password-reset links) are written as
files to `artifacts/local/mail/` until `EMAIL_HOST`, `EMAIL_HOST_USER` and
`EMAIL_HOST_PASSWORD` are set in `.env` (see DEPLOY.md for Gmail). Tests use the
locmem backend. The admin exists only when `DJANGO_ADMIN_PATH` is set (12–64
characters, not `admin`) and answers only `ADMIN_ALLOWED_CIDRS`.

`scripts/lab.ps1` (or `scripts/lab.cmd`) runs a separate Compose project,
`iz2-lab`, for security testing from another computer: its own database and
volumes, the image rebuilt from the working tree on every start, fictional data
from `scripts/lab_seed.py`, and the site on port 8800: every interface only on the recorded home network
(see `-TrustHomeNetwork` in `scripts/iz2.ps1`), otherwise 127.0.0.1 only. Its
generated settings are in the ignored `artifacts/local/lab.env`. Actions:
`Start` (default), `Stop`, `Status`, `Logs`, `Reset` (also removes its volumes).

Open http://127.0.0.1:8000/app/. For frontend hot reload, keep Django on port 8000
and run npm run dev in frontend/; open http://127.0.0.1:5173/. The Vite proxy
forwards /api, /static and /legacy to Django and turns /app/ addresses into its own. Rebuild, collect static and restart Django when checking
the production asset path; strict manifest storage stays enabled.

Redis is required for queued workers and shared account quotas. Native local
fallback quotas are process-local, unlike the supported Docker deployment.
Native background collection is an explicit opt-in; startup/stop commands and
model coupling are documented in [DEPLOY.md](../DEPLOY.md#native-windows-collector).

## Change boundaries

Prefer synthetic fixtures and narrow behavioural assertions. Imports, identity,
date rules, graph histories and AI publication need meaningful regressions. Check
both saved views and domain histories when changing graph interaction. Preserve
CSS ordering and dependency notices. Passing tests alone is not a public
release decision.
