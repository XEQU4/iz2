# VPS deployment checklist (Kazakhstan, Ubuntu, Docker Compose, Caddy)

A step-by-step list for the first public server. [DEPLOY.md](../DEPLOY.md)
remains the authoritative reference; this page orders its steps for one host
and lists what the operator must supply. Nothing here has been run on a real
server yet. Pre-launch findings are in [SECURITY_REVIEW.md](SECURITY_REVIEW.md).

## 1. What the operator provides

| Item | Notes |
| --- | --- |
| VPS in Kazakhstan | Ubuntu 24.04 LTS, public IPv4, 2 vCPU, 4 GB RAM, 40 GB SSD. The server runs without a model (template mode); model explanations are generated at home and moved with the database (step 12). Root SSH access with a key. |
| Domain | `iz2.kz` from a .kz registrar. .kz names must point to servers located in Kazakhstan, which this VPS satisfies. Temporary option: `<ip-with-dashes>.sslip.io`, which works with Let's Encrypt without buying a name. |
| DNS | An `A` record for the domain pointing to the VPS IPv4. Add `AAAA` only if the VPS has working IPv6. Wait until `dig +short <domain>` returns the IP. |
| Certificate contact | One email address for Let's Encrypt notices (`ACME_EMAIL`). |
| SMTP | Host, port, user and password, for example a Gmail app password. Required before opening registration (see SECURITY_REVIEW §3). |
| Admin access | Nothing beyond the SSH key: the admin opens only through an SSH tunnel (step 8). |
| Database to move | A fresh native backup from the Windows machine (step 5), if the server should start with today's data. |
| Off-server backup target | Any storage outside this VPS for encrypted copies of dumps. |

Values generated on the server (never typed into chat or committed):
`SECRET_KEY`, `DB_PASSWORD` and `DJANGO_ADMIN_PATH`, by `prepare_deploy.py`,
plus the superuser password.

## 2. Prepare the server (as root, once)

```sh
apt update && apt -y upgrade
apt -y install ca-certificates curl git ufw unattended-upgrades
adduser --disabled-password --gecos "" deploy
mkdir -p /home/deploy/.ssh && cp ~/.ssh/authorized_keys /home/deploy/.ssh/
chown -R deploy:deploy /home/deploy/.ssh && chmod 700 /home/deploy/.ssh
# SSH: keys only, no root login
sed -i 's/^#\?PasswordAuthentication .*/PasswordAuthentication no/; s/^#\?PermitRootLogin .*/PermitRootLogin no/' /etc/ssh/sshd_config
systemctl reload ssh
# Firewall: SSH, HTTP (certificate issuance and redirect), HTTPS, HTTP/3
ufw allow OpenSSH && ufw allow 80/tcp && ufw allow 443/tcp && ufw allow 443/udp && ufw --force enable
timedatectl set-timezone Asia/Qyzylorda
```

Docker publishes ports through its own iptables rules. Only Caddy publishes
public ports; the web port is bound to `127.0.0.1`.

