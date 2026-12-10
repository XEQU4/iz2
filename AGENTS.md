# Working on IZ2

IZ2 is a thesis prototype for reviewing relationships in Kazakhstan public
procurement. Read the [roadmap](docs/ROADMAP.md), [architecture](docs/ARCHITECTURE.md)
and [current audit](docs/FINAL_AUDIT.md) before work. For article research also read
[ARTICLE_CONTEXT.md](ARTICLE_CONTEXT.md), starting with its active research brief,
not its historical appendix. Verify claims against actual code and fresh read-only
observations. Operations belong in [DEPLOY.md](DEPLOY.md); historical records are
indexed in [docs/README.md](docs/README.md).

## Scope and workflow

- Work on the assigned task. Article experiments are in scope when the user
  explicitly starts the research task described below. Do not automatically start
  new sources, live collection, deployment, application features or another phase.
  Editing these instructions is not evidence that research has been executed.
- The user runs Git. Read-only status/diff/log/ignore checks are allowed; staging,
  commits, branches, PRs, push, reset, clean, checkout and other Git mutations need
  a separate explicit instruction. A proposed research branch is not permission
  to create or switch branches. Preserve unrelated user changes.
- Explain results in Russian to the user. Keep ordinary application documentation,
  code comments, CLI diagnostics, application prompts, new saved application
  explanations and proposed commits in English. Research documentation, the active
  article brief, dataset descriptions, table/figure captions, interpretation and
  handoff materials are in Russian. Code, field names and machine-readable keys
  remain English. Preserve the language and provenance of historical records.
  Put necessary user actions and exact commands at the end of the final response
  in execution order; do not require opening a document to finish the task.
- Distinguish implemented behaviour, fresh checks, historical evidence, proposals
  and unverified limits. Never reuse old test counts as new verification.
- Brand/package/repository: IZ2 / iz2. iz2.kz is an intended domain, not a live
  service claim. Preserve database/volume identifiers, GPG compatibility settings
  and the graph-view storage key. next-app was removed by request; React/Vite is
  served by Django.

## Data and operations

- Before schema or saved-data algorithm changes, verify a current backup and
  independent restoration using [recovery rules](docs/RECOVERY.md). Never trial
  restoration against the source database or erase data to make a check pass.
- Tests use isolated databases, queues and containers. Use explicit Django labels
  `apps tests`; root `test.py` contains personal learning exercises.
- Live parsing, full imports, cleanup, working migrations, collector startup,
  working graph/text refresh and paid generation need task-specific authorisation.
  Do not use them to verify refactoring or research. The article research task
  authorises none of these operations and must not stop user services. Preserve
  background processes unless the current task authorises lifecycle changes.
- Never commit passwords, tokens, .env, dumps or raw personal source responses.
  Operational private reports, backups and model caches stay under ignored
  artifacts/. Research-private files instead stay under ignored research/artifacts/
  so that the complete research workspace remains inside research/. Preserve local
  dependencies, operational files and user data.
- Do not update application dependency versions/locks unless explicitly in scope.
  Research-only dependencies may be defined and locked inside research/ for an
  assigned research task; do not upgrade the application environment. Triage
  scanner findings for applicability; a clean scan is not a security guarantee.
- Parsers fetch and normalise; ingestion services persist and orchestrate. Views
  and commands delegate. Parse money from strings as Decimal. Keep missing data,
  source failure and confirmed absence distinct.
- Respect exact subject/type binding, source dates, independent freshness, request
  budgets, cooldowns, leases and checkpoints. Retain last successes after failures.
  KGD registration does not imply an arrears check; company-specific entitlement
  must not be reused for another company.

## Domain invariants

- Never merge people by name alone. Names create candidates; verified identifiers
  and source-bound roles determine person links. Director is not owner.
- Relationships need evidence, sources and temporal applicability. Retrieval time
  is not an appointment date. Current-role filtering is not historical reconstruction.
- Company debt belongs to the company. Unavailable court, bankruptcy, restricted
  participant or owner-history checks do not establish a clean finding.
