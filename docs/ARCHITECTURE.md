# IZ2 architecture

Current implementation, reviewed 11 October 2026. Historical measurements and
phase decisions are [archived](archive/2026-10-11/README.md); release findings are
in [FINAL_AUDIT.md](FINAL_AUDIT.md).
Current startup and recovery commands are in [DEPLOY.md](../DEPLOY.md).

IZ2 is a modular Django application with a React/TypeScript workspace. PostgreSQL
stores evidence and durable results; Redis carries Celery jobs and shared account
quotas. One application image contains Django/Gunicorn and the compiled frontend.
There is no separate Next.js application or frontend server in production.

The thesis prototype supports inspection of procurement relationships. A shared
contact or a connected group is evidence for review, not proof of wrongdoing.
Court, bankruptcy, restricted-participant and tender-bid integrations remain
future work. Current ownership cannot be inferred from director names or
incomplete founder markup.

## Repository boundaries

| Location | Responsibility |
| --- | --- |
| `apps/ingestion/` | Parsers, transport, provenance, persistence and collection orchestration |
| `apps/companies/`, `apps/contracts/` | Company and contract models, compatibility pages |
| `apps/owners/` | Person/source identity and role history; existing package/table names retained |
| `apps/graph/` | Evidence index, stable groups, immutable snapshots, lineage and personal views |
| `apps/ai/` | Deterministic rules, analyses/templates and validated provider jobs |
| `apps/api/` | Versioned projections, accounts, permissions, staff jobs and shared throttling |
| `apps/core/` | Shared models, task entry points and operational management commands |
| `apps/dashboard/`, `apps/frontend/` | Compatibility dashboard and Django React entry/manifest integration |
| `config/` | Django/Celery settings, URLs, WSGI/ASGI, Gunicorn and container health/startup |
| `frontend/src/` | React pages, components, hooks, API bindings, localisation and shared `styles/` |
| `templates/`, `static/` | Django/legacy/API pages, local fonts, graph assets and licences |
| `logging_setup/` | Native process-safe file logging and retention |
| `scripts/` | Host-operated startup, audit, environment, backup and recovery tools |
| `deploy/` | Caddy configuration and HTTPS startup validation |
| `tests/` | Cross-cutting regression tests and synthetic source fixtures |
| `docs/` | Current architecture/operations plus dated audit and phase records |

App-specific tests live next to their domain. `frontend` owns its tests and
lockfile. `test.py` is the user's learning file, excluded from application tests.
Ignored `artifacts/` contains private backups, reports and the native model cache;
it must not enter Git or images. `static/frontend/` and `staticfiles/` are generated
assets. Virtual environments, dependencies, IDE settings and runtime schedules
are local state, not application modules.

## Data flow

```mermaid
flowchart LR
    S[Registry / Adata / KGD] --> P[Parsers and transport]
    P --> I[Ingestion services and observations]
    I --> E[Companies / people / roles / contracts]
    E --> G[Evidence index and graph snapshots]
    G --> A[Rules and analysis snapshots]
    A --> T[Saved templates and model explanations]
    G --> API[DRF API]
    A --> API
    T --> API
    API --> UI[React workspace]
    B[Beat and Celery] --> I
    B --> T
```

Parsers fetch and normalise; ingestion services persist and orchestrate stages.
Views and commands delegate to services. Two service paths still exist for manual
contract import and durable head/history/repair crawling; their rejected-row
recovery diverges (AUD-005). Money uses Decimal.
Success, confirmed absence, source failure and not checked remain distinct.

Collection has independent bounded contract/profile/KGD stages, durable due
times, checkpoints, retries, per-host cooldowns and database leases. Contract
head catch-up, archive reconciliation and repair retain progress. A backlog
threshold lets enrichment catch up before more discovery. External HTML
pagination, quotas and source outages prevent a guarantee of complete coverage.

