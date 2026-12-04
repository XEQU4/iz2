# Data readiness and directory visibility

This document describes the current selection and collection rules. The latest
bounded catalogue counts and unresolved defects belong in
[FINAL_AUDIT.md](FINAL_AUDIT.md), not in a second changing status table. The
[9 October checkpoint](archive/2026-10-11/DATA_READINESS.md) preserves the original
implementation checks and their limits.

## What appears in directories

| Surface | Default selection | What it establishes |
| --- | --- | --- |
| Companies | Source-checked profiles | The displayed name and BIN match accepted registry or Adata profile evidence for that exact company. |
| People | Verified identities with an observed current role | An identifier-confirmed saved identity has a role marked current in the observations. This is not proof of the legal appointment period. |
| Company directorships | Current observed records | Current and historical episodes are presented separately; identity evidence and legal dates remain separate properties. |
| Overview counts | Shared directory scopes | Totals describe the corresponding default listings, rather than every legacy row in the database. |

Company checking requires a selected name fact with a successful supported-source
observation, the same supplier, the exact `company:<BIN>` subject, and matching
normalised BIN and displayed name. This is a provenance rule, not a completeness,
freshness or good-standing certificate. A profile can pass it while other fields
or KGD checks are missing.

Pending/all-company and unverified/historical-person choices remain available.
Filtering precedes pagination. Direct links, contract participants and saved graph
history remain readable. The API's optional `profile_status`, `is_verified` and
`has_current_role` filters do not silently restrict compatibility clients that omit
them. Visibility filters are not access control.

A page reload reads committed data and applies the active filters again. A newly
accepted profile can appear then, subject to its search, ordering and page. GET
never collects a source, rebuilds a graph or generates an explanation. A later
failed source request does not erase the last accepted evidence.

## Names, roles and provenance

The same name can belong to different people or to several source-scoped historical
records. Exact verified identifiers permit identity reuse; names alone create
matching candidates. They do not merge people or connect companies in the graph.
A directory row is a saved identity, not a guarantee of a unique physical person.

Source retrieval time, observed current status and legal start/end dates are
separate. Unknown legal dates stay unknown; supplied intervals use an exclusive
end date. Current graph construction filters currently observed roles by the chosen
date. It does not reconstruct all historical appointments. Legacy observation dates
record migration provenance, not a new external check.

Current adapters collect directorship evidence. Founder markup or a director name
does not establish current ownership; empty ownership presentation is hidden.
Court, bankruptcy and restricted-participant integrations are not implemented.
Company arrears are never assigned to a director or owner.

AUD-006 (fixed 3 December 2026): a newer observation with the same verified
identifier relabels that person; replayed older observations do not revert it, and
unverified namesakes are never merged.

The supplier registry can hold two participant records under one identifier (an
individual entrepreneur and the private person). Since parser 2.5 the single record
with a participant role is used; two active or two role-less records remain
ambiguous (`supplier_registry_ambiguous`, formerly `supplier_search_identity_invalid`).
The live card spells the residency label
"Резиденство", which is now read as well.

A bounded check on 4 December 2026 looked at the 9 identifiers still marked
`supplier_search_identity_invalid` during the overnight collection. All were
individual entrepreneurs with two records. In 7 cases both records had a role;
in 2 cases neither did. Every pair differed in address, phone or email. Choosing
one record would silently select the contact evidence that drives grouping, so
these identifiers deliberately stay ambiguous rather than absent. Registry
searches for the register of unscrupulous participants (`goszakup_rnu`) in the
same session succeeded for all 140 companies, with 7 listed.