- Graphs, rules and explanations use the same saved evidence. Group membership
  can be transitive; a shared contact does not prove collusion.
- Preserve stable group IDs, immutable snapshots/texts and merge/split histories.
  Unchanged meaningful evidence must not recreate analytical versions.
- Public review priority is deterministic, not a trained probability. Qwen selects
  prepared evidence-bound statements; it does not create facts, identify people,
  add edges or set public scores. Validate exact scope/qualifiers at publication
  and cache reuse. Failures save labelled templates.
- Old prose keeps its original provenance. GET never regenerates or reclassifies
  saved evidence/text. Explicit jobs require deduplication and version/ownership
  fences. Experimental scores remain separate until independent evaluation.

## Interface and verification

- Current direction is cool graphite/black/white with blue action accents and semantic graph/status
  colours, reduced-motion support and EN/RU/KZ website controls. API docs stay English.
  Source identifiers/names and stored source text do not translate with the interface.
  Saved explanations show in the interface language (EN/RU): the model's choice of
  statement IDs and variants is language-independent and is rendered from parallel
  prepared catalogues with the same facts and qualifiers, never regenerated or
  machine-translated. A saved version without a Russian rendering shows in English
  with an "available only in English" note. There is no Kazakh rendering: the KZ
  interface shows the Russian one with a "Түсіндірме орыс тілінде" note (English,
  with its note, only when no Russian rendering exists). Kazakh terms follow
  docs/I18N_KK_GLOSSARY.md.
  Business dates use Asia/Qyzylorda.
- Preserve /legacy/, model/migration boundaries, management discovery, API assets,
  notices and compatibility imports. No ordinary imports is not proof of non-use.
- Preserve Vite entry/chunk hashes and dependency-first CSS ordering. Personal views
  stay separate from evidence and require ownership/revision checks, including deletion.
- Run meaningful tests for identity, imports, dates, concurrency, graphs and AI.
  Syntax alone is insufficient; SQLite skips are not a PostgreSQL gate.
  Reproducible commands are in [development](docs/DEVELOPMENT.md).
- Report changes, actual checks and limits. Distinguish sandbox restrictions from
  application defects. Update current references and archive historical evidence;
  do not append another chronological diary here.

## Research work in research/

### People, scope and language

- Mukhtar owns data audits, extraction, datasets, Python code, experiments, metrics,
  figures, verification and the technical handoff. Estay owns reference collection,
  literature analysis, Introduction and manuscript assembly. They jointly agree on
  the research question and interpretation. From the second workday Mukhtar also
  helps with the Russian Data, Methodology and Results sections.
- Target schedule: 19 October 2026 for the core experiment cycle; 20 October for
  verification and technical article materials; 21 October for integration and
  checks; ready for review by Thursday, 22 October. These are planning targets,
  not evidence of completion or permission to skip checks. Resume from actual
  artifacts and status; do not assume a stage is finished because its date passed.
- Current working direction: sensitivity of supplier grouping to missing and
  ambiguous contact data. It is provisional pending data audit/literature alignment.
  Do not announce novelty, legal affiliation, collusion detection, trained ML or
  national effectiveness from this working direction.
- During the initial coding task, prepare factual Russian technical notes and
  handoff materials, not a full article, literature review, Abstract or Introduction.
  Do not replace Estay's work with an invented reference list.

### Mandatory workspace boundary

- **All new research code and every research artifact must be inside the project-root
  research/ directory.** This includes database audit/export adapters, SQL, scripts,
  notebooks, package source, tests, fixtures, configuration, dependency manifests
  and locks, local environments, temporary files, caches, datasets, scenarios,
  logs, metrics, plots, reports, run manifests and handoff/release packages.
- If research/ does not exist, create it when the research task starts. Read the
  main repository as needed, but do not add research code to apps/, services/,
  config/, root tests/, management commands, application models or migrations.
- Do not modify working application code, UI, source evidence, saved groups/scores,
  application dependency files or deployment settings for experiments. Changes
  outside research/, including later edits to these root context files, require
  an explicit separate scope. Identify necessary application defects; do not patch
  them silently. The user's current replacement of the two root files is separate.
