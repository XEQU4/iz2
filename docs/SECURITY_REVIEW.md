# Pre-deployment security review, 9 December 2026

A short review before the first public server. It records what was checked,
what was fixed in the same change, and what remains with the reason. It is
not a penetration test, and a clean result here is not a security guarantee.
Commands and results below are from 9 December 2026 on the development host;
nothing was checked on a real VPS yet.

## Summary

| Area | Result |
| --- | --- |
| API permissions and IDOR | Checked; no defect found. Added a test for the admin behind the proxy. |
| Django production settings | Checked with `check --deploy`; cookie flags tightened. |
| Proxy headers (Caddy) | Added Permissions-Policy and a minimal enforced CSP; full CSP in report-only mode. |
| Secrets, IIN and IP in logs/responses | Checked; one risk found (console mail) and now flagged by a deploy check. |
| Git and image contents | Checked; `.env`, dumps and `artifacts/` are excluded. |
| Dependencies | Triaged only; nothing upgraded. Two DRF advisories need an upgrade before public launch. |
| Admin in production | Checked; works behind Caddy with the operator's address. |
| Server backups | Command existed without a schedule; added `deploy/backup.sh` for cron. |

## 1. API permissions and object access

Checked:

- The default DRF permission is `IsAuthenticated` (`config/settings.py`).
  Only session, sign-in, registration, confirmation and password reset are
  `AllowAny`. Staff routes (recalculation, explanation jobs, job status,
  ingestion runs, review candidates, company contacts, experimental
  estimates) use `IsAdminUser`.
- `apps/api/test_access.py` classifies every named API route as public,
  signed-in or staff. It fails when a new route is not classified, and checks
  anonymous, signed-in and staff requests against that table.
- Personal data is keyed by `request.user`, never by an id from the request.
  This covers saved graph views (`saved_view`/`save_view`/`remove_view`), the
  account view list, the profile, the password, and session listing and
  revocation. Tests cover another account's views, sessions and username.
- Jobs are visible to all staff by design: staff share one job queue. Ordinary
  users cannot read job ids or results.
- Public projections omit IIN, raw observations and model estimates. Company
  contacts are staff-only, and every read is written to the security log.

Result: no IDOR found. New test:
`test_behind_the_proxy_only_the_forwarded_operator_address_counts`
(`apps/api/test_admin_access.py`).

## 2. Production settings and headers

`manage.py check --deploy` was run with production-like values: DEBUG off,
HTTPS redirect, secure cookies, trusted proxy and Redis limiter. It reported:

- `security.W004`, HSTS not set. This is intentional until real HTTPS is
  verified on the server; the deployment checklist enables it afterwards.
- `iz2.W005`, account mail goes to the console log. This check is new; see
  section 3.

Already in place before this review:

- `SECRET_KEY` is required, and the placeholder value is refused.
  `prepare_deploy.py` generates the key, the database password and the admin
  path.
- `DJANGO_DEBUG` defaults to false. `ALLOWED_HOSTS` must be explicit; `*` is
  refused when DEBUG is off.
- The proxy container refuses to start without HTTPS redirect, secure cookies,
  trusted-proxy CIDR, `ALLOWED_HOSTS` and the HTTPS CSRF origin
  (`deploy/start-proxy.sh`).
- `X-Frame-Options: DENY`. SecurityMiddleware sends `nosniff`,
  `Referrer-Policy: same-origin` and `Cross-Origin-Opener-Policy`.
- Forwarded headers are dropped unless the direct peer is the configured proxy
  (`TrustedProxyMiddleware`).

Fixed in this change:

- Cookies: `CSRF_COOKIE_HTTPONLY = True`. The React app reads the token from
  `/api/v1/session/`, and no script reads `document.cookie`. HttpOnly and
  `SameSite=Lax` for both cookies are now explicit rather than defaults.
- Caddy (`deploy/Caddyfile`, validated with `caddy validate` in the pinned
  `caddy:2.11.7-alpine` image) now sends:
  - `Permissions-Policy` that turns off camera, microphone, geolocation,
    payment and USB;
  - an enforced `Content-Security-Policy` with `frame-ancestors 'none'`,
    `object-src 'none'`, `base-uri 'self'` and `form-action 'self'`;
  - `Content-Security-Policy-Report-Only` with a full same-origin policy.

Remaining:

- **Full enforced CSP.** The legacy Django pages use inline `style`
  attributes, and the Swagger page has one inline script. Enforcing
  `script-src 'self'` needs those reviewed or moved to files first. The
  report-only header shows violations in the browser console without breaking
  pages.
- **HSTS.** Set `SECURE_HSTS_SECONDS` only after HTTPS works on the real
  domain. Start with 3600, then 31536000. Leave `includeSubDomains` and
  preload off unless every subdomain is HTTPS.

## 3. Secrets, IIN and IP addresses in logs and responses

Checked:

- Failed sign-ins log a keyed 12-character digest of the typed name, never
  the name or the password.
- Gunicorn access logs omit query strings and headers, so confirmation and
  reset tokens in links are not logged. Behind Caddy the logged host is the
  proxy address. Caddy has no access log configured.
- The `iz2.security` log records client IP addresses for failed sign-ins,
  registration limits and reset requests. This is deliberate, for abuse
  handling. Retention is bounded by Docker log rotation (10 MiB × 3 per
  service).
- Error responses with DEBUG off are generic JSON or the 404/500 pages,
  without tracebacks.

