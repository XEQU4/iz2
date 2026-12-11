<p align="center"><a href="README.md">English</a> | <a href="README.ru.md">Русский</a></p>

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/assets/iz2-wordmark-dark.svg">
    <img src="docs/assets/iz2-wordmark-light.svg" width="150" height="96" alt="IZ² logo">
  </picture>
</p>
<h1 align="center">IZ2</h1>
<p align="center">Evidence-first review of supplier relationships in Kazakhstan public procurement.</p>
<p align="center">
  <img src="https://img.shields.io/badge/Python-3.13%2B-3776AB?logo=python&amp;logoColor=white" alt="Python 3.13+">
  <img src="https://img.shields.io/badge/Django-6.0-092E20?logo=django&amp;logoColor=white" alt="Django 6.0">
  <img src="https://img.shields.io/badge/DRF-3.18-A30000?logo=django&amp;logoColor=white" alt="Django REST Framework 3.18">
  <img src="https://img.shields.io/badge/React-19.3-149ECA?logo=react&amp;logoColor=white" alt="React 19.3">
  <img src="https://img.shields.io/badge/TypeScript-7.0-3178C6?logo=typescript&amp;logoColor=white" alt="TypeScript 7.0">
  <img src="https://img.shields.io/badge/D3-7-F9A03C?logo=d3dotjs&amp;logoColor=white" alt="D3 7">
  <img src="https://img.shields.io/badge/PostgreSQL-17-4169E1?logo=postgresql&amp;logoColor=white" alt="PostgreSQL 17">
  <img src="https://img.shields.io/badge/Celery-5.6-37814A?logo=celery&amp;logoColor=white" alt="Celery 5.6">
  <img src="https://img.shields.io/badge/Docker_Compose-Caddy-2496ED?logo=docker&amp;logoColor=white" alt="Docker Compose and Caddy">
  <a href="LICENSE"><img src="https://img.shields.io/badge/Original_code-MIT-64748B" alt="Original project code: MIT"></a>
</p>

IZ2 is a thesis prototype for researchers and procurement reviewers. It collects public records about Kazakhstan's public procurement: suppliers, their directors, contact details and contracts. Owners are recorded only when a source provides them; the sources connected today do not. Every fact keeps its source and the date it was observed.

From those records IZ2 builds **relationship groups**: suppliers linked by a shared verified director (or owner, where a source lists one), or by at least two different shared contacts. Each group has a graph, the evidence behind every link, a deterministic review priority and a saved explanation. A single shared contact appears separately as a weak signal, a *candidate for review*.

IZ2 helps a person decide **where to look closer**. A group is a reason to review, not a finding. It does not establish legal affiliation, collusion or wrongdoing, and an unchecked source never counts as a clean result. See [Limitations](docs/LIMITATIONS.md).

**Start and stop on Windows** (from the repository root):

| Situation | Command |
| --- | --- |
| At home, phone on the same Wi-Fi, with collection | `scripts\iz2.cmd -Lan -Collect` |
| Any other network, with collection | `scripts\iz2.cmd -Collect` |
| Site only, no collection | `scripts\iz2.cmd` (add `-Lan` at home) |
| After frontend changes | add `-Build` to any start command |
| Restart the site, keep collection running | run the same start command again |
| Status | `scripts\iz2.cmd -Action Status` |
| Stop collection only | `powershell -NoProfile -ExecutionPolicy Bypass -File scripts\background.ps1 -Action Stop` |
| Stop everything (site and collection) | `scripts\iz2.cmd -Action Stop` |