Contracts form families. The registry numbers a main contract `<base>/00` and its
amendments `/01`, `/02`, …, and lists each amendment with the full contract amount
after it, not a difference. `apps.contracts.families` marks one current version
(the latest; it carries the total) and one head (the main contract, or the earliest
saved version) per family. Totals and counts use `Contract.objects.current()`; the
contract list shows heads with the family total. The registry list column that
used to fill `title` is the procurement method (`procurement_method`). The
`contract_details` stage reads each saved record's public card and units tab (two
requests) for the subject in Russian and Kazakh, main/amendment kind, the main
contract's number and the subject lines (`ContractItem`). The card's main number
replaces the number pattern once read. Failures are observations with a growing
retry delay; a host refusal pauses the stage without marking the record.
The `main_contracts` stage (`apps.ingestion.main_contracts`) loads a main contract
known only through a read amendment, by the main contract's registry ID from the
amendment's card: card (amount from "Общая итоговая сумма договора", signing date,
kind), party page, then units, three requests each, six per cycle. It saves the
record only when the number has no version suffix, the kind is main, it was signed
no later than the amendment and both supplier and customer identifiers match the
amendment; the save is rolled back if it would change the family's current version,
so totals are unchanged and the main contract becomes the family head (history).
Refusals of a match are settled until the refresh period; other failures retry with
the growing delay.

Supplier cards carry a 9-digit KATO code. `apps.companies.kato` resolves it against
the versioned classifier in `apps/companies/data/kato.json` (built by
`scripts/build_kato_directory.py` from the stat.gov.kz workbook, with its URL,
date and SHA-256) to region and settlement, city administration or district. A
code missing from the classifier resolves nothing, and the comma heuristic on the
address text is the fallback; it no longer repeats the region as the city.
`Supplier.location_source` records which one applied (`kato` or `address`).

SourceObservation and SelectedFact retain source/date/version provenance.
Retrieval time is separate from legal applicability. Same-name people are not
merged without identity evidence. Directory grouping keeps source identities
separate. Graph person links require verified identity and applicable role
evidence; unknown dates remain unknown.

KGD registration and arrears are independent states. CompanyKgdState retains the
latest attempt and last successful result per company/source. Registration
requires returned identity/type confirmation; debt requests additionally require
company-specific entitlement. Entrepreneur registration does not establish
support for entrepreneur debt checks. A failed/unavailable check never means zero
debt, and company debt is not assigned to a director or owner.

## Saved graphs and explanations

Groups use evidence graph 5 (`apps.graph.evidence_v5`). It indexes suppliers
only and joins two suppliers when they share a verified person (current director
or confirmed owner) or when the same pair shares at least two different contact
types; membership is transitive. A contact value (address, phone or email) shared
by more than 20 suppliers is a common contact (`COMMON_CONTACT_LIMIT` in
`apps.graph.evidence`): it never joins suppliers or counts towards strength, and
is shown only as excluded. Every other shared contact below the common-
contact limit is saved as a `ReviewCandidate`: a weak signal with no review
priority that never forms a group, kept inactive when it stops applying. Groups
that no longer meet the rule retire with their snapshots, text and lineage.
`apps.graph.evidence` (version 4, one shared contact joins) stays unchanged as the
research baseline.

Evidence strength (`apps.graph.strength`) is read from a saved graph payload, so
GET recalculates nothing and an old version always reads the same. Each pair of
companies gets its shared evidence types (director, owner, address, phone, email),
the number of different types and a level: strong (the same verified person, or
three different contact types), medium (two) or weak (one). High-frequency
contacts are listed as excluded and never count. A group's level is the weakest
link it needs: the strongest level at which all members are still connected. The
group graph response carries the pairs (`evidence_strength`, strongest 200 first)
and the directory carries the group level and pair counts; the interface shows the
levels as strong, medium and weak evidence, with the exact saved edge value only in
the inspector. A level is a reason to review, not affiliation or a violation.

The contract layer (`apps.api.contract_layer`, `clusters/<uuid>/contracts/`) is a
separate, optional view of the group page's graph, off by default and read only
when switched on. It lists the members' customers (the 40 largest by amount, with
totals for all) and one supplier-customer line per pair with its number of
contracts and total, each family counted once by its current version. Line width
follows amount or number of contracts (square-root scale). Customer nodes and
contract lines never enter the saved graph, groups, evidence strength, paths,
neighbourhoods or the saved personal view; the figures are the contracts saved
now, not frozen with the graph version.