Found:

- Compose defaults `EMAIL_BACKEND` to the console backend. Until SMTP is set,
  confirmation and password-reset links, which are working account tokens,
  are written to `docker compose logs web`. New deploy check `iz2.W005` warns
  about this. Production must set SMTP before registration is opened.

## 4. Git and image contents

- `git ls-files` contains no `.env*` file except `.env.example`, which holds
  placeholders only. It contains no dump and nothing under `artifacts/`.
  Git history has no added `.env`, `.env.docker` or `.dump` files.
- `git check-ignore` confirms `.env`, `.env.docker`, `artifacts/` and
  `research/artifacts/` are ignored.
- `.dockerignore` excludes `.env`, `.env.*`, `/artifacts/`, `*.dump`,
  `*.backup`, `.git/`, logs and local build output, so the image never
  receives them.

## 5. Dependencies (triage only, nothing upgraded)

`pip-audit` ran on the runtime export of `uv.lock`, and `npm audit` on the
frontend.

| Package | Advisory | Applies here? | Action |
| --- | --- | --- | --- |
| djangorestframework 3.17.2 | CVE-2026-114136: memory blow-up via a compression codec named in the Content-Type charset, unauthenticated | **Yes**: public sign-in and registration parse JSON | Upgrade to 3.18.2 before public launch (needs approval) |
| djangorestframework 3.17.2 | CVE-2026-114138: quadratic Accept-header parsing, unauthenticated | **Yes**: every API request | Same upgrade |
| djangorestframework 3.17.2 | CVE-2026-114137: TokenProxy deletion | No: token authentication is not installed | Covered by the same upgrade |
| django 6.0.6 | PYSEC-2026-2090: cache middleware with cookies | No: no cache middleware or `cache_page` | Patch release 6.0.8 recommended |
| django 6.0.6 | PYSEC-2026-2091, -3717, -4035: GeoDjango | No: GIS is not installed | Same |
| django 6.0.6 | PYSEC-2026-2092: newlines in `DomainNameValidator` | No: not used on header values | Same |
| certifi 2026.5.20 | PYSEC-2026-4320: revoked eMudhra intermediates | Partly: outbound TLS to sources and SMTP | Upgrade with the next dependency update |
| urllib3 2.7.0 | Streaming decompression limits, proxy TLS options | Low: only fetches from configured sources, no HTTPS proxy | Next update |
| soupsieve 2.8.4 | ReDoS and quadratic matching | Low: fixed selectors run on source HTML during ingestion only | Next update |
| sqlparse 0.5.5 | ReDoS and formatting | No: used by Django tooling, not on request input | Next update |
| undici (npm, via jsdom) | Several | No: test-only dependency, not in the built bundle | None; `npm audit --omit=dev` is clean |

Recommended single update after approval: `djangorestframework 3.18.2`,
`django 6.0.8`, `certifi`, `urllib3 2.8.0`, `soupsieve`, `sqlparse 0.6.0`,
then the full test gate.

## 6. Admin in production

- The admin exists only at `DJANGO_ADMIN_PATH`. Any other address gets 404,
  even with a signed-in staff session. Admin sign-in shares the account
  limiter.
- Behind Caddy, the client address comes from `X-IZ2-Client-IP`. Caddy
  overwrites that header, and Django trusts it only from
  `AUTH_TRUSTED_PROXY_CIDRS` (the fixed proxy address). The new test confirms:
  - the forwarded operator address is allowed;
  - other forwarded addresses get 404;
  - the proxy's own address is not treated as an operator;
  - a direct client sending the header gets 404.
- The default `ADMIN_ALLOWED_CIDRS` is loopback, which is unreachable through
  Caddy. Set it to the operator's fixed public address (`/32`). An SSH tunnel
  to `127.0.0.1:8000` reaches the web container from Docker's gateway address.
  Read that address in `docker compose logs web` (first field of the access
  line) before allowing it.
- Remaining: two-factor admin sign-in (django-otp) is proposed and not
  installed; it needs a dependency and a migration.

## 7. Backups on the server

- The command existed (`scripts/deploy_database.py backup`), but there was no
  schedule. Added `deploy/backup.sh` for cron. It:
  - holds a lock so runs never overlap;
  - stops the writers, takes the dump and its manifest, and always starts the
    services again, even after a failure;
  - deletes `database_*` files older than `KEEP_DAYS` (14) only after a
    successful run.

  ShellCheck is clean. It has not been run on a real server yet.
- Cron line (03:30 Asia/Qyzylorda if the server clock uses that zone):
  `30 3 * * * cd /opt/iz2 && sh deploy/backup.sh >> artifacts/backups/cron.log 2>&1`.
- Each run stops the site for the length of the dump.
- Remaining: copy dumps off the server, encrypted (for example `rclone` or
  `restic` to another provider), and rehearse a restore into an empty project
  after the first week ([recovery rules](RECOVERY.md)). A checksum alone is
  not proof of restore.

## Checks run for this review

- `python manage.py test apps tests --settings=config.test_settings`: 923
  tests, OK.
- `python manage.py check --deploy` with production-like values: only W004
  (HSTS, intentional) and W005 (console mail).
- `caddy validate`: valid. `scripts/check_compose.py`: 8 configurations
  passed. ShellCheck on `deploy/*.sh`: clean.
- `pip-audit` and `npm audit`: results in section 5.