A second live check later that day re-read every supplier whose latest result was
still an identity or redirect failure (two passes of 104 and 131 requests at the
background collector's 3-second interval). All 32 `source_http_302` failures date from 8–9 October; 22
had since succeeded, and of the other 11, 9 now read normally and 2 are ambiguous.
No redirect recurred. 25 duplicate pairs were confirmed (21 with two
role-holding records, 4 with none). Their name, address, contacts and registration
date differ and the contract party page does not link to a registry record, so no
exact binding exists: they stay ambiguous. Two changes follow from this:

- An ambiguous registry is a stable invalid result. It is retried after the
  refresh period (`BACKGROUND_REFRESH_DAYS`) or a new parser version, not every
  `BACKGROUND_RETRY_SECONDS`; each retry cost a search plus every card.
- `goszakup.gov.kz` currently answers registry pages with 301 to
  `old.goszakup.gov.kz`, so the new host is not an independent fallback. The
  transport follows one such host move between the two goszakup hosts on the same
  path, repeating the original query; any other redirect stays a failure.

## Collection and freshness

Parsers fetch and normalise; ingestion services own persistence and orchestration.
The collector has independent bounded contract, company-profile, KGD-registration
and KGD-debt stages. It rotates stages, limits HTTP attempts, reserves capacity for
previously attempted companies, observes source-specific due times and stops a
host on challenges, denial or repeated transport failures. Successful observations
from older parser versions become eligible for refresh; failed attempts still
respect their retry delay.

Contracts use separate head, archive-history and repair streams. Unfinished page
slices and retry rows preserve progress across restarts. Registry HTML pagination
can change between requests, so repeated reconciliation is necessary and does not
prove national completeness. Discovery slows as the profile-attempt backlog
grows (`BACKGROUND_ENRICHMENT_HIGH_WATER`, called H here): below H/2 contract slices
are full (25); between H/2 and H they shrink linearly to 5; at 2H discovery stops.
While the backlog is above H/2, the supplier-registry and Adata stages take the
request budget contracts no longer use (45 and 30 instead of 30 and 20 requests,
twice the company batch, capped at 50) and give three quarters of each batch to
companies never attempted, one quarter to refreshes and retries. The cycle's total
request cap and the 3-second per-host interval are unchanged. An attempted profile
is not necessarily a successfully checked one.

Accepted changes feed saved graph/analysis/template versions through the collection
service. Repeated unchanged evidence does not create new graph versions. Optional
model jobs are separate and deduplicated. New Docker environments leave collection
and automatic model jobs disabled; enabling them is an explicit operational step
in [DEPLOY.md](../DEPLOY.md#collection-and-qwen).

Open audit items remain relevant to operations: the older manual contract-import
path cannot repair some quarantined rows (AUD-005); an expired worker can alter a
replacement run's status (AUD-007); profile/KGD stage record counters under-report
work (AUD-008). These limits are not resolved by the newer crawler's passing fixture
tests. Use source/run outcomes alongside stage counters until those fixes pass
independent recovery tests.

## Volumes, 4 December 2026

Read-only aggregate counts at 11:03 Asia/Qyzylorda, taken while an authorised
collection session was running (numbers grow during it):

| Measure | Value |
| --- | --- |
| Companies | 1,816 |
| Contracts | 1,227, contract dates 18 June – 4 December 2026 |
| Person identities | 2,062, all from director roles; 0 ownership records |
| Relationship groups | 19 active (largest 4 companies, median 2), 40 in total; 102 graph snapshots |
| Ingestion runs | 3,276 succeeded, 254 partial, 4 failed, 1 left `running` by an interrupted session |

| Source | Observations | Successful |
| --- | --- | --- |
| goszakup contracts | 2,185 | 100% |
| goszakup supplier profiles | 1,155 | 85% |
| Adata profiles | 1,207 | 93% |
| goszakup RNU register | 722 | 100% |
| KGD taxpayer registration | 445 | 96% |
| KGD tax debt | 5 | 100% (needs each company's own token) |

The leading failure codes were `supplier_search_identity_invalid` (87) and
`source_http_302` on supplier profiles, and `source_request_failed` on Adata.
What these volumes cannot support is summarised in [Limitations](LIMITATIONS.md).
These are dated observations: recount with read-only aggregate queries and
`collect_background --status` instead of reusing them as current figures.

### Source health in the status report

`collect_background --status` includes `source_health`: for each source and for
the last 24 hours and 7 days, fresh (uncached) observations by result status, the
success/invalid/unavailable shares and the three most frequent error codes.
Attempts stopped by the cycle's own request budget or an already open host
circuit are counted as `deferred` and left out of the share denominator, because
no request reached the source. With at least 20 attempted results, an invalid
share of 20% or more is flagged `invalid_share_high` (usually a changed page
layout) and an unavailable share of 50% or more `unavailable_share_high` (a
failing host). An empty window has null shares, not zero.

## KGD states

| State | Meaning |
| --- | --- |
| Registration success | The source returned the requested identifier and supported subject type. It says nothing about arrears. |
| Debt success with zero amounts | The separate debt service returned a complete, validated zero result for that company and its reporting dates. |
| Debt success with positive amounts | Saved company-level arrears for the returned dates; not a finding about a person or coordinated bidding. |
| Not checked | No usable check was requested/saved, or prerequisites were not met. The result is unknown. |
| Unavailable or invalid | A source/response problem prevented a confirmed result. This does not mean absence of debt. |
| Retained success after failure | The earlier result remains visible with its original date and the later failed-attempt status. |

### Lists of unreliable taxpayers

The `kgd_status_lists` stage asks the official KGD "Search for unreliable
taxpayers" API service (`portal.kgd.gov.kz`, portal token, POST JSON) by exact
identifier. It keeps only five list categories: inactive taxpayer, false
enterprise, registration declared invalid, re-registration declared invalid and
bankrupt, each with its report date and act number/date. Names, director
identifiers and the tax-arrears lists in the same answer are dropped; arrears stay
with the company-specific debt service. A successful empty answer is a confirmed
absence at that check. Another identifier, a broken shape or a source failure is
invalid or unavailable, never clean. Without `ENABLE_KGD_CHECKS`,
`ENABLE_SCHEDULED_KGD` and a valid `KGD_PORTAL_TOKEN` the stage is disabled and
sends nothing. It uses the KGD request budget and pacing, and its freshness is
measured against its own parser version. While the profile backlog drains it
spends at most 10 requests per cycle: on its first live cycles a 20-request share
pushed the contract stages past the 120-request cycle cap.

Terms check, 4 December 2026: `kgd.gov.kz/robots.txt` disallows nothing; the
portal's user agreement is a privacy policy with no clause on automated access;
the service is published as a programmatic API with an issued token. A probe of
40 companies found 39 not listed and one with tax-overdue categories only, which
this check ignores.

Registration and debt have separate clocks and retained successes. Debt requests
require a configured credential for the exact company and supported legal-entity
scope. Entrepreneur registration is supported where explicitly confirmed; current
entrepreneur debt scope remains unverified. A registration token does not authorise
every company's debt check. Fresh retrieval alone also does not establish that the
source's underlying record is complete or current.

## goszakup OWS API (prepared, off)

[ows.py](../apps/ingestion/parsers/ows.py) is a client for the goszakup OWS API.
It is off by default. Without `GOSZAKUP_USE_OWS=true` and a valid
`GOSZAKUP_API_TOKEN`, nothing changes: the HTML parsers read every source and no
request goes to `ows.goszakup.gov.kz`. The older `GOSZAKUP_TOKEN` variable is
unused.

When enabled, OWS replaces two HTML reads:

- the register of unscrupulous participants (`goszakup_rnu`): `GET /rnu/{biin}`.
  Only the documented 404 body "Поставщик не найден в реестре" is a clean result;
  any other 404 is a source failure. Entries whose `end_date` has passed are not
  current listings. The saved fields are the same as from the HTML register, and the
  source URL is the OWS path;
- the contract party page: `GET /contract/{id}`. The contract number must match
  the registry row, or the record goes to the retry queue.

The participant card stays on HTML even when OWS is on: `/subject/biin/{biin}`
has no head of organisation, and the director's name and identifier build person
links. The contract stream still pages the HTML registry; `contracts_page`
(cursor `search_after`) is ready for a later cursor-based crawl. The token is sent
only in the `Authorization` header and only to `ows.goszakup.gov.kz`.

Shapes follow the public help page (<https://ows.goszakup.gov.kz/help>): list
endpoints return `total`, `limit`, `next_page` and `items`. On 4 December 2026
the v3 documentation pages answered 403, so the `/v3` base path
(`GOSZAKUP_OWS_BASE_URL`) is an assumption. Tests use fixtures shaped like the
help page examples, with synthetic identifiers, and send no requests.

To enable once the token arrives, put it in the private `.env` only:

```dotenv
GOSZAKUP_USE_OWS=true
GOSZAKUP_API_TOKEN=<token from the Ministry of Finance>
GOSZAKUP_OWS_BASE_URL=https://ows.goszakup.gov.kz/v3
```

What to check on the first live run, with one company whose register status is
known:

1. `GET {base}/rnu/{known listed BIN}` returns entries, and an unlisted BIN returns
   the documented 404 body. If every call fails with `ows_not_found_unrecognised`
   or `source_http_404`, the base path is wrong: try `https://ows.goszakup.gov.kz`
   without `/v3`.
2. The register result for a listed company matches the HTML register (same
   decisions and inclusion dates). Compare before relying on OWS alone.
3. `GET {base}/contract/{id}` for a contract already saved from HTML returns the
   same contract number and parties. A run of `contract_party_identifier_invalid`
   rejections means the identifiers differ: switch OWS off.
4. `collect_background --status`: watch `goszakup_rnu` shares and the
   `source_http_401`/`403` codes. A 401 or 403 pauses the host as usual.
5. Keep the background pacing: OWS shares the transport, its 3-second interval
   and request budgets. No stated rate limit was found.

## How to assess readiness

`audit_data_quality` reads saved coverage, identity/role consistency, provenance and
safe configuration counts. `ingestion_status` reads saved stage outcomes, backlog,
retry counts and due times. Neither command contacts sources or starts collection.
Actual procedures and commands belong in [DEPLOY.md](../DEPLOY.md).

Before relying on unattended collection, check source-specific attempted,
accepted and fresh denominators; explain unsupported/missing fields; and rehearse
bounded head/history/repair interruption and restart. Source permission and KGD
entitlement need separate confirmation. A completed synthetic cycle, a healthy
worker or a hidden pending row is not evidence of complete coverage.

A reviewed, frozen subset can support a local demonstration with these limits
visible. Pilot/public readiness also requires the remaining
[audit acceptance criteria](FINAL_AUDIT.md) and publication policy. Preserve
original observations, history and failed attempts while improving coverage.
