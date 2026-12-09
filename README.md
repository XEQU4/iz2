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
  <img src="https://img.shields.io/badge/React-19.3-149ECA?logo=react&amp;logoColor=white" alt="React 19.3">
  <img src="https://img.shields.io/badge/PostgreSQL-17-4169E1?logo=postgresql&amp;logoColor=white" alt="PostgreSQL 17">
  <a href="LICENSE"><img src="https://img.shields.io/badge/Original_code-MIT-64748B" alt="Original project code: MIT"></a>
</p>

IZ2 is a thesis prototype for researchers and procurement reviewers. It collects public records about suppliers, their directors and owners, and their contracts, keeps the source and date of every fact, and groups suppliers only where the evidence is strong. Everything on screen can be traced back to a saved source record.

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

The commands are the same in Command Prompt (cmd) and PowerShell, typed from the repository root. `-Lan` works only on the network recorded as home (gateway and router MAC); elsewhere the site stays on `127.0.0.1`. Details are in [Windows launcher](#windows-workstation-one-command) below.

<img src="docs/assets/overview.png" width="1100" alt="IZ2 Overview with the silver moon, star field and the connection sphere">

All screenshots show fictional demonstration data from an isolated database. No working records or credentials are shown.

## What it does

**Supplier groups built on strong evidence.** Groups contain suppliers only. Two suppliers are linked when they share a verified director or owner, or when the same pair shares at least two different contact types (address, phone, email). Links are transitive, so a group can span several companies. When new evidence no longer supports a group, it is retired with its full history rather than deleted.

**Candidates for review.** A single shared contact is a weak signal: a shared office, registration agent or accountant often explains it. Such pairs do not form groups. They appear on a separate *Candidates for review* page, labelled as weak signals, with no review priority.

**Contracts counted once.** The registry numbers a main contract `…/00` and its amendments `…/01`, `…/02`, and lists each amendment with the full amount after the change. IZ2 links amendments to their main contract and counts each contract once, at its latest amount. The contract card adds the subject in Russian and Kazakh, the main or amendment type, and the subject lines (KTRU code, quantity, unit price, amount).

**Companies placed by KATO.** Region and settlement come from the official KATO classifier, using the code on the supplier's card. When the code is missing, the address text is used and marked as such.

**Review priority and explanations.** Each group gets a deterministic rule-based review priority, not a trained probability. Explanations are evidence-bound templates or, optionally, statements chosen by a local Qwen model from a prepared catalogue. The model cannot add facts, people or links. Saved explanations show in English or Russian.

**History you can return to.** Graph snapshots, group lineage (merges and splits) and analysis versions are immutable. Opening a page only reads saved results; recalculation runs as explicit staff jobs.

**Your workspace.** An interactive graph with filters and an evidence panel, personal saved layouts, and an English/Russian interface.

## How data flows

```text
goszakup registry, supplier cards, contract cards · Adata · KGD
  → parsers (fetch and normalise) → observations with source, date and version
  → companies, people, roles, contract families
  → evidence graph 5 → supplier groups + candidates for review → snapshots and lineage
  → rules and explanations → REST API /api/v1/ → React workspace /app/
```

Collection runs in the background in small, independent stages, with request budgets, pauses, per-host cooldowns and checkpoints. It resumes after failures. A failed check is never treated as a clean result: missing data, source failure and confirmed absence stay distinct.

## Screenshots

**Relationship graph and evidence panel**: a group formed by one verified director of three fictional suppliers; the director is selected.

<img src="docs/assets/graph.png" width="1100" alt="Interactive relationship graph with a selected verified director and evidence panel">

**Candidates for review**: a shared address and a shared email, each between two suppliers. Labelled as weak signals, with no review priority.

<img src="docs/assets/candidates.png" width="1100" alt="Candidates for review page with two weak-signal cards: a shared address and a shared email">

**Contracts**: a main contract with two amendments is listed once, at its current total, with its version history and subject lines.

<img src="docs/assets/contracts.png" width="1100" alt="Contract list with an expanded record showing the main contract, two amendments, the current total and subject lines">

<details>
<summary>Company directory and API reference</summary>

**Company directory**: search, filters, group links and locations resolved from KATO.

<img src="docs/assets/catalog.png" width="1100" alt="Company directory with nine fictional companies and KATO-based locations">

**API reference**: the locally served reference for `/api/v1/`, grouped by resource. API docs stay in English.

<img src="docs/assets/api.png" width="1100" alt="English API reference with resource groups and the shared cosmic background">

</details>

## Run it

### Windows workstation (one command)

Once the native setup from [local development](docs/DEVELOPMENT.md#native-development) is done (PostgreSQL 17 service, a private `.env` based on [.env.example](.env.example), `uv sync --frozen`, `npm ci` in `frontend/`, migrations), start everything with:

```powershell
scripts\iz2.cmd                    # or double-click it in Explorer
scripts\iz2.cmd -Collect           # also start background collection
scripts\iz2.cmd -Build             # rebuild the frontend and static files first
scripts\iz2.cmd -Action Status     # what is running, collection progress
scripts\iz2.cmd -Action Stop       # stop the site and background collection
scripts\iz2.cmd -Lan               # also open it to phones on the same Wi-Fi
```

The launcher starts Docker Desktop and the `redis` container, checks the PostgreSQL service and runs Django on `127.0.0.1:8000` in the background (log: `artifacts/local/runserver.log`). It never migrates or changes saved data. With `-Lan` it binds `0.0.0.0:8000` instead, refreshes the Wi-Fi address in `.env` if the private helper is present and also prints a phone link; anyone on that network can then reach the sign-in page. `-Lan` works only on the network recorded as home with `scripts\iz2.cmd -TrustHomeNetwork` (gateway address and router MAC in `artifacts/local/home-network.json`); elsewhere it is refused and the site stays on `127.0.0.1`. `scripts\iz2.ps1` takes the same options when PowerShell scripts are allowed.

Saved records need an account. Registration asks for a username, an email and one password and signs you in at once; a link to confirm the address and "Forgot password?" links arrive by email (SMTP settings in `.env`; without them the messages are files under `artifacts/local/mail/`).

### Security lab (fictional data, rebuilt each start)

To let someone test the site from another computer on the same Wi-Fi without exposing real records, run a separate Compose project with its own database and fictional data:

```powershell
scripts\lab.cmd                    # rebuild the image from this working tree, start, seed
scripts\lab.cmd -Action Logs       # follow the web log (confirmation emails appear here)
scripts\lab.cmd -Action Stop       # stop it; -Action Reset also deletes its database
```

On the recorded home network (see `scripts\iz2.cmd -TrustHomeNetwork`) it prints `http://<Wi-Fi address>:8800/app/`; on any other network it listens on 127.0.0.1 only. Every start rebuilds the image, so the lab always runs the current code.

### New installation with Docker

Install Git, Python 3.13+ and Docker with Compose 2.24.4+. Node and application dependencies are built inside the image. On Windows, use `python` instead of `python3`.

```sh
git clone https://github.com/XEQU4/iz2.git
cd iz2
python3 scripts/prepare_deploy.py --project iz2 --output .env.docker --ai template
docker compose --env-file .env.docker up --build -d --wait
docker compose --env-file .env.docker ps -a
```

The database starts empty; collection and automatic AI jobs are off, and template mode needs no model download. Keep `.env.docker` private and keep the project name, because it selects the Docker volumes. To move an existing native database, follow the [transfer procedure](DEPLOY.md#transfer-the-native-database-before-starting-the-application) first.

Open the [workspace](http://127.0.0.1:8000/app/) or the [API reference](http://127.0.0.1:8000/api/v1/docs/).

### Checks

```sh
uv run --frozen python manage.py test apps tests --settings=config.test_settings   # fast, SQLite
uv run --frozen python scripts/test_postgresql.py                                  # full gate, disposable PostgreSQL
cd frontend && npm test -- --maxWorkers=2 && npm run build
```

The full list is in [local development](docs/DEVELOPMENT.md#install-and-verify).

## Tech stack

| Layer | Technologies |
| --- | --- |
| Workspace | React 19.3, TypeScript 7, Vite 8, D3 7 |
| Application / API | Python 3.13+, Django 6.0, Django REST Framework 3.17 |
| Data / jobs | PostgreSQL 17, Redis 7, Celery 5.6 / Celery beat |
| Runtime / optional AI | Docker Compose, Gunicorn / WhiteNoise, Ollama / Qwen3:4b |

## Documentation

- [Deployment, collection and backups](DEPLOY.md) · [Local development](docs/DEVELOPMENT.md) · [Recovery](docs/RECOVERY.md)
- [Architecture](docs/ARCHITECTURE.md) · [Sources and coverage](docs/DATA_READINESS.md)
- [AI explanations](docs/AI_GROUNDING.md) · [Current audit](docs/FINAL_AUDIT.md) · [Documentation index](docs/README.md)

## Limitations

- A group or a shared contact does not establish legal affiliation or collusion. Review priority is a deterministic index, not a calibrated probability or a validated ML detector.
- Source coverage is incomplete and grows with background collection. Missing or failed checks do not establish a clean finding; source dates and gaps stay visible.
- Some contract cards are not published by the portal; they are recorded as such and checked again later.
- This is a supervised thesis prototype, not an unattended public service. Open issues are in the [current audit](docs/FINAL_AUDIT.md).

## License and author

Original code and documentation: [MIT](LICENSE), © 2026 [XEQU4](mailto:b.m.04.11reg@gmail.com).

Third-party components and fonts keep their own terms, including **MIT + Commons Clause** for React Bits adaptations. See [third-party notices](THIRD_PARTY_NOTICES.md). The software licence grants no rights to external source data.