- Avoid imports or startup hooks that write to the application database, generate
  explanations, refresh groups, contact remote services or start workers. Prefer
  offline adapters and pure functions. Prevent imported application code from
  creating bytecode/cache files outside research/ during research runs.
- Resolve output paths against research/ and reject accidental traversal or
  symlinks leading outside it. Do not overwrite prior input snapshots or final
  runs. Each experiment run has a distinct ID and output directory.

### Storage, secrets and dependencies

- Create research/.gitignore before exporting data. Keep .env/secrets, .venv/,
  artifacts/, raw/processed real datasets, local caches/tmp, run logs/results and
  release packages ignored by default. A placeholder-only .env.example may remain
  trackable. Check ignore rules with read-only Git
  diagnostics before writing sensitive data; ignore rules do not untrack files.
  Never stage or publish material automatically.
- Use research/artifacts/ for private snapshots, cleaned real data, identity maps,
  review evidence and other sensitive local material. Use research/results/ for
  ignored run outputs, including memberships and metric tables. Only documented,
  inspected and explicitly approved releases may be copied to research/releases/;
  that directory also stays ignored until a separate sharing decision.
- Shareable code, configuration, safe schemas and sanitized reports may live in
  research/src/, research/configs/, research/tests/ and research/reports/. Do not
  paste raw company/person identifiers, contacts, source responses or database
  connection strings into chat, tracked reports, fixtures or failure logs.
- Public accessibility is not a permission decision. Record permitted/restricted/
  unknown distribution status. Pseudonymization must preserve the required
  equalities and graph structure; keep any key/mapping private. Do not call a hash
  of a predictable identifier anonymous or claim that pseudonymization by itself
  authorises public release.
- Use an isolated environment and dependency manifest/lock under research/;
  prefer the project's existing tool without making research a root workspace
  member. Keep tool caches inside research/ where supported. Do not change root
  pyproject.toml, uv.lock, requirements, package.json, Compose or application .env.
  Provide exact PowerShell commands for the actual setup; WSL only when needed.
  Do not claim a dependency installation or a command succeeded without execution.

### Audit and extraction before algorithms

- Read current models, migrations, import/provenance rules and graph code. Historical
  ARTICLE_CONTEXT counts (including 384 suppliers and 500 contracts) and function
  paths are not current observations. Report what was inspected and what remains
  unavailable; missing repository docs are an explicit limitation, not a cue to
  invent their contents.
- Start with bounded aggregate checks: counts, periods, fill rates, duplicates,
  repeated attributes, provenance and real/demo/test separation. Confirm the unit
  of analysis (legal entity versus individual entrepreneur/person) and field
  meanings. Do not export the entire database just because it is accessible.
- Extract only necessary fields through a verified read-only connection and a
  consistent read-only transaction; use bounded queries/timeouts. Check targets
  without displaying credentials. No source writes, source migrations, restoration,
  rebuild_clusters, graph/text refresh, scraping, enrichment, Celery or LLM calls.
  A Git branch does not isolate a database. If read-only access cannot be ensured,
  stop the extraction step and supply safe local commands instead.
- Freeze a separate input snapshot with extraction time/timezone, source period,
  filters, schema, provenance limits and SHA-256 hashes. Acquisition time is not
  relationship validity. Preserve raw values privately, version normalization and
  log exclusion reasons/counts. Verify privacy transformations do not change the
  measured matches. Keep money as Decimal and identifiers as strings.
- After extraction, experiments run offline on copies, without requiring a live
  source database. An explicitly isolated experimental database is acceptable
  only after its identity is verified; never trial changes on the working source.

### Minimum experimental design

- Write research/reports/experiment_design.md and freeze inputs, comparison rules,
  perturbation units/levels, seeds, repetitions, metrics and denominators before
  final runs. Pilot/debug inputs stay separate. Log later deviations; do not tune
  rules on final outcomes. Share the narrow question and comparator requirements
  with Estay without blocking safe audit/scaffolding work.
