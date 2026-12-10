# Current status and remaining work

Reviewed 11 October 2026 against commit `2bafde3` and the bounded repeat-audit
changes. The [current audit](FINAL_AUDIT.md) is the evidence register. Earlier
phase results are [archived](archive/2026-10-11/README.md); they describe their
checkpoints and do not certify today's release.

## What exists

IZ2 supports source-backed company/person directories, saved contracts,
relationship groups, immutable graph/analysis histories, deterministic review
priority, prepared-statement AI explanations, accounts and personal layouts.
The React workspace has EN/RU presentation; Swagger stays English. One Compose
file provides template, optional CPU/GPU model and HTTPS profiles.
Empty installation and source collection are separate operations.

The user accepted the explanation presentation and EN/RU interface, then requested
the current graphite direction. These are product decisions, not an independent
usability study or public-release approval. Documentation and bounded cleanup are
the current task; no new live collection or working-result regeneration is authorised.

## Readiness

| Use | Current boundary |
| --- | --- |
| Thesis demonstration | Suitable for a rehearsed, supervised relationship-evidence MVP. Explain source gaps and use saved facts/templates or reviewed grounded texts. |
| Local development/review | Usable with backups and source dates; unresolved recovery/name/status issues still matter during collection. |
| Unattended pilot/public service | Not ready: dependency, collection recovery, operational and publication gates remain. Docker startup alone does not close them. |
| Validated coordinated-bidding detector | Not implemented or evaluated. Complete bids/participants/outcomes, labels, baselines and independent evaluation are missing. |

The thesis title includes dynamic graphs, OSINT and machine learning. Current
dynamic behaviour is versioned evidence and group lineage. Qwen is a pretrained
model for selecting prepared statements. Neither is a trained temporal-graph
detector or evidence of measured bidding-detection accuracy.

## Next tasks in order

These are separate tasks, not actions started by this audit.

1. **Patch dependencies (AUD-010).** Resolve compatible frozen locks, triage current
   vendor advisories, run PostgreSQL/API/AI/frontend/image checks. Acceptance:
   applicable header/admin/provider issues have tested remediation; no untriaged
   relevant advisory remains before public exposure.
2. **Close collection correctness gaps (AUD-005–008).** Make rejected contracts
   repairable, define corrected verified-name policy, fence final run status and
   fix attempted/accepted counters. Acceptance: isolated PostgreSQL interruption,
   replacement-worker, name/conflict and counter checks preserve old evidence.
   Verify a current restore before algorithm changes.
3. **Fix restart and page-load recovery (AUD-021/022).** Capture the PostgreSQL
   restart exception and correct connection handling; add a recoverable state for
   failed lazy page downloads. Acceptance: repeated multi-worker restart checks
   produce no post-recovery 500, and a failed chunk offers useful reload/navigation
   without a loop or lost account/view state.
4. **Finish AI runtime provenance (AUD-012/015).** Enforce deadlines through slow
   headers/body/repair and capture resolved model digest/runtime. Acceptance:
   bounded cancellation, no late publication, digest-aware provenance/cache policy
   and safe fallback accounting. Review old prose separately.
5. **Automate release checks and operations (AUD-016/017).** Add clean CI using
   checked-in gates; bound native stdout logs and separate native collection from
   model availability. Acceptance: failure propagation, retained diagnostics,
   collection without a model and bounded disk growth.
6. **Demonstrate bounded convergence (AUD-009).** After explicit source permission,
   freeze scope and request budget; reconcile head/history/repair, restart recovery
   and source freshness. Acceptance: denominators and reasons for every gap,
   no lost rejected row and supported entitlement only. National completeness needs
   an authoritative reconciliation target.
7. **Improve large-graph and missing-record UX (AUD-013/014/020).** Measure a chosen
   workload before narrowing impact or moving layout work. Acceptance: documented
   latency/memory/readability budgets, stable histories, useful 404 navigation,
   keyboard/mobile saved-view checks.
8. **Prepare defence and target-host pilot.** Freeze a labelled demo and its actual
   research contribution, rehearse recovery, review public fields/source terms,
   then verify TLS/proxy/cookies, monitoring, resource bounds and off-host restore.
   Public rollout is a separate decision with a named operator and host.
9. **Load main contracts for amendments saved alone (P1, agreed 8 Dec 2026;
   implemented 9 Dec 2026 as the `main_contracts` stage, loading in background).**
   Many saved amendments have no main-contract record (551 on 8 Dec, of which 276
   already name the main contract's registry number after enrichment). Read the
   main contract's card by that number, with the existing pauses, budgets and
   resume; the card parser needs amount, date, supplier and customer for it.
   Acceptance: the main record joins its family without changing family totals
   (the latest version already carries the full amount), its supplier matches the
   amendment's, and failures are kept per record. Roughly 550–1100 extra requests.

## After the first deployment

Accepted on 10 December 2026 as post-launch work, not release blockers:

- **sqlparse 0.6.0.** Its advisories do not reach request input (Django tooling
  only; see [security review](SECURITY_REVIEW.md#5-dependencies-triage-approved-upgrades)).
  Update it with the next dependency pass and rerun the full gate.
- **Phone performance (AUD-025).** Lighthouse phone emulation scored 70 (home)
  and 77 (group page), with total blocking time 650–770 ms, mostly from the
  vendor chunk. Split the vendor chunk and load the Russian and Kazakh catalogues
  per language. This changes chunk hashes. Acceptance: phone performance of at
  least 90 on both pages, the same look, and the desktop scores unchanged.
- The full enforced CSP and two-factor admin sign-in stay as listed in
  [limitations](LIMITATIONS.md#deferred-until-after-the-first-deployment).

## Deferred research and sources

Court, bankruptcy, restricted-participant and complete ownership-history sources
remain separate integrations. Legacy flags are not verified findings. Behavioural
detection needs tender participants, bids, lots and outcomes plus a predeclared
evaluation. The [5 October article checkpoint](../ARTICLE_CONTEXT.md) contains a
proposed study, not results or current catalogue counts. No expansion of source
access, paid services, automatic model scoring or Phase 8 is implied.
