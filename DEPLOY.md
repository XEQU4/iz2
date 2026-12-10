# IZ2 on a Linux server

The image includes Django/Gunicorn and the compiled React workspace. Compose
runs PostgreSQL 17, Redis, migrations, web, ingestion worker, AI worker and one
beat scheduler. One Compose file has optional profiles for Ollama/Qwen, NVIDIA
access and Caddy HTTPS. Dockerfile builds the shared application image.
No Node installation is needed on the server.

This is deployment preparation, not public-release approval. Remaining gates
are in docs/FINAL_AUDIT.md. New AI jobs use the constrained prepared-statement
policy in docs/AI_GROUNDING.md; old saved prose is not retroactively certified.
EN/RU changes the workspace; source records, saved explanations and the
standalone English API reference keep their language.

## New installation

Requirements: Linux Docker Engine, Compose 2.24.4+ and Python 3.13+ for host helpers
(Python 3.13 was used in the verified startup and transfer rehearsals).
Run commands from the repository root. Windows can use Docker Desktop in Linux
mode and .venv\Scripts\python.exe instead of python3.

For an empty installation, use the complete block below. To transfer existing
native data, run only environment preparation and configuration validation,
then continue with the transfer section before the first `up`.

```sh
python3 scripts/prepare_deploy.py --project iz2 --output .env.docker --ai template
docker compose --env-file .env.docker config --quiet
docker compose --env-file .env.docker up --build -d --wait
docker compose --env-file .env.docker ps -a
```

The helper generates secrets locally, uses mode 0600 on Linux, refuses overwrites
and preserves native .env. Template mode omits the model and needs no weights.
Use --ai cpu to enable local Ollama/Qwen (COMPOSE_PROFILES=local-ai), or --ai gpu
for an NVIDIA host with the NVIDIA Container Toolkit. Select one AI mode only.
Collection, automatic model jobs and paid generation remain off.
Generated Docker environments use a 180-second AI timeout and 2048 output tokens
for local CPU inference; native defaults remain 90 seconds and 1024 tokens.
Do not print expanded Compose configuration with working secrets; use --quiet.

Keep COMPOSE_PROJECT_NAME unchanged for an existing installation. The default
namespace remains governmentprocurementgraph; iz2 is for a new installation.
Preserve postgres17_data, redis_data, ollama_models and database identifiers.
Old PostgreSQL 16 data needs dump/restore, never a direct volume attachment to 17.
Compose always uses db:5432 regardless of the native database host.

Local HTTP binds only 127.0.0.1:8000. PostgreSQL, Redis and Ollama have no public
ports. An empty database is not populated automatically. Create an administrator:

```sh
docker compose --env-file .env.docker exec web python manage.py createsuperuser
```

## Transfer the native database before starting the application