- Begin with an explicitly identified baseline and contact-type ablations; add the
  proposed stricter evidence rule when supported. Baseline means the inspected,
  frozen implementation or a clearly labelled historical reconstruction, not an
  assumed old function. Compare methods on the same inputs and perturbations.
- Connected components and union-find yield the same partition for the same
  undirected graph; use their equality as an implementation check, not as a claim
  of two different discovery methods. Louvain, runtime benchmarks, ML and other
  additions are optional and need a research reason; none is a deadline-driven
  requirement. Preserve typed evidence and include singleton nodes in partitions.
- Missingness/noise interventions act on documented observed attributes or edges,
  never silently both. Record requested and realised corruption, replacement/no-op
  handling and paired seeds. Common contacts can join many previously separate
  companies. Multiple contact types need not be independent evidence.
- Unlabelled real data supports structure and baseline-relative sensitivity only.
  Existing group membership, heuristic/public scores and generated explanations
  are not independent labels. No affiliation/collusion precision, recall or F1
  without suitable independent truth. Missing confirmation is not a negative label.
- Synthetic truth must be defined independently of tested rules before observed
  contacts/noise are generated. Separate synthetic/real datasets and results, direct
  relationship labels and partition labels, pilots and final evaluation. Report
  synthetic effectiveness only under the generator's documented assumptions.
- Distinguish direct-edge metrics, pairwise co-membership metrics and whole-partition
  agreement. For ARI, NMI or co-membership Jaccard, state the reference and denominator;
  baseline agreement is stability, not correctness. Undefined metrics remain null with a
  reason, not invented zeroes. Preserve all-sample and nontrivial-subset counts.
- Store per-run measurements and aggregate only compatible experiments. State the
  repetition unit, number of runs and uncertainty method; seed variation is not
  national-sampling uncertainty and dependent company pairs are not independent
  samples. Separate graph construction time from grouping time if benchmarked.

### Verification, outputs and working rhythm

- Save data_audit.md, dataset_description.md, experiment_design.md,
  experiment_protocol.md, results_summary.md, limitations.md, status.md and
  handoff_to_estay.md under research/reports/ as they become supported. Use Russian,
  sanitize private values, and distinguish planned, implemented, executed, verified
  and blocked work. These documents do not count as research results by themselves.
- research/README.md must describe the actual package layout, environment setup,
  permitted inputs and exact audit/export/offline run/test/report commands. Separate
  live read-only extraction from a repeatable offline run; no hidden collection in
  run_all. Do not publish an illustrative command as a tested interface.
- Save machine-readable dataset/column manifests and run configurations, data/code
  hashes, Git commit plus dirty-code fingerprint, environment/versions, seeds,
  counts, memberships, typed/distinct edges, metrics and run status. Each figure
  must come from saved tables; provide Russian labels and PNG plus SVG/PDF as
  appropriate. Keep real/synthetic origins and units visible.
- Test normalization, empty attributes/graphs, isolates, duplicate records/edges,
  person identity boundaries, row-order invariance, transitive bridges, deterministic
  seeds, grouping equivalence and metric edge cases. Use isolated research fixtures.
  Do not trigger application-wide tests or service lifecycles as a hidden side effect.
- Repeat at least one complete offline pipeline on frozen inputs, then compare
  canonical results while excluding timestamps, duration, run IDs and arbitrary
  cluster-label numbering. Report executed checks, mismatches and unavailable
  environments honestly. Never reuse historical test totals as fresh verification.
- The handoff to Estay links each proposed numerical statement to its exact table,
  row, run/configuration and dataset version; includes Russian captions, justified
  interpretation, limitations and publication status. Distinguish internal datasets
  from a cleared release; provide no fictitious article-ready data.
- Work in substantial stages: inspect, implement, test, run, verify, hand off. Do
  not ask permission for each routine file inside the assigned research scope.
  Ask only for a genuinely missing input or operation outside scope; never request
  passwords in chat. When local access is absent, provide exact commands and the
  minimal sanitized output needed, not a claim that the work was performed.
- Finish with changed files, actual commands/checks, output locations, unresolved
  limits and ordered user actions. Do not mark blocked research complete or extend
  the task into writing Estay's sections without an explicit request.

