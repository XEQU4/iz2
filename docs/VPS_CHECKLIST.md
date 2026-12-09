# VPS deployment checklist (Kazakhstan, Ubuntu, Docker Compose, Caddy)

A step-by-step list for the first public server. [DEPLOY.md](../DEPLOY.md)
remains the authoritative reference; this page orders its steps for one host
and lists what the operator must supply. Nothing here has been run on a real
server yet. Pre-launch findings are in [SECURITY_REVIEW.md](SECURITY_REVIEW.md).

## 1. What the operator provides

| Item | Notes |
| --- | --- |
| VPS in Kazakhstan | Ubuntu 24.04 LTS, public IPv4. Size depends on the AI mode: **template mode** needs at least 2 vCPU, 4 GB RAM and a 40 GB SSD; **local CPU Qwen** (`--ai cpu`) needs 4+ vCPU, 8–16 GB RAM and 60+ GB. Root SSH access with a key. |
| Domain | `iz2.kz` from a .kz registrar. .kz names must point to servers located in Kazakhstan, which this VPS satisfies. Temporary option: `<ip-with-dashes>.sslip.io`, which works with Let's Encrypt without buying a name. |
| DNS | An `A` record for the domain pointing to the VPS IPv4. Add `AAAA` only if the VPS has working IPv6. Wait until `dig +short <domain>` returns the IP. |
| Certificate contact | One email address for Let's Encrypt notices (`ACME_EMAIL`). |
| SMTP | Host, port, user and password, for example a Gmail app password. Required before opening registration (see SECURITY_REVIEW §3). |
| Admin address | The fixed public IP you will open the admin from (`ADMIN_ALLOWED_CIDRS=<ip>/32`), or the SSH-tunnel route in step 8. |
| Database to move | A fresh native backup from the Windows machine (step 5), if the server should start with today's data. |
| Off-server backup target | Any storage outside this VPS for encrypted copies of dumps. |
| Approval | Whether to apply the dependency update listed in SECURITY_REVIEW §5 before launch. Recommended: yes, for the DRF advisories. |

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

The first command uses `--ai cpu` instead of `template` for local Qwen.

In `.env.docker` set:

- `EMAIL_BACKEND=django.core.mail.backends.smtp.EmailBackend`
- `EMAIL_HOST`, `EMAIL_PORT=587`, `EMAIL_HOST_USER`, `EMAIL_HOST_PASSWORD`,
  `EMAIL_USE_TLS=true`, optionally `DEFAULT_FROM_EMAIL`
- `ADMIN_ALLOWED_CIDRS=<your fixed public IP>/32`
- Leave the generated secrets, `COMPOSE_PROJECT_NAME`, the HTTPS flags and
  `AUTH_TRUSTED_PROXY_CIDRS` as generated.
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

## 8. Admin access

- With a fixed IP in `ADMIN_ALLOWED_CIDRS`, open
  `https://iz2.kz/<DJANGO_ADMIN_PATH>/`. Every other address gets 404.
- Without a fixed IP, use an SSH tunnel:
  1. Run `ssh -L 8000:127.0.0.1:8000 deploy@<server>`.
  2. Open `http://127.0.0.1:8000/<DJANGO_ADMIN_PATH>/` once. It gets 404.
  3. Read the peer address with
     `docker compose --env-file .env.docker logs --tail=5 web`. It is the
     first field of the access line.
  4. Add that address as `/32` to `ADMIN_ALLOWED_CIDRS` and run
     `docker compose --env-file .env.docker up -d --wait`.
  5. Only use an address that belongs to Docker's gateway, never the proxy
     address `172.30.254.2`.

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

## Not covered here

- Collection on the server, paid AI and a CDN; each needs its own decision.
- Monitoring and alerting beyond Docker health states; at minimum, check
  `docker compose ps` and `artifacts/backups/cron.log` regularly.
