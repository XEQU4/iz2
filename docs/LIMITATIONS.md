# Data and source limitations

**Checked:** 4 December 2026, Asia/Qyzylorda. Counts are dated observations from
[Data readiness](DATA_READINESS.md#volumes-4-december-2026); recount them instead
of quoting this page as current. These limits bound what the saved data, the graph
and the explanations can support. They are not defects to work around silently.

## No founders or owners

The database holds 0 ownership records; every saved person identity comes from a
director role. Ownership relationships therefore never appear in the graph, and
the "Owner" relationship filter is always empty on real data.

Why: none of the connected sources publishes founders or participants of a legal
entity.

- The goszakup participant card lists the head of the organisation, contacts,
  address, KATO and participant roles. A live check on 4 December 2026 found no
  founder, beneficiary or share section.
- The public Adata company page exposes the director and contacts in its
  structured data; the same check found no founder data on the public page.
  Anything behind an account or tariff is out of scope.
- The KGD services return taxpayer registration and tax arrears, not participants.
- In Kazakhstan, participant data for a legal entity is generally obtained
  through eGov services with a digital signature or through paid aggregators.
  Neither is an authorised source for this project.

Consequences: a director is not an owner, and an unknown owner is not a
confirmed absence of shared ownership. Groups built from directors and shared
contacts can miss ownership links entirely.

## No appointment dates or founder history

**Checked:** 9 December 2026, offline, from saved observations and saved private
copies of public pages; nothing new was collected.

No connected free source gives the date a director was appointed or a history of
directors or founders. On 9 December 2026 every saved directorship (about 5,700)
had no start or end date.

| Source | What it gives | Appointment date / history |
| --- | --- | --- |
| goszakup participant card | Current head: name, IIN, RNN; the card's "last updated" date | No |
| Adata public page | Current director (structured data); a plain founder string without dates | Shown as available only on a paid tariff |
| KGD taxpayer service | The company's own registration start, end and end reason | No |
| goszakup OWS v3 | No head of organisation in the participant card; the register of unscrupulous participants has a `founders` field | No dates; unverified until a token arrives |

Paid Adata tariffs and official extracts from the state register of legal
entities are not used (decided 9 December 2026).

What the interface shows instead, labelled "collection dates, not an appointment
date" with an explanatory tooltip:

- **Observed since:** the first collection that showed the role, or, when
  earlier, the "last updated" date of a goszakup participant card that already
  listed this director (`Directorship.source_updated_on`, the earliest such date).
  The card held the director from that date at the latest; the director may have
  been appointed long before.
- **Observed to:** the latest collection that still showed a current role, or the
  first collection that no longer showed an inactive one. Absence from a later
  card is not a proven legal end date.
- Legal start and end dates appear only when a source gives them; legacy imports
  have no observation window.

Consequences: tenure, overlap between roles and "who directed the company when a
contract was signed" cannot be established from these dates. Observation windows
are bounded by when IZ2 started collecting each company.

## Contract period and coverage

Saved contracts span contract dates from 18 June to 4 December 2026. The head
stream reads the public contract registry newest first; the history stream walks
older pages slowly, and both slow down or stop while the company-profile backlog
is high. Registry
HTML pagination can shift between requests. The data is a bounded sample of
recent contracts, not a national or annual population, and no seasonal or
year-on-year comparison is supported.

## Sample size

On 4 December 2026 the database held about 1,800 companies and 1,200 contracts,
with 19 active relationship groups: the largest has 4 companies, the median 2.
Group-level statements are case descriptions. Shares, rankings or model
comparisons over 19 groups have very wide uncertainty and must state the count.
Large-graph behaviour (AUD-014) has only been exercised on synthetic graphs.

## Source terms

Only the KGD services have been checked for automated access; the terms of the
other sources have not been reviewed. Status per source, as recorded for the thesis:

| Source | Access | Terms for automated collection |
| --- | --- | --- |
| goszakup contract registry, participant registry, register of unscrupulous participants (HTML) | Public pages | unknown (not reviewed) |
| goszakup OWS v3 API | Token issued on request; requested on 4 December 2026, not yet received. A client is prepared and off ([details](DATA_READINESS.md#goszakup-ows-api-prepared-off)) | restricted to the token's terms |
| Adata (pk.adata.kz) | Public company page of a commercial aggregator | **unknown**: not reviewed; treat as restricted for any redistribution |
| KGD taxpayer and tax-debt services | Official API with a portal token; debt needs each company's own token | governed by the KGD service terms; company-specific tokens must not be reused for another company |
| KGD lists of unreliable taxpayers | Official API with the portal token | published for programmatic use; robots.txt disallows nothing and the portal agreement has no clause against automated access (checked 4 December 2026) |

Public accessibility is not permission to republish. Saved raw source values stay
out of Git, exports and the thesis materials.

## Dependence on old.goszakup.gov.kz

The contract registry, the participant registry and the register of unscrupulous
participants are read from `old.goszakup.gov.kz`. On 4 December 2026
`goszakup.gov.kz` answered registry pages with a 301 redirect to the old host, so
it is not an independent fallback. The transport follows one move between the two
hosts on the same path. If the old host is retired without an equivalent page on
the new one, these three sources stop together; the planned replacement is the
OWS v3 API once its token is available. Source failures are recorded as
unavailable results and never as confirmed absence.

## Unchecked is not clean

KGD tax debt is checked only for companies whose own token is configured (5
results so far). KGD lists of unreliable taxpayers (inactive, false enterprise,
invalid registration, bankrupt) are checked only where the portal token is
configured; bankruptcy here is the tax authority's list, not a court register.
Court and enforcement registers are not connected.
A missing check, an unavailable source or an ambiguous registry record
(`supplier_registry_ambiguous`) never establishes a clean finding.

## Deferred until after the first deployment

These are known security and operations gaps, accepted for launch
(9 December 2026):

- **Full enforced CSP.** Only a minimal policy is enforced. The full policy
  runs in report-only mode until the inline scripts and styles of the legacy
  pages and API docs are moved to files. See
  [security review](SECURITY_REVIEW.md#2-production-settings-and-headers).
- **Two-factor admin sign-in.** Not installed. Until then the admin is
  reachable only through an SSH tunnel. See
  [security review](SECURITY_REVIEW.md#6-admin-in-production).
- **Model explanations on the server.** The server has no local model.
  Explanations generated at home reach it only with a full database
  replacement, which also replaces server accounts and saved views. A
  selective import does not exist. See
  [VPS checklist](VPS_CHECKLIST.md#12-explanations-without-a-model-on-the-server).