Stop collection and other application writers for a consistent transfer. Native
Windows commands (also stop a running Django development server with Ctrl+C):

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File scripts/background.ps1 -Action Stop
.\.venv\Scripts\python.exe scripts/backup_database.py --verify-restore --deployment-manifest
```

The output identifies the dump and companion .deployment.json without printing
secrets or rows. Transfer both securely into the target artifacts/transfer/.
Keep another encrypted backup off the server; never commit backups or tokens.

Build the image and start only the target database/Redis. Do not migrate before
restoring into the empty target:

```sh
docker compose --env-file .env.docker build migrate
docker compose --env-file .env.docker up -d --wait db redis
python3 scripts/deploy_database.py --env-file .env.docker --project iz2 restore --dump artifacts/transfer/DATABASE.dump --manifest artifacts/transfer/DATABASE.deployment.json --output-dir artifacts/recovery
docker compose --env-file .env.docker up -d --wait
```

Replace DATABASE with the generated basename and iz2 with the target namespace.
Restore refuses a populated target or active application containers. It validates
the checksum, restores transactionally, then compares rows, sequences, indexes
and constraints. It never drops a database or cleans an existing schema.
Ownership/ACLs map to the target user; external media/custom PostgreSQL roles need
separate handling. A changed SECRET_KEY invalidates old sessions, requiring login.
The verified transfer requires the same PostgreSQL major version. Cross-major
upgrades need a separate rehearsal. If comparison fails after restoration, the
helper preserves the target for inspection; it never erases it for another try.

For later Docker backups:

```sh
docker compose --env-file .env.docker stop beat worker ai-worker web
python3 scripts/deploy_database.py --env-file .env.docker --project iz2 backup --output-dir artifacts/backups
docker compose --env-file .env.docker up -d --wait
```

Use an independent empty project for restore rehearsals. A checksum alone is not
restore proof. Docker backups output a `.dump` and companion `.json`; use that
JSON path for `restore --manifest`. Native `--deployment-manifest` instead outputs
the `.deployment.json` shown above. Never use down --volumes on data you need.

The same .env.docker selects optional services for startup and recovery. No extra
Compose files or profile flags are needed. Use the stop → backup → start sequence
above for each backup; the helper refuses active writers.
Its metadata container uses `--no-deps`; inspection does not start migrations,
application processes, collection or model jobs.

## Collection and Qwen

The generated CPU/GPU environment configures Ollama and worker queues. To collect on
this host, set these private environment values:

```dotenv
ENABLE_SCHEDULED_IMPORT=true
ENABLE_SCHEDULED_KGD=true
ENABLE_KGD_CHECKS=true
ENABLE_BACKGROUND_AI=false
```

Copy authorised credentials privately. KGD registration and company-scoped debt
tokens have different roles; missing entitlement never means zero debt. The
portal token also enables the KGD unreliable-taxpayer list stage; without it that
stage stays disabled and the lists are unknown, not clean. Native
and Docker database copies do not synchronise automatically.

```sh
docker compose --env-file .env.docker up --build -d --wait --wait-timeout 600
docker compose --env-file .env.docker exec web python manage.py ingestion_status
```

First model setup downloads weights into ollama_models and may exceed this wait
on slow networks. Inspect ollama-init logs and repeat startup once it finishes.
Ingestion does not depend on model readiness; the AI worker waits for it.

Collection uses independent bounded contract/profile/KGD stages, due times,
retries, host cooldowns and database leases. Meaningful evidence changes update
saved graph/analysis/template versions. GET never collects or regenerates.
Automatic model jobs additionally require ENABLE_BACKGROUND_AI=true; leave it
false until the operator has reviewed current source coverage and the
prepared-statement publication policy. Explicit staff model jobs remain
available. Generated environments disable paid providers.

On an NVIDIA host, generate with --ai gpu instead of --ai cpu. The helper selects
local-ai-gpu and its matching internal model address. Do not enable both AI
profiles together. To change an existing deployment, preserve secrets and project
name; set COMPOSE_PROFILES, AI_PROVIDER, AI_MODEL and DOCKER_OLLAMA_BASE_URL
consistently, then stop the previous model service before starting its replacement.
CPU uses local-ai/http://ollama:11434; GPU uses
local-ai-gpu/http://ollama-gpu:11434; both use AI_PROVIDER=ollama,
AI_MODEL=qwen3:4b. Preserve any https profile in the comma-separated list.
Measure actual memory and latency:
a six-GiB model cap is a limit, not a hardware recommendation. Keep model revision
metadata aligned with deployed weights.

## Native Windows collector

Native development setup is in [DEVELOPMENT.md](docs/DEVELOPMENT.md#native-development).
The helper controls its own worker, AI worker and beat using ignored PID/log
markers. PostgreSQL and Redis must already be running. Sources and credentials
must be configured privately and authorised before collection.

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File scripts/background.ps1 -Action Status
powershell -NoProfile -ExecutionPolicy Bypass -File scripts/background.ps1 -Action Start
powershell -NoProfile -ExecutionPolicy Bypass -File scripts/background.ps1 -Action Status
```

Start explicitly opts into collection and local model jobs. Unlike Compose's
independent ingestion service, this native helper first starts the owned local
model server and fails if model startup fails. Making that optional is an open
operational task. Do not run both native and Docker collectors against a shared
database without a deliberate queue/ownership plan.

