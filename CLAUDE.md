# CLAUDE.md

This file guides Claude Code in this repository. The binding project rules live in
AGENTS.md and are imported below; this file adds a quick map and commands. When
the two disagree, AGENTS.md wins.

@AGENTS.md

## What this is

IZ2 is a thesis prototype for reviewing supplier relationships in Kazakhstan public
procurement. It is a modular Django 5.2 app (Python 3.13+, uv) with DRF, Celery/Redis,
PostgreSQL 17 and a React 19/TypeScript/Vite workspace that Django serves at `/app/`.
A separate stdlib-only research workspace lives in `research/`.

Read before non-trivial work: [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md),
[docs/DEVELOPMENT.md](docs/DEVELOPMENT.md), [docs/FINAL_AUDIT.md](docs/FINAL_AUDIT.md)
(known defects as AUD-xxx), [docs/ROADMAP.md](docs/ROADMAP.md), and
[DEPLOY.md](DEPLOY.md) for operations.

## Commands

Run from the repository root. On PowerShell, use `npm.cmd` if `npm.ps1` is blocked.

```sh
uv sync --frozen                                   # install backend deps (never upgrade locks)

# Fast backend tests (isolated SQLite, skips PostgreSQL-specific cases)
uv run --frozen python manage.py test apps tests --settings=config.test_settings
# A single module / test
uv run --frozen python manage.py test apps.graph.test_snapshots --settings=config.test_settings
uv run --frozen python manage.py test apps.ai.test_grounding.<TestCase>.<test_method> --settings=config.test_settings

# Full backend gate: disposable PostgreSQL container (needs Docker)
uv run --frozen python scripts/test_postgresql.py
uv run --frozen python manage.py check --settings=config.test_settings
uv run --frozen python manage.py makemigrations --check --dry-run --settings=config.test_settings
uv run --frozen python manage.py spectacular --validate --fail-on-warn --settings=config.test_settings
node tests/frontend_regressions.cjs
node tests/graph_interactions.cjs
uv run --frozen python scripts/check_compose.py
uv run --frozen python scripts/check_docs.py      # local Markdown links/anchors

# Frontend (in frontend/)
npm ci
npm test -- --maxWorkers=2                         # vitest; single file: npx vitest run src/path/File.test.tsx
npm run build                                      # tsc -b && vite build
npm run format:check
npm run dev                                        # :5173, proxies /api to Django on :8000
```

Always pass the explicit labels `apps tests`: root `test.py` is the user's personal
learning file, not an application test. SQLite passes are not a PostgreSQL gate.
`migrate`, `collect_background`, `ingest_data`, `build_clusters`, `analyse_clusters`
and similar management commands touch working data or remote sources; run them only
with task-specific authorisation.

## Architecture map

Data flow: sources (registry / Adata / KGD) -> `apps/ingestion` parsers and transport
-> ingestion services and `SourceObservation`/`SelectedFact` provenance -> companies,
people, roles, contracts -> `apps/graph` evidence index, stable `RiskCluster` groups,
immutable `GraphSnapshot`s and `ClusterLineage` -> `apps/ai` deterministic rules,
`AnalysisSnapshot`, saved templates/model explanations -> `apps/api` (DRF `/api/v1/`,
Swagger `/api/v1/docs/`) -> React workspace.

| Path | Role |
| --- | --- |
| `apps/ingestion/` | Parsers (`parsers/`), transport, KGD, leases, crawl/collection stages, observations |
| `apps/companies/`, `apps/contracts/` | Company/contract models and compatibility pages |
| `apps/owners/` | Person/source identity and role history (legacy package/table names kept) |
| `apps/graph/` | Evidence index, clusters, snapshots, lineage, personal `GraphViewState` |
| `apps/ai/` | Rules, grounding, closed-grammar Qwen selection, provider jobs, templates |
| `apps/api/` | Versioned projections, accounts, permissions, staff jobs, shared throttling |
| `apps/core/` | Shared models, task entry points; `apps/dashboard`, `apps/frontend` are compat/entry glue |
| `config/` | Settings (`test_settings.py` for tests), URLs, Celery, beat, Gunicorn, AI worker |
| `frontend/src/` | React pages, components, hooks, API bindings, `i18n/` (EN/RU/KZ), `styles/` |
| `templates/`, `static/` | Django/legacy/API pages, shared cosmic background JS/CSS, fonts, licences |
| `scripts/` | Host tools: PostgreSQL test runner, backup/restore, deploy prep, compose/docs checks |
| `tests/` | Cross-cutting regressions and synthetic fixtures; app tests sit beside their app |
| `deploy/`, `docker-compose.yml`, `Dockerfile` | Caddy, single image (Node build stage + Python runtime), Compose profiles |

Key behaviours to preserve:

- GET only reads saved results. Recalculation and generation run only as explicit
  staff jobs or authorised background ingestion; there is no HTTP collection endpoint.
- Jobs use deduplication, exact version binding and latest-request fencing.
- Public API projections omit IIN, raw observations and model estimates.
- `static/frontend/` and `staticfiles/` are generated assets. Keep Vite's original
  entry/chunk hashes and the dependency-first CSS ordering.
- Times are UTC-aware; business dates use Asia/Qyzylorda.
- `artifacts/` (private backups, reports, model cache), `.env` and dumps must never
  enter Git or images.

## Research workspace (`research/`)

- Status: stages R0–R4 are complete (19 Oct 2026); work stopped after the R4
  technical handoff. A new stage needs a new explicit task. The current state is in
  `research/README.md` and `research/reports/status.md` (local, Git-ignored files).
- Environment: MSYS UCRT Python 3.11.7 venv at `research/.venv/bin/python.exe` (not
  `Scripts`), stdlib only. An optional separate plot environment lives under ignored
  `research/artifacts/dependencies-r3/`.
- Package `research/src/iz2_research/`: `export.py` (the only live DB entry point,
  read-only transaction), `snapshot`, `baseline` (M0, union-find/BFS), `methods`
  (M1/M2), `interventions`, `metrics`, `synthetic`, `experiments`, `final_run`,
  `privacy`, `pipeline`, `common` (path guards, exclusive writes, hashes).
  CLIs are in `research/scripts/` (r1/r2/r3 stages) and `research/tools/` (R4
  compare, claims check, release build).
- Tests: `.\research\.venv\bin\python.exe -B research/tools/run_tests.py` (same as
  `unittest discover -s research/tests`, but skips the three private-snapshot checks on
  clean checkouts such as CI).
- Frozen provenance: `reports/r1_manifest.json` and `reports/protocol_freeze_r2_v2.json`
  pin SHA-256 hashes of research files *and* of `AGENTS.md`, `ARTICLE_CONTEXT.md`,
  `apps/{companies,contracts,ingestion,owners}/models.py`, `apps/owners/querysets.py`,
  `apps/ingestion/normalizers.py` and `apps/graph/evidence.py`. Never edit frozen research
  files (LF bytes; `research/.gitattributes` keeps them LF). Changing those application
  files makes two local provenance tests fail with `frozen_*_changed`: that signals the R1–R3
  results belong to the earlier code, not an application defect.
- Offline runs read only frozen snapshots under `research/artifacts/raw/`. Outputs
  go to new, exclusively created directories under `research/results/`. Never
  overwrite snapshots, runs or freeze manifests, and never re-run `r1.py export`
  unless asked: it reads the working database.
- Research docs and reports are in Russian. Code and keys are in English.