The commands are the same in Command Prompt and PowerShell. `-Lan` works only on the network recorded as home (gateway and router MAC). Elsewhere the site stays on `127.0.0.1`. Details are in [Run it](#run-it).

## Demo

<img src="docs/demo/iz2-graph.gif" width="880" alt="Animated walk through a relationship group: the graph of three fictional suppliers and one verified director, with the group summary">

A 60-second walkthrough: overview → relationship groups → a group → its graph and saved explanation → company and person profiles. [Watch the video (MP4, 2.7 MB)](docs/demo/iz2-demo.mp4).

Every screenshot and the video show **fictional data** from the isolated lab database (`scripts\lab.cmd`). No working records, personal data or credentials appear. See [screenshot provenance](docs/screenshots/README.md).

## Screenshots

<img src="docs/screenshots/overview-en.webp" width="1100" alt="Overview: hero with the connection sphere, moon and star field">

**Relationship group and graph.** Three fictional suppliers share one verified director. The group summary shows the review priority, what adds points and the saved explanation.

<img src="docs/screenshots/group-graph-en.webp" width="1100" alt="Group page: network evidence with filters, the graph and the group summary">

**Saved explanation.** A local model chose and ordered prepared, evidence-bound statements; it adds no facts. This one was composed by `qwen3:4b` on the fictional lab data, as an example.

<img src="docs/screenshots/group-explanation-en.webp" width="1100" alt="Review priority and an AI-assisted explanation composed by a local model, with references to the evidence">

**Candidates for review.** A single shared address or email is a weak signal. It has no review priority and does not form a group.

<img src="docs/screenshots/candidates-en.webp" width="1100" alt="Candidates for review: two weak-signal cards, a shared address and a shared email">

**Contracts with amendments.** A main contract and its two amendments are one row at the current total, with the full history and subject lines.

<img src="docs/screenshots/contracts-en.webp" width="1100" alt="Contract list with one record expanded: main contract, two amendments, current total and subject lines">

### Interface in three languages

The workspace switches between English, Russian and Kazakh (EN/RU/KZ). Source names, such as company names, stay as stored. The Kazakh interface shows saved explanations in Russian, labelled «Түсіндірме орыс тілінде». Kazakh terms follow the [glossary](docs/I18N_KK_GLOSSARY.md).

<table>
  <tr>
    <td><img src="docs/screenshots/overview-en.webp" width="360" alt="Overview in English"></td>
    <td><img src="docs/screenshots/overview-ru.webp" width="360" alt="Overview in Russian"></td>
    <td><img src="docs/screenshots/overview-kk.webp" width="360" alt="Overview in Kazakh"></td>
  </tr>
  <tr><td align="center">EN</td><td align="center">RU</td><td align="center">KZ</td></tr>
</table>

**Group page in Kazakh**: the graph, the filters and the group summary. A second capture shows the same graph on a phone after Fit.

<p>
  <img src="docs/screenshots/group-graph-kk.webp" width="820" alt="Group page in Kazakh: relationship map with filters, graph and group summary">
  <img src="docs/screenshots/mobile-group-kk.webp" width="250" alt="Group graph on a phone in Kazakh after Fit">
</p>

<details>
<summary>More: groups, profiles, sign-up, API reference, Russian interface, phone</summary>

**Relationship groups** with search and filters.

<img src="docs/screenshots/groups-en.webp" width="1100" alt="Relationship groups list with filters and two group cards">

**Company profile**: contracts, check statuses and KATO-based location.

<img src="docs/screenshots/company-en.webp" width="1100" alt="Company profile with contract totals, checks and the contract list">

**Person profile**: roles, related suppliers and shared customers. The role start dates here are part of the fictional data; real sources give none.

<img src="docs/screenshots/person-en.webp" width="1100" alt="Person profile: director roles in three fictional companies">

**Sign up**: username, email and one password. Sign-in accepts a username or an email.

<img src="docs/screenshots/register-en.webp" width="1100" alt="Sign-up form with username, email and password">

**API reference** for `/api/v1/`, in English.

<img src="docs/screenshots/api-docs-en.webp" width="1100" alt="API reference grouped by resource">

**Russian interface.**

<img src="docs/screenshots/group-graph-ru.webp" width="1100" alt="Group page in Russian">
<img src="docs/screenshots/overview-ru.webp" width="1100" alt="Overview in Russian">
<img src="docs/screenshots/login-ru.webp" width="1100" alt="Sign-in page in Russian">

**Phone.**

<p>
  <img src="docs/screenshots/mobile-overview-en.webp" width="260" alt="Overview on a phone">
  <img src="docs/screenshots/mobile-group-en.webp" width="260" alt="Group graph on a phone after Fit">
  <img src="docs/screenshots/mobile-graph-ru.webp" width="260" alt="Graph of a shared-contact group on a phone, in Russian">
  <img src="docs/screenshots/mobile-company-ru.webp" width="260" alt="Company profile on a phone, in Russian">
</p>

</details>

## What it does

**Supplier groups built on strong evidence.** Groups contain suppliers only. Two suppliers are linked when they share a verified director (or an owner, where a source lists one), or when the same pair shares at least two different contact types (address, phone, email). Links are transitive, so a group can span several companies. When new evidence no longer supports a group, it is retired with its full history rather than deleted.

**Evidence strength.** Every company pair and every group shows whether its evidence is strong, medium or weak, and why.

**Candidates for review.** A single shared contact is a weak signal: a shared office, registration agent or accountant often explains it. Such pairs do not form groups. They appear on a separate page, labelled as weak signals, with no review priority.

**Contracts counted once.** The registry numbers a main contract `…/00` and its amendments `…/01`, `…/02`, and lists each amendment with the full amount after the change. IZ2 links amendments to their main contract and counts each contract once, at its latest amount. Contract cards add the subject in Russian and Kazakh and the subject lines (KTRU code, quantity, unit price, amount).

**Companies placed by KATO.** Region and settlement come from the official KATO classifier code on the supplier's card. When the code is missing, the address text is used and marked as such.

**Company and person profiles.** Companies show contracts, people, groups, saved facts and check statuses: the RNU register, KGD registration, KGD lists and tax arrears. People show their roles with observation windows (collection dates, not appointment dates; a role date appears only where a source gives one), related suppliers and shared customers. A name alone never links two people.

**Review priority and explanations.** Each group gets a deterministic, rule-based review priority, not a trained probability. Explanations are evidence-bound templates or, optionally, statements chosen by a local Qwen model from a prepared catalogue. The model cannot add facts, people or links. Saved explanations show in English or Russian; the Kazakh interface shows the Russian text, labelled as such.

**History you can return to.** Graph snapshots, group lineage (merges and splits) and analysis versions are immutable. Opening a page only reads saved results; recalculation runs as explicit staff jobs.

**Your workspace.** Accounts with sign-in by username or email, confirmation and password reset by mail, and a list of signed-in devices. The graph has filters, an evidence panel, export, fullscreen and personal saved layouts. The interface is in English, Russian and Kazakh.

## How data flows

```text
goszakup registry, supplier cards, contract cards · Adata · KGD
  → parsers (fetch and normalise) → observations with source, date and version
  → companies, people, roles, contract families
  → evidence graph → supplier groups + candidates for review → snapshots and lineage
  → rules and explanations → REST API /api/v1/ → React workspace /app/
```

Collection runs in the background in small, independent stages, with request budgets, pauses, per-host cooldowns and checkpoints, and resumes after failures. Missing data, source failure and confirmed absence stay distinct.

## Run it

### Windows workstation

Once the native setup from [local development](docs/DEVELOPMENT.md#native-development) is done (PostgreSQL 17 service, a private `.env` based on [.env.example](.env.example), `uv sync --frozen`, `npm ci` in `frontend/`, migrations), use the commands in the table at the top.

- The launcher starts Docker Desktop and the `redis` container and checks the PostgreSQL service.
- It runs Django on `127.0.0.1:8000` in the background (log: `artifacts/local/runserver.log`).
- It never migrates or changes saved data.
- With `-Lan` it binds `0.0.0.0:8000` and prints a phone link, but only on the network recorded with `scripts\iz2.cmd -TrustHomeNetwork`.

Saved records need an account. Mail goes through SMTP when it is set in `.env`; otherwise messages are written as files under `artifacts/local/mail/`.

### Lab with fictional data

```powershell
scripts\lab.cmd                    # rebuild the image from this working tree, start, seed
scripts\lab.cmd -Action Logs       # recent web log lines
scripts\lab.cmd -Action Stop       # stop it; -Action Reset also deletes its database
```

The lab is a separate Compose project with its own database and fictional records, on port 8800. Use it to show the site to testers without real records.

### Server (Docker Compose and Caddy)

```sh
git clone https://github.com/XEQU4/iz2.git && cd iz2
python3 scripts/prepare_deploy.py --project iz2 --output .env.docker --ai template --domain <your-domain> --acme-email <you@example.org>
docker compose --env-file .env.docker up --build -d --wait
```

The full first-server procedure covers DNS, firewall, SMTP, the admin through an SSH tunnel, HSTS and backups. Follow the [VPS checklist](docs/VPS_CHECKLIST.md) and [DEPLOY.md](DEPLOY.md). Without `--domain`, the site runs on `127.0.0.1:8000` only.

### Checks

```sh
uv run --frozen python manage.py test apps tests --settings=config.test_settings   # fast, SQLite
uv run --frozen python scripts/test_postgresql.py                                  # full gate, disposable PostgreSQL
cd frontend && npm test -- --maxWorkers=2 && npm run build
```

The full list is in [local development](docs/DEVELOPMENT.md#install-and-verify).

## Project structure

| Path | Contents |
| --- | --- |
| `apps/ingestion/` | Source parsers, transport, collection stages, observations and provenance |
| `apps/companies/`, `apps/contracts/` | Companies, KATO placement, contracts, amendments and subject lines |
| `apps/owners/` | People, identity and role history |
| `apps/graph/` | Evidence index, supplier groups, candidates, snapshots and lineage |
| `apps/ai/` | Review rules, prepared statements, explanation jobs and templates |
| `apps/api/` | REST API `/api/v1/`, accounts, permissions, rate limits |
| `config/` | Django settings, URLs, Celery, Gunicorn |
| `frontend/` | React workspace (TypeScript, Vite, D3) served at `/app/` |
| `templates/`, `static/` | Django pages, API reference, shared background, fonts |
| `scripts/` | Windows launcher, lab, deploy preparation, backups, test runners |
| `deploy/` | Caddy configuration, proxy start script, backup script, lab overrides |
| `docs/` | Architecture, deployment, security, limitations, screenshots |
| `research/` | Separate research workspace for the article (stdlib only) |
| `tests/` | Cross-cutting regression tests and synthetic fixtures |

## Tech stack

| Layer | Technologies |
| --- | --- |
| Workspace | React 19.3, TypeScript 7, Vite 8, D3 7 |
| Application / API | Python 3.13+, Django 6.0, Django REST Framework 3.18, drf-spectacular |
| Data / jobs | PostgreSQL 17, Redis 7, Celery 5.6 / Celery beat |
| Runtime / optional AI | Docker Compose, Caddy, Gunicorn / WhiteNoise, Ollama / Qwen3:4b |

## Documentation

- [Changelog](CHANGELOG.md): current release 1.1.1: the Kazakh interface (1.1.0), then security patches and the 10 December pre-release audit · [Documentation index](docs/README.md)
- [Deployment](DEPLOY.md) · [VPS checklist](docs/VPS_CHECKLIST.md) · [Security review](docs/SECURITY_REVIEW.md) · [Recovery](docs/RECOVERY.md)
- [Architecture](docs/ARCHITECTURE.md) · [Local development](docs/DEVELOPMENT.md) · [Sources and coverage](docs/DATA_READINESS.md)
- [AI explanations](docs/AI_GROUNDING.md) · [Limitations](docs/LIMITATIONS.md) · [Current audit](docs/FINAL_AUDIT.md)

## Limitations

- A group or a shared contact does not establish legal affiliation or collusion. Review priority is a deterministic index, not a calibrated probability or a trained detector.
- The connected sources publish no founders or owners and no appointment dates, so real groups rest on directors and shared contacts, and roles show when they were observed, not when they began. Court and enforcement registers are not connected. Coverage is incomplete and grows with background collection.
- An unavailable or failed check never establishes a clean finding.
- This is a supervised thesis prototype, not an unattended public service.

Details: [docs/LIMITATIONS.md](docs/LIMITATIONS.md).

## License and author

Original code and documentation: [MIT](LICENSE), © 2026 [XEQU4](mailto:b.m.04.11reg@gmail.com).

Third-party components and fonts keep their own terms, including **MIT + Commons Clause** for React Bits adaptations. See [third-party notices](THIRD_PARTY_NOTICES.md). The software licence grants no rights to external source data.