Stop the owned collectors when needed:

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File scripts/background.ps1 -Action Stop
```

To also stop the helper-owned model server:

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File scripts/local_ai.ps1 -Stop
```

To check the local model's evidence selection before enabling model jobs, probe
saved analyses. The probe uses a read-only transaction, only the local Ollama
provider, and saves no explanation; the report holds counts, validation codes,
timing and tokens, not evidence values:

```powershell
uv run --frozen python manage.py probe_model --limit 20 --output artifacts/model-probe/report.json
```

Add `--current-rules` to apply the current rules in memory to each saved graph
before a working refresh. A valid selection is not a wording review; read a few
rendered explanations too.

The processes survive closing the terminal, but cannot collect while the laptop
sleeps or is off. No Windows startup task is installed. Native stdout/stderr logs
still need rollover/retention; inspect disk usage. Status reports process/source
state, not proof of complete coverage. Current stage counters have a known
under-counting issue; compare attempts, last success and backlog as described in
[the audit](docs/FINAL_AUDIT.md).

## Accounts, email and the admin

Every saved record needs a signed-in account; only the session, sign-in,
registration, confirmation and password reset are public. The API schema and
Swagger page need an account; a guest's browser is sent to sign in first.
Registration signs in at once; email confirmation and password reset arrive by
mail, so production needs working SMTP. Set in the environment:

- `EMAIL_HOST`, `EMAIL_PORT` (587), `EMAIL_HOST_USER`, `EMAIL_HOST_PASSWORD`,
  `EMAIL_USE_TLS=true` and optionally `DEFAULT_FROM_EMAIL` (default
  `IZ2 <EMAIL_HOST_USER>`). With all three of host, user and password set, the
  SMTP backend is used. For Gmail use `smtp.gmail.com` and an app password (a
  16-letter password from the Google account's 2-Step Verification page); the
  ordinary account password is refused. Without them `manage.py check` reports
  `iz2.W003` and mail is written to files. The Compose default
  `EMAIL_BACKEND` is the console backend (links appear in `docker compose logs
  web`); set `EMAIL_BACKEND=django.core.mail.backends.smtp.EmailBackend` there.
- `SITE_URL`: where links in account emails start, `https://<domain>` on a
  server (`prepare_deploy.py --domain` sets it). Without it `check` reports
  `iz2.W004` and links use the host of each request. On Windows the launcher
  sets it per run to the address it prints.
- `DJANGO_ADMIN_PATH`: the private admin path (12–64 letters, digits, `-` or
  `_`, never `admin`). `prepare_deploy.py` generates one; unset means no admin.
- `ADMIN_ALLOWED_CIDRS`: client networks the admin answers (others get 404).
  The default is loopback only.
- `ADMIN_TUNNEL_ONLY`: `true` on servers (`prepare_deploy.py --domain` sets it
  with `ADMIN_ALLOWED_CIDRS=172.30.254.1/32`). Nothing relayed by Caddy
  reaches the admin; open it through an SSH tunnel to the web container, as
  shown in the [VPS checklist](docs/VPS_CHECKLIST.md#8-admin-access-ssh-tunnel-only).

Emails go out in the interface language the visitor picked with the EN/RU
switch; without a pick, one message carries English and then Russian.

Use a superuser name other than `admin` and a long random password. Two-factor
sign-in for the admin (django-otp with TOTP) is proposed, not installed: it
needs a new dependency and a migration.

## Domain and HTTPS

For a new deployment with a chosen domain, generate its environment with HTTPS
settings from the outset (replace example.org/contact with your real values):

```sh
python3 scripts/prepare_deploy.py --project iz2 --output .env.docker --ai template --domain example.org --acme-email admin@example.org
docker compose --env-file .env.docker up --build -d --wait
docker compose --env-file .env.docker exec web python manage.py check --deploy
```

Run environment preparation only once; it refuses to overwrite an existing file.
For an existing .env.docker preserve all secrets and its namespace. Add https to
COMPOSE_PROFILES; set SITE_DOMAIN, ACME_EMAIL, ALLOWED_HOSTS and
CSRF_TRUSTED_ORIGINS=https://your-domain. Set TRUST_PROXY_SSL_HEADER,
SECURE_SSL_REDIRECT, SESSION_COOKIE_SECURE and CSRF_COOKIE_SECURE to true, and
AUTH_TRUSTED_PROXY_CIDRS=172.30.254.2/32 for the default proxy address. The proxy
refuses incomplete/insecure matching settings. Configure DNS and open TCP 80/443;
UDP 443 is optional HTTP/3.

Caddy persists certificates. The direct web diagnostic port stays bound to
127.0.0.1; only Caddy publishes public ports. Secure cookies and HTTPS redirects
are enabled. Only its fixed peer address may supply overwritten
client-IP/scheme headers. Default dedicated subnet is 172.30.254.0/28, proxy
172.30.254.2 with web peer 172.30.254.3; change PROXY_SUBNET, PROXY_ADDRESS and
WEB_PROXY_ADDRESS together if they conflict, also updating AUTH_TRUSTED_PROXY_CIDRS.
This single-host configuration has one
web container with multiple Gunicorn processes; replica scaling needs a new
address plan.
This assumes one public edge; adding a CDN needs a new trust-policy review.
Behind Caddy each client keeps its own sign-in and registration quota: Caddy
sees the real peer on a Linux host (published ports use DNAT). Docker Desktop
(Windows/macOS) shows every outside client to containers as its gateway
address, so there all clients share one quota; this includes the lab, which
publishes the web container directly.
Enable HSTS only after verifying real HTTPS; preload/subdomains need separate
readiness. Domain issuance/firewalls still require checks on the chosen server.

API/admin account quotas are atomic across processes in private Redis DB 1.
Redis outages return 503 for protected account operations instead of resetting
limits. Keep Redis noeviction. Native local quotas produce a deployment warning.
Framing is denied. Redis Cluster is not supported by this multi-key limiter.

## Operations and upgrades

Use the same private environment file for later starts/stops/upgrades.

```sh
docker compose --env-file .env.docker ps -a
docker compose --env-file .env.docker logs --tail=100 web worker ai-worker beat
curl -f http://127.0.0.1:8000/health/live/
docker compose --env-file .env.docker exec web python -c "import urllib.request; print(urllib.request.urlopen('http://127.0.0.1:8000/health/ready/').read().decode())"
docker compose --env-file .env.docker stats --no-stream
docker compose --env-file .env.docker stop
docker compose --env-file .env.docker up -d --wait
```

Use the HTTPS domain for liveness requests with the https profile. Readiness
answers only loopback peers (404 otherwise), so ask it from inside the web
container as above; a request from the host arrives through Docker's gateway.
It checks PostgreSQL/Redis; worker probes use targeted ping; beat probes a heartbeat
written after scheduler progress. Health does not prove complete source coverage.
Docker marks unhealthy services but does not restart them solely because a probe
fails. Monitor that state. unless-stopped restarts crashed services and starts
them after Docker/host restart, unless explicitly stopped. Enable Docker Engine
startup on the host.

Logs rotate at 10 MiB x 3 per service. Memory/CPU/PID limits are configurable.
Redis has a 192-MiB data budget inside a 512-MiB cap; monitor queue/memory growth.
Workers have warm-shutdown windows; do not force short timeouts during collection.
Backends are non-root, read-only, without capabilities and have a writable /tmp.
Gunicorn recycles workers and omits query strings/headers from access logs.
Backup disk retention is an operator decision; `deploy/backup.sh` runs the
stop → backup → start sequence from cron and keeps 14 days by default
(see the [VPS checklist](docs/VPS_CHECKLIST.md#10-backups)).

Before upgrading, verify a backup, stop writers, build, run startup/migrations,
then inspect health and representative saved pages. Do not use live parsing or
paid generation as a test. Migrations do not regenerate immutable explanations.

References: [Compose services](https://docs.docker.com/reference/compose-file/services/),
[Caddy proxy](https://caddyserver.com/docs/caddyfile/directives/reverse_proxy),
[Django checklist](https://docs.djangoproject.com/en/6.0/howto/deployment/checklist/).