Install Docker Engine and Compose from Docker's apt repository
(https://docs.docker.com/engine/install/ubuntu/), then run:

```sh
usermod -aG docker deploy
systemctl enable --now docker
```

## 3. Get the code and a Python for the helpers (as deploy)

```sh
sudo mkdir -p /opt/iz2 && sudo chown deploy:deploy /opt/iz2
git clone https://github.com/XEQU4/iz2.git /opt/iz2 && cd /opt/iz2
curl -LsSf https://astral.sh/uv/install.sh | sh && . ~/.local/bin/env
uv python install 3.13
export PYTHON="$(uv python find 3.13)"
"$PYTHON" --version
```

The host helpers were verified with Python 3.13. Ubuntu 24.04 ships 3.12.

## 4. Environment file

```sh
cd /opt/iz2
"$PYTHON" scripts/prepare_deploy.py --project iz2 --output .env.docker --ai template --domain iz2.kz --acme-email <you@example.org>
chmod 600 .env.docker
nano .env.docker
```

In `.env.docker` set:

- `EMAIL_BACKEND=django.core.mail.backends.smtp.EmailBackend`
- `EMAIL_HOST`, `EMAIL_PORT=587`, `EMAIL_HOST_USER`, `EMAIL_HOST_PASSWORD`,
  `EMAIL_USE_TLS=true`, optionally `DEFAULT_FROM_EMAIL`
- Leave the generated secrets, `COMPOSE_PROJECT_NAME`, the HTTPS flags,
  `AUTH_TRUSTED_PROXY_CIDRS`, `ADMIN_TUNNEL_ONLY=true` and
  `ADMIN_ALLOWED_CIDRS=172.30.254.1/32` as generated (step 8 explains the last
  two).
- Leave `AI_PROVIDER=template` and `COMPOSE_PROFILES=https`: no Ollama
  container is started.
- Leave `ENABLE_SCHEDULED_IMPORT` and `ENABLE_SCHEDULED_KGD` false until
  collection on the server is decided separately. Live collection keeps its
  existing pauses and limits.

Check the configuration without printing secrets:

```sh
docker compose --env-file .env.docker config --quiet
```

## 5. Move today's data (optional; before the first full start)

On Windows, from the repository root. This stops collection for a consistent
copy:

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File scripts/background.ps1 -Action Stop
.\.venv\Scripts\python.exe scripts/backup_database.py --verify-restore --deployment-manifest
scp artifacts\phase0\<DATABASE>.dump artifacts\phase0\<DATABASE>.deployment.json deploy@<server>:/opt/iz2/artifacts/transfer/
```

The backup command prints the dump name. Before `scp`, run
`mkdir -p /opt/iz2/artifacts/transfer` on the server. Then, on the server:

```sh
cd /opt/iz2
docker compose --env-file .env.docker build migrate
docker compose --env-file .env.docker up -d --wait db redis
"$PYTHON" scripts/deploy_database.py --env-file .env.docker --project iz2 restore --dump artifacts/transfer/<DATABASE>.dump --manifest artifacts/transfer/<DATABASE>.deployment.json --output-dir artifacts/recovery
```

The restore refuses a populated target and compares rows, sequences, indexes
and constraints. Skip this step for an empty installation.

## 6. Start and verify

```sh
docker compose --env-file .env.docker up --build -d --wait
docker compose --env-file .env.docker ps -a
docker compose --env-file .env.docker exec web python manage.py check --deploy
curl -fsS https://iz2.kz/health/live/
curl -sI https://iz2.kz/app/ | grep -iE "strict-transport|content-security|permissions-policy|x-frame"
curl -sI http://iz2.kz/ | head -1
```

Expected results:

- `check --deploy` shows only `security.W004` (HSTS, until step 9). If it
  shows `iz2.W005`, SMTP is not set.
- `/health/live/` answers.
- `http://` redirects to `https://`.

## 7. Accounts

```sh
docker compose --env-file .env.docker exec web python manage.py createsuperuser
```

- Use a name other than `admin` and a long random password.
- Register one ordinary account through the site and confirm that the
  confirmation email arrives.

## 8. Admin access (SSH tunnel only)

The admin never answers through Caddy: with `ADMIN_TUNNEL_ONLY=true` every
relayed request gets 404, whatever address it names. It answers only a direct
connection from `ADMIN_ALLOWED_CIDRS=172.30.254.1/32`. That is the gateway of
the fixed `edge` network (`PROXY_SUBNET=172.30.254.0/28`), which is where an
SSH tunnel to the web container (`172.30.254.3:8000`) arrives from. The
tunnel does not use the published `127.0.0.1:8000` port, because Docker may
relay that port from the gateway of the other network.

That published port can still reach the admin. In the template-mode rehearsal
on 10 December 2026 (Docker Desktop), the admin answered 200 on
`127.0.0.1:WEB_PORT`. The port listens only on the server's loopback, so only
processes on the server itself and SSH users can use it. Keep the binding on
`127.0.0.1`, and never publish `WEB_PORT` on a public address or open it in the
firewall.

On the server, once, check the gateway and that the admin answers locally:

```sh
cd /opt/iz2
ip -4 -o addr show | grep -F 172.30.254.1/
ADMIN_PATH="$(grep '^DJANGO_ADMIN_PATH=' .env.docker | cut -d= -f2)"
curl -s -o /dev/null -w '%{http_code}\n' -H 'Host: localhost' "http://172.30.254.3:8000/$ADMIN_PATH/login/"
```

Expected results: the first command prints one line, and `curl` prints `200`.

On Windows, in PowerShell (OpenSSH is built in):

```powershell
ssh -N -L 18000:172.30.254.3:8000 deploy@<server>
```

- Leave that window open and open `http://localhost:18000/<DJANGO_ADMIN_PATH>/`.
- Use `localhost`, not `127.0.0.1`: browsers accept the secure session cookie
  over plain HTTP only on `localhost`.
- Local port 18000 avoids the home site on 8000.
- Stop the tunnel with `Ctrl+C`.

Check from Windows that the outside gets 404, including with forged headers
(`curl.exe`, not the PowerShell alias):

```powershell
curl.exe -s -o NUL -w "%{http_code}`n" https://iz2.kz/<DJANGO_ADMIN_PATH>/login/
curl.exe -s -o NUL -w "%{http_code}`n" -H "X-IZ2-Client-IP: 172.30.254.1" -H "X-Forwarded-For: 172.30.254.1" https://iz2.kz/<DJANGO_ADMIN_PATH>/login/
curl.exe -s -o NUL -w "%{http_code}`n" --connect-timeout 5 http://<server-ip>:8000/
```

Expected results:

- the first two print `404`;
- the third prints `000`, because the web port is not public.

## 9. HSTS after HTTPS works

After the site has answered over HTTPS for a day without certificate errors,
set `SECURE_HSTS_SECONDS=3600` in `.env.docker` and run
`docker compose --env-file .env.docker up -d --wait`. After a week, raise it to
`31536000`. Keep `SECURE_HSTS_INCLUDE_SUBDOMAINS` and `SECURE_HSTS_PRELOAD`
false unless every subdomain is HTTPS.

## 10. Backups

```sh
cd /opt/iz2 && mkdir -p artifacts/backups
PYTHON="$PYTHON" sh deploy/backup.sh
ls -l artifacts/backups
crontab -e
```

In the crontab, add this one line (replace the Python path with the output of
`uv python find 3.13`):

```
30 3 * * * cd /opt/iz2 && PYTHON=/home/deploy/.local/share/uv/python/<cpython-3.13...>/bin/python3.13 sh deploy/backup.sh >> artifacts/backups/cron.log 2>&1
```

Each run stops the site for the length of the dump. Old dumps go after 14 days
(`KEEP_DAYS`). Also:

- Copy dumps off the server, encrypted, at least weekly.
- After the first week, rehearse a restore into an empty separate project, as
  described in [RECOVERY.md](RECOVERY.md).

## 11. Updates later

```sh
cd /opt/iz2
PYTHON="$PYTHON" sh deploy/backup.sh
git pull
docker compose --env-file .env.docker up --build -d --wait
docker compose --env-file .env.docker exec web python manage.py check --deploy
```

Start with a fresh backup, then open a few saved group pages to check them.
Never use `down --volumes`.

## 12. Explanations without a model on the server

The server runs `AI_PROVIDER=template`:

- Saved explanations, including model explanations made at home, are read
  from the database and shown as saved. Reading never calls a model.
- `ai-worker` still starts. With the template provider it skips the model
  check and only serves explicit staff jobs, which save labelled template
  texts. Background generation stays off (`local_provider_required`).
- Do not start model jobs on the server; generate them at home with Qwen.

New model explanations reach the server with the whole database. A selective
explanation import does not exist yet, because explanations are bound to the
exact snapshots and evidence they were made from.

The refresh **replaces the server database** with the home copy. Accounts,
saved views and jobs created on the server since the last refresh are lost,
although the server backup in the procedure keeps them. Refresh rarely (for
example before a demo), and ask testers to register after the last refresh.

1. On Windows, from the repository root, after the explanations are
   generated. This stops collection for a consistent copy:

   ```powershell
   powershell -NoProfile -ExecutionPolicy Bypass -File scripts/background.ps1 -Action Stop
   .\.venv\Scripts\python.exe scripts/backup_database.py --verify-restore --deployment-manifest
   scp artifacts\phase0\<DATABASE>.dump artifacts\phase0\<DATABASE>.deployment.json deploy@<server>:/opt/iz2/artifacts/transfer/
   scripts\iz2.cmd -Collect
   ```

   The last line restarts collection at home.

2. On the server:

   ```sh
   cd /opt/iz2
   PYTHON="$PYTHON" sh deploy/backup.sh
   docker compose --env-file .env.docker down
   docker volume rm iz2_postgres17_data
   docker compose --env-file .env.docker up -d --wait db redis
   "$PYTHON" scripts/deploy_database.py --env-file .env.docker --project iz2 restore --dump artifacts/transfer/<DATABASE>.dump --manifest artifacts/transfer/<DATABASE>.deployment.json --output-dir artifacts/recovery
   docker compose --env-file .env.docker up -d --wait
   ```

   - `down` without `--volumes` keeps the certificates and Redis.
   - Only the database volume is removed, after the backup succeeds.
   - Restore refuses a populated database and checks rows, sequences, indexes
     and constraints.

3. Open a group page whose explanation was generated at home and check the
   saved text and model label.

## Not covered here

- Collection on the server, paid AI and a CDN; each needs its own decision.
- Monitoring and alerting beyond Docker health states; at minimum, check
  `docker compose ps` and `artifacts/backups/cron.log` regularly.