The person profile (`people/<id>/`, `apps.api.person_profile`) starts only from
the companies behind that saved identity's own role records; people are never
joined by name. Company cards carry role dates only when the source gives them
(earliest known start; an end only when no role is current and every end is
known). Role records and company cards also carry an observation window
(`apps.api.role_window`): observed since the first collection or an earlier
registry-card update date, observed to the latest confirmation or the collection
that no longer showed the role. The interface labels it as collection dates, not
an appointment date ([limitations](LIMITATIONS.md#no-appointment-dates-or-founder-history)).
Related suppliers are the other members of active saved groups with
those companies, with the strongest direct pair level and its signals, or none
when they are linked only through other members (24 shown, total counted).
Shared customers signed contracts with at least two of those companies, each
family counted once by its current version (20 largest shown); buying from
several suppliers is ordinary procurement, not evidence of a relationship.

RiskCluster has a stable UUID; GraphSnapshot and ClusterLineage preserve
membership/evidence history through changes, splits and merges. Feature indexes
avoid production all-pairs comparison, but rebuild inputs still traverse the
catalogue and common contacts can broaden the impact boundary (AUD-013).
Repeat collection without meaningful
changes does not recreate snapshots or explanations. Compatibility graph helpers
remain for existing routes and tests.

AnalysisSnapshot binds deterministic, capped review findings to exact saved
evidence. The public score is a review index, not a probability. Explanation
stores immutable templates or model text. AnalysisState points to the current
result. Jobs use deduplication, exact version binding and latest-request fencing;
late output cannot replace a newer requested result. Personal GraphViewState is
separate from analytical hashes and uses optimistic revision checks. On restore the
workspace reuses saved node positions, but opens graphs of up to 12 nodes fitted
to the stage and refits larger ones when the saved camera shows fewer than half
of the nodes below the legend. Snapshot evidence rows for contracts carry the
public contract number and subject; masked contact values display as "number
hidden" and similar, and amounts in saved prose are formatted only on display.

The optional Qwen model selects and orders prepared English statements using a
closed finding-ID/variant grammar. It cannot supply publishable prose. The server
renders exact company scope, amounts, dates and uncertainty from frozen evidence,
then rechecks the saved document/text at publication and reuse boundaries. One
local repair is allowed within the configured provider budget; streaming transport
does not yet enforce a strict wall-clock deadline (AUD-012).
Failure saves a readable template. Prompt 5.4
and document/template 5.3 supersede free-prose generation for new jobs. Old immutable
texts remain readable with their original provenance; GET never regenerates them.
See AI_GROUNDING.md for the targeted tests and remaining evidence-quality limits.
The model never decides identity, edges or public review scores. Experimental
estimates remain separate. Paid providers require explicit opt-in.

GET only reads saved domain results. Graph refresh and generation run through
explicit staff jobs or authorised background ingestion. Docker starts with
collection and automatic model generation disabled; the native collector helper
has a separately authorised opt-in. Visiting a page or switching language does
not collect or rewrite evidence.

## Access to saved records

DRF's default permission is `IsAuthenticated`; public views opt out with an
explicit `AllowAny`. `SignedInDataMiddleware` sends a guest who opens a data
page (`/app/companies`, `/app/people`, `/app/contracts`, `/app/clusters` and the
legacy pages) to `/app/login?next=<path>`, and the React routes do the same.
`DataThrottle` limits every API read per account (`api_data`) with a smaller
quota for searches (`api_search`) and per client address for guests
(`api_anon`). Sign-in, registration and confirmation have their own quotas;
failed sign-ins are logged with the address and a salted hash of the name.
Every quota, the admin address rule and the security log take the client
address from `client_address`: the direct peer (`REMOTE_ADDR`), or, only when
that peer is in `AUTH_TRUSTED_PROXY_CIDRS`, the address the proxy names in
`X-IZ2-Client-IP`, `X-Real-IP` or the last `X-Forwarded-For` entry. Headers
from any other peer are removed. `/health/live/` answers everyone;
`/health/ready/` (database and broker state) answers only a loopback peer and
404 otherwise.
`page_size` is capped at 100. `apps/api/test_access.py` fails when a new route is
not classified below.

Personal data here means data about a natural person. Company names, BINs and
contracts are business records; an individual entrepreneur's company address
can still be a home address.

| Endpoint (`/api/v1/…`) | Who | Personal data returned |
| --- | --- | --- |
| `session/`, `session/login/`, `session/logout/` | public (logout: signed in) | the caller's own username, email and role |
| `session/register/`, `session/confirm/`, `session/password-reset/`, `session/password-reset/confirm/` | public | the new or reset account's own session; a reset request answers one fixed message |
| `schema/`, `docs/` | signed in (a guest's browser is sent to sign in and back) | none |
| `overview/` | signed in | none: counts only |
| `account/profile/`, `account/password/`, `account/email/confirm/`, `account/sessions/`, `account/sessions/revoke-others/`, `account/views/` | signed in, own account only | own username, email and its confirmation state; session device labels and times (no IPs) |
| `companies/`, `companies/<id>/` | signed in | company addresses; no phone, email or IIN |
| `companies/<id>/contacts/` | staff; every read is logged | company phone and email |
| `people/`, `people/<id>/` | signed in | person names and source-bound roles; no IIN |
| `directorships/`, `ownerships/` | signed in | person names, roles and dates; no IIN |
| `contracts/`, `contracts/<id>/` | signed in | none beyond business records |
| `clusters/`, `clusters/<uuid>/`, `clusters/<uuid>/snapshots/`, `snapshots/<id>/`, `snapshots/<id>/evidence/…` | signed in | person names in saved evidence; for non-staff, contact nodes read "Shared phone" / "Shared email" and no phone or email value is returned |
| `clusters/<uuid>/graph/`, `…/analysis/`, `…/analyses/…`, `…/explanations/…` | signed in | person names; contact values masked for non-staff (saved texts stay unchanged in storage) |
| `clusters/<uuid>/view/` | signed in, own view only | none |
| `review-candidates/` | staff | shared phone and email values |
| `clusters/<uuid>/recalculate/`, `clusters/<uuid>/explanations/` (POST), `jobs/…`, `explanations/<id>/experimental-estimate/` | staff | job status and saved estimates; no new personal data |

Registration takes a username, an email and one password, creates an active
account and signs it in. The account joins the `iz2-pending-email-confirmation`
group until the emailed single-use link (valid three days) is opened; nothing is
blocked meanwhile, the profile only marks the address. Opening a genuine link
again answers "already confirmed" (409); a genuine expired one says so, and a
signed-out visitor can ask `session/confirm/resend/` for a new link from it
(always the same 202 answer). A forged link gets the generic error. Email links
start with `SITE_URL`; messages use the language picked in the interface (English,
Russian or Kazakh), or English and Russian together when none was picked. A taken username or
address gets one combined 400 answer that does not say which, and the owner of a
taken address is told by email; the per-address register quota (5/hour) limits
probing. Created accounts are capped per address (2/day) and per IPv4 /24 or IPv6
/64 network (10/day); the cap is checked before the form is read, so once reached
every registration from there gets the same 429. "Forgot password" answers the same for every address and mails an
active account a link that works once (it is bound to the password hash and last
sign-in) and expires after an hour; using it ends the account's other sessions.
Mail is English or Russian, following the interface language, with text and
HTML parts (`apps/api/mail.py`); a send failure is logged without the address and
never changes the HTTP answer. The Django admin is mounted only at `DJANGO_ADMIN_PATH` and answers only
`ADMIN_ALLOWED_CIDRS`.

## API and interface

`/app/` is the same-origin React workspace; `/api/v1/` is DRF; `/api/v1/docs/`
is the locally bundled English Swagger reference. `/legacy/` and existing
template detail routes remain supported. Vite entry and lazy chunks use the
original Vite hashes, avoiding duplicate React contexts from double hashing.

API projections omit IIN, raw observations and model estimates; see [access to saved records](#access-to-saved-records). Accounts
use Django sessions and CSRF. Users manage their own graph views, username and
password; email is read-only. API sign-in accepts a username or the account email
(case-insensitive, unique by the `api_auth_email_ci` index; usernames cannot
contain "@"); the Django admin accepts the username only. Both failures return one message, an unknown account still runs
the password hasher, and username and email share one per-account attempt
quota. `account/sessions/` lists the account's signed-in sessions (a coarse
device label and times; no IPs, user agents or session keys) and can end all
but the current one. A stale CSRF token (after a sign-in or sign-out in another
tab, such as `/admin/`) returns `403 csrf_failed` with a plain message, never
DRF's header text. The client then fetches a fresh token once and repeats the
request: sign-in, sign-up and sign-out repeat for any session, other writes only
while the session belongs to the same account. A second failure shows "Your
session has expired. Refresh the page and try again." The interface shows only
server messages it knows (and translates); anything else becomes a plain message
for the HTTP status. Only staff can request recalculation/generation.
There is no HTTP collection-start endpoint. Redis shares account quotas across
processes and account operations fail closed when that backend is unavailable.

The accepted interface has EN/RU/KZ presentation, responsive directories, D3 graph
interaction, saved layouts, evidence/history panels and controllable motion.
The group graph stays on D3/SVG (a canvas engine was evaluated and not adopted).
Its decoration (particles on relationships, hover neighbourhood, a one-time
intro) stops with reduced motion or paused motion; graphs above 200 nodes drop
halos, glow filters and the label force. While nothing is selected, the
evidence panel shows the saved summary and explanation of the same graph
snapshot.
The persistent workspace background retains its WebGL star field and shares
`static/js/cosmic-scene.js` and `static/css/cosmic-background.css` with the
standalone API reference. The shared layer owns the moon, constellations and
sparse events; API stars use a lightweight DOM field. Both entry points gate
motion by user preference, reduced motion and document visibility. In the
workspace the sky is a lazy chunk mounted once the page is idle; data saving or
a device with less than 4 GB of memory or 4 cores gets the same scene held
still. Phones and weak devices draw the same star field on one 2D canvas
(StarCanvas) instead of WebGL: still stars once, the twinkling third redrawn in
their own boxes at most 20 times a second with the former CSS keyframes and
timing, and nothing while the tab is hidden or motion is off. framer-motion stays out of the entry bundle: the pages that animate load
it with their own chunks, and the sidebar's animated highlight loads after
idle while the sidebar is on screen (until then, and wherever the sidebar is
hidden, the same surfaces are drawn without motion). On phones (767px and
narrower) the hero animations of Overview and About (heading letters, sphere,
count) start after the first paint, one after another 450 ms apart and each at
an idle moment; a weak device keeps the sphere still until the browser is idle.
Before its turn each shows its at-rest frame. The steps progress line is
measured only once its section nears the viewport, and a fresh load opens at the
top without a scroll call (manual scroll restoration). On phones
(600px and narrower) the header holds the menu, the logo, a search icon and the
account; the search field opens across the row from its icon, and the language
and animation controls sit in the menu. The graph legend folds behind a
"Legend" button there. API modules
receive Django manifest URLs; the API shell does not mount the React workspace.
Original identifiers, source labels and saved explanation language do not change.
Django and Celery use Asia/Qyzylorda; timestamps remain UTC-aware and business
dates follow that local calendar. Native and Linux boundary tests cover this.

## Deployment and operations

One `docker-compose.yml` runs PostgreSQL 17, Redis, a migration gate, web,
ingestion worker, AI worker and beat. Optional profiles add CPU Ollama
(`local-ai`), NVIDIA Ollama (`local-ai-gpu`) and Caddy (`https`). Environment
preparation writes the profile selection and matching settings together. The
CPU/GPU profiles are alternatives. The native Windows collection launcher still
requires its local model to start; Compose ingestion is independent of it.
`Dockerfile` builds the shared image using a
Node stage for React and a Python runtime; Node is absent from the runtime.

The legacy default project/volume names remain compatible. Persistent database,
Redis, model and certificate volumes are separate from images. Backend processes
run as a non-root user with a read-only filesystem, restricted capabilities,
resource/log bounds and health checks. Only Caddy publishes public ports; the
direct web diagnostic port binds to loopback. The proxy validates secure-cookie,
redirect, allowed-origin and single-peer trust configuration before starting.

Backups/restores require quiet writers and an empty restore target. Checksums,
row/schema/sequence manifests are compared; tools do not erase existing data.
Native-to-Linux transfer, HTTP/HTTPS account/view persistence and a synthetic CPU
Qwen task have dated evidence in the [10 October deployment record](archive/2026-10-11/DEPLOYMENT_CHECK.md).
The repeat audit verified fresh empty startup and Redis recovery, but reproduced
transient HTTP 500 after a PostgreSQL restart; see AUD-021. NVIDIA
execution, real-domain certificate issuance, server load and off-host backup
operations still require target-host verification. Current cleanup checks are
recorded in [FINAL_AUDIT.md](FINAL_AUDIT.md); the [previous repository audit](archive/2026-10-11/REPOSITORY_AUDIT.md)
remains a separate dated record.

The user performs Git operations. Public release still depends on unresolved
audit findings and publication policy; packaging is not release approval.
