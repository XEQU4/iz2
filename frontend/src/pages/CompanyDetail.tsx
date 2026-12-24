import { ArrowLeftIcon, ArrowUpRightIcon, GlobeIcon } from "lucide-react";
import { useI18n } from "../i18n";
import { useId, useState, type ReactNode } from "react";
import { Link, useParams, useSearchParams } from "react-router-dom";
import { useApi, formatDate, formatMoney, safeHttpUrl } from "../lib/api";
import { formatCompactMoney, formatCount } from "../lib/utils";
import {
  companyNameParts,
  shortRegion,
  titleCase,
  legalFormLabel,
  METHOD_LABELS,
  procurementMethod,
} from "../lib/names";
import type {
  CompanyContacts,
  CompanyDetail as CompanyRecord,
  Contract,
  Directorship,
  FieldEvidence,
  Ownership,
  KgdSummary,
  Paginated,
  RegisterCheck as RegisterRecord,
  StatusListCheck as StatusListRecord,
} from "../lib/types";
import {
  CompanyRoles,
  EntityPagination,
  EntityState,
  validPage,
} from "./Companies";
import { Dropdown } from "../components/forms/Dropdown";
import {
  InfoTip,
  Monogram,
  Reveal,
  usePreview,
} from "../components/design/DirectoryKit";
import { RelatedGroups, sourceName } from "./EntityEvidence";
import { useSession } from "../components/Session";
import { ObservedWindow } from "../components/ObservedWindow";
import {
  EmptyLine,
  KeyFigure,
  ProfileNote,
  ProfileSection,
  PageParts,
} from "./ProfileKit";

const missing = "Not recorded";

/**
 * Badge tone for a saved check: green for a clean successful result, red only
 * for a real finding, amber for a retained older result, and neutral grey
 * when nothing usable was checked.
 */
export function checkTone(
  status: string,
  options: { stale?: boolean } = {},
): string {
  if (status === "listed") return "dir-badge dir-badge--danger";
  if (status === "not_listed") return "dir-badge dir-badge--success";
  if (status === "success")
    return options.stale
      ? "dir-badge dir-badge--caution"
      : "dir-badge dir-badge--success";
  return "dir-badge dir-badge--neutral";
}

/** The source printed 1970-01-01 for an empty date; it is not a real date. */
export function realDate(value: string | null | undefined): string | null {
  return value && !value.startsWith("1970-01-01") ? value : null;
}

export function ExternalSource({
  url,
  children,
  title,
}: {
  url: string | null | undefined;
  children?: ReactNode;
  title?: string;
}) {
  const { t } = useI18n();
  const safe = safeHttpUrl(url);
  return safe ? (
    <a
      className="entity-inline-link"
      href={safe}
      target="_blank"
      rel="noopener noreferrer"
      title={title}
    >
      {children ?? t("Open source")}
      <ArrowUpRightIcon aria-hidden="true" />
    </a>
  ) : null;
}

const isArrears = (check: KgdSummary) =>
  check.source.includes("arrears") || check.source.includes("debt");

function KgdCheck({ check }: { check: KgdSummary }) {
  const { t } = useI18n();
  const arrears = isArrears(check);
  const result = check.last_successful;
  const labels = {
    success: result?.stale ? t("Past result retained") : t("Successful check"),
    not_found: t("No record returned"),
    unavailable: t("Source unavailable"),
    invalid: t("Unusable result"),
    not_checked: t("Not checked"),
  };
  return (
    <div className="entity-kgd-check">
      <div className="entity-kgd-top">
        <h3>
          {arrears ? t("Company tax arrears") : t("Taxpayer registration")}
        </h3>
        <span className={checkTone(check.status, { stale: result?.stale })}>
          {labels[check.status]}
        </span>
      </div>
      <p className="entity-check-purpose">
        {arrears
          ? t("Amounts returned by the separate tax-debt service.")
          : t(
              "Taxpayer identity and registration details. This check does not establish the absence of debt.",
            )}
      </p>
      {result ? (
        <>
          {arrears && result.total_arrears !== undefined ? (
            <p
              className={`entity-kgd-amount${Number(result.total_arrears) > 0 ? " is-finding" : ""}`}
            >
              {formatMoney(result.total_arrears, "").trim()} <small>KZT</small>{" "}
              <span className="muted">
                {t("Total in the last successful check")}
              </span>
            </p>
          ) : (
            <p>
              {result.taxpayer_name || t("Saved registration result")}
              {result.taxpayer_type && (
                <span className="entity-subline">
                  {t("Entity type:")} {result.taxpayer_type}
                </span>
              )}
            </p>
          )}
          <div className="entity-kgd-meta">
            <span>
              {t("Retrieved")} {formatDate(result.observed_at)}
            </span>
            {result.reporting_dates?.length ? (
              <span>
                {t("Reporting dates:")}{" "}
                {result.reporting_dates
                  .map((date) => formatDate(date))
                  .join(", ")}
              </span>
            ) : (
              arrears && <span>{t("Source reporting date not available")}</span>
            )}
            {!arrears && (
              <span>
                {t("Registration:")}{" "}
                {realDate(result.registration_begin)
                  ? formatDate(result.registration_begin)
                  : t("start unknown")}
                {realDate(result.registration_end)
                  ? t(" to {date}", {
                      date: formatDate(result.registration_end),
                    })
                  : t(" · end not recorded")}
              </span>
            )}
          </div>
          {result.stale && (
            <p className="muted">
              {t(
                "This retained result does not establish the company’s current status.",
              )}
            </p>
          )}
          {check.status !== "success" && (
            <p className="muted">
              {t(
                "The latest attempt did not produce a usable result. The earlier successful check is retained above.",
              )}
            </p>
          )}
        </>
      ) : (
        <p className="muted">
          {check.status === "not_checked"
            ? t("No check is saved for this company.")
            : check.status === "not_found"
              ? t("The source did not return a matching taxpayer record.")
              : t("No identity-validated successful result is available.")}{" "}
          {arrears && t("Current arrears remain unknown.")}
        </p>
      )}
      <div className="entity-kgd-meta">
        {check.latest_observed_at && (
          <span>
            {t("Latest attempt:")} {formatDate(check.latest_observed_at)}
          </span>
        )}
        <ExternalSource url={check.source_url}>
          {t("KGD source")}
        </ExternalSource>
      </div>
    </div>
  );
}

function RegisterCheck({ check }: { check: RegisterRecord }) {
  const { t } = useI18n();
  const labels = {
    listed: t("Listed in the register"),
    not_listed: t("Not listed at the check"),
    unavailable: t("Source unavailable"),
    invalid: t("Unusable result"),
    not_checked: t("Not checked"),
  };
  const retained =
    check.checked_on !== null && check.latest_attempt_status !== "success";
  return (
    <div className="entity-kgd-check" data-register-status={check.status}>
      <div className="entity-kgd-top">
        <h3>{t("Register of unscrupulous participants")}</h3>
        <span className={checkTone(check.status)}>{labels[check.status]}</span>
      </div>
      <p className="entity-check-purpose">
        {t(
          "Goszakup register of participants excluded after a customer complaint and a court or authority decision. A listing concerns the company, not its owners.",
        )}
      </p>
      {check.status === "listed" && (
        <ul className="entity-register-entries">
          {check.entries.map((entry, index) => (
            <li key={`${entry.decision_number}-${index}`}>
              <strong>
                {t("Included")}{" "}
                {entry.included_at
                  ? formatDate(entry.included_at)
                  : t("date unknown")}
              </strong>
              <span className="entity-subline">
                {t("Customer:")} {entry.customer_name || t(missing)}
              </span>
              <span className="entity-subline">
                {t("Decision:")} {entry.decision_number || t(missing)}
                {entry.decision_date
                  ? ` · ${formatDate(entry.decision_date)}`
                  : ""}
              </span>
            </li>
          ))}
        </ul>
      )}
      {check.status === "not_listed" && (
        <p>{t("The register search returned no entry for this company.")}</p>
      )}
      {(check.status === "not_checked" ||
        check.status === "unavailable" ||
        check.status === "invalid") && (
        <p className="muted">
          {t(
            "No successful register search is saved. The company is not confirmed absent from the register.",
          )}
        </p>
      )}
      {retained && (
        <p className="muted">
          {t(
            "The latest attempt did not produce a usable result. The earlier successful check is retained above.",
          )}
        </p>
      )}
      <div className="entity-kgd-meta">
        {check.checked_on && (
          <span>
            {t("Searched")} {formatDate(check.checked_on)}
          </span>
        )}
        <ExternalSource url={check.source_url}>
          {t("Goszakup register")}
        </ExternalSource>
      </div>
    </div>
  );
}

function StatusListCheck({ check }: { check: StatusListRecord }) {
  const { t } = useI18n();
  const labels = {
    listed: t("On a KGD list"),
    not_listed: t("Not listed at the check"),
    unavailable: t("Source unavailable"),
    invalid: t("Unusable result"),
    not_checked: t("Not checked"),
  };
  const categories = {
    false_enterprise: t("False enterprise"),
    registration_invalid: t("Registration declared invalid"),
    reregistration_invalid: t("Re-registration declared invalid"),
    inactive: t("Inactive taxpayer"),
    bankrupt: t("Bankrupt"),
  };
  const retained =
    check.checked_on !== null && check.latest_attempt_status !== "success";
  return (
    <div className="entity-kgd-check" data-status-list-status={check.status}>
      <div className="entity-kgd-top">
        <h3>{t("KGD lists of unreliable taxpayers")}</h3>
        <span className={checkTone(check.status)}>{labels[check.status]}</span>
      </div>
      <p className="entity-check-purpose">
        {t(
          "Tax authority lists of inactive taxpayers, false enterprises, invalid registrations and bankrupts. An entry concerns the company, not its director or owners; bankruptcy is insolvency, not misconduct.",
        )}
      </p>
      {check.status === "listed" && (
        <ul className="entity-register-entries">
          {check.entries.map((entry, index) => (
            <li key={`${entry.category}-${entry.act_number}-${index}`}>
              <strong>{categories[entry.category]}</strong>
              {entry.report_date && (
                <span className="entity-subline">
                  {t("Reported")} {formatDate(entry.report_date)}
                </span>
              )}
              {(entry.act_number || entry.act_date) && (
                <span className="entity-subline">
                  {t("Act:")} {entry.act_number || t(missing)}
                  {entry.act_date ? ` · ${formatDate(entry.act_date)}` : ""}
                </span>
              )}
            </li>
          ))}
        </ul>
      )}
      {check.status === "not_listed" && (
        <p>{t("The KGD search returned no list entry for this company.")}</p>
      )}
      {(check.status === "not_checked" ||
        check.status === "unavailable" ||
        check.status === "invalid") && (
        <p className="muted">
          {t(
            "No successful KGD list search is saved. The company is not confirmed absent from these lists.",
          )}
        </p>
      )}
      {retained && (
        <p className="muted">
          {t(
            "The latest attempt did not produce a usable result. The earlier successful check is retained above.",
          )}
        </p>
      )}
      <div className="entity-kgd-meta">
        {check.checked_on && (
          <span>
            {t("Searched")} {formatDate(check.checked_on)}
          </span>
        )}
        <ExternalSource url={check.source_url}>
          {t("KGD source")}
        </ExternalSource>
      </div>
    </div>
  );
}

type Tone = "neutral" | "success" | "caution" | "danger";

interface CheckChip {
  key: string;
  name: string;
  state: string;
  tone: Tone;
  tip: string;
  detail: ReactNode;
}

const UNKNOWN_STATES = {
  not_checked: "Not checked",
  unavailable: "Source unavailable",
  invalid: "Unusable result",
  not_found: "No record returned",
} as const;

/** Register and KGD list searches share one colour rule. */
function listChip(
  check: RegisterRecord | StatusListRecord,
  t: (message: string) => string,
): Pick<CheckChip, "state" | "tone"> {
  const retained =
    check.checked_on !== null && check.latest_attempt_status !== "success";
  if (check.status === "listed")
    return {
      state: retained ? t("Listed · older check") : t("Listed"),
      tone: "danger",
    };
  if (check.status === "not_listed")
    return retained
      ? { state: t("Not listed · older check"), tone: "caution" }
      : { state: t("Not listed"), tone: "success" };
  return { state: t(UNKNOWN_STATES[check.status]), tone: "neutral" };
}

function kgdChip(
  check: KgdSummary,
  t: (message: string, values?: Record<string, string>) => string,
): Pick<CheckChip, "state" | "tone"> {
  const result = check.last_successful;
  const older = !!result && (result.stale || check.status !== "success");
  if (isArrears(check) && result?.total_arrears !== undefined) {
    if (Number(result.total_arrears) > 0)
      return older
        ? { state: t("Arrears in an older check"), tone: "caution" }
        : {
            state: t("Arrears {amount} ₸", {
              amount: formatCompactMoney(result.total_arrears),
            }),
            tone: "danger",
          };
    return older
      ? { state: t("No arrears · older check"), tone: "caution" }
      : { state: t("No arrears"), tone: "success" };
  }
  if (result)
    return older
      ? { state: t("Record found · older check"), tone: "caution" }
      : { state: t("Record found"), tone: "success" };
  return {
    state: t(UNKNOWN_STATES[check.status as keyof typeof UNKNOWN_STATES]),
    tone: "neutral",
  };
}

/** The saved checks as name, state and tone; the side panel lists them. */
export function companyCheckStates(
  company: CompanyRecord,
  t: (message: string, values?: Record<string, string>) => string,
): { name: string; state: string; tone: Tone }[] {
  const kgd = company.kgd_checks ?? [];
  const taxpayer = kgd.find((check) => !isArrears(check));
  const arrears = kgd.find(isArrears);
  return [
    company.register_check && {
      name: t("RNU register"),
      ...listChip(company.register_check, t),
    },
    taxpayer && { name: t("KGD registration"), ...kgdChip(taxpayer, t) },
    company.status_list_check && {
      name: t("KGD lists"),
      ...listChip(company.status_list_check, t),
    },
    arrears && { name: t("Tax arrears"), ...kgdChip(arrears, t) },
  ].filter((check) => !!check);
}

/** All saved checks as one row of status chips; each opens its details. */
function CompanyChecks({ company }: { company: CompanyRecord }) {
  const { t } = useI18n();
  const base = useId();
  const preview = usePreview<string>(company.id);
  const unknown = t(
    "Without a successful check the result is unknown, not clean.",
  );
  const chips: CheckChip[] = [];
  if (company.register_check)
    chips.push({
      key: "register",
      name: t("RNU register"),
      ...listChip(company.register_check, t),
      tip: t(
        "Goszakup register of unscrupulous participants. A listing concerns the company, not its owners.",
      ),
      detail: <RegisterCheck check={company.register_check} />,
    });
  const taxpayer = company.kgd_checks.find((check) => !isArrears(check));
  if (taxpayer)
    chips.push({
      key: "kgd-registration",
      name: t("KGD registration"),
      ...kgdChip(taxpayer, t),
      tip: t(
        "Taxpayer identity and registration details. This check does not establish the absence of debt.",
      ),
      detail: <KgdCheck check={taxpayer} />,
    });
  if (company.status_list_check)
    chips.push({
      key: "kgd-lists",
      name: t("KGD lists"),
      ...listChip(company.status_list_check, t),
      tip: t(
        "Lists of inactive taxpayers, false enterprises, invalid registrations and bankrupts. Bankruptcy is insolvency, not misconduct.",
      ),
      detail: <StatusListCheck check={company.status_list_check} />,
    });
  const arrears = company.kgd_checks.find(isArrears);
  if (arrears)
    chips.push({
      key: "arrears",
      name: t("Tax arrears"),
      ...kgdChip(arrears, t),
      tip: t(
        "The separate KGD tax-debt service. Company debt belongs to the company, not to its directors or owners.",
      ),
      detail: <KgdCheck check={arrears} />,
    });
  return (
    <section
      className="profile-checks"
      id="checks"
      aria-label={t("Saved checks")}
    >
      <div className="profile-checks-head">
        <h2>{t("Checks")}</h2>
        <InfoTip
          label={t("How to read the check colours")}
          text={
            <span className="profile-legend">
              <span data-tone="neutral">
                {t(
                  "Grey: not checked or unavailable. This is not a clean result.",
                )}
              </span>
              <span data-tone="success">
                {t("Green: checked, nothing found.")}
              </span>
              <span data-tone="caution">
                {t("Amber: an older result is retained.")}
              </span>
              <span data-tone="danger">{t("Red: a saved finding.")}</span>
            </span>
          }
        />
      </div>
      {chips.length ? (
        <div className="profile-check-row">
          {chips.map((chip) => {
            const open = preview.isOpen(chip.key);
            return (
              <span className="profile-check-wrap" key={chip.key}>
                <button
                  type="button"
                  className="profile-check"
                  data-tone={chip.tone}
                  aria-expanded={open}
                  aria-controls={`${base}-${chip.key}`}
                  aria-describedby={`${base}-${chip.key}-tip`}
                  onClick={() => preview.toggle(chip.key)}
                >
                  <span className="profile-check-dot" aria-hidden="true" />
                  <span className="profile-check-name">{chip.name}</span>
                  <span className="profile-check-state">{chip.state}</span>
                </button>
                <span
                  role="tooltip"
                  id={`${base}-${chip.key}-tip`}
                  className="profile-check-tip"
                >
                  {chip.tip}
                  {chip.tone === "neutral" ? ` ${unknown}` : ""}
                </span>
              </span>
            );
          })}
        </div>
      ) : (
        <EmptyLine>
          {t(
            "No KGD check is saved. Current tax arrears and registration status remain unknown.",
          )}
        </EmptyLine>
      )}
      {chips.map(
        (chip) =>
          preview.isMounted(chip.key) && (
            <Reveal
              key={chip.key}
              id={`${base}-${chip.key}`}
              open={preview.isOpen(chip.key)}
              onClosed={() => preview.closed(chip.key)}
            >
              <div className="profile-check-detail">{chip.detail}</div>
            </Reveal>
          ),
      )}
    </section>
  );
}

const sourceDay = (value: string | null) => (value ? value.slice(0, 10) : "");

/**
 * Company facts as a two-column list. Fields that share a source and a
 * retrieval day form one group, so the source is stated once.
 */
function CompanyFacts({ company }: { company: CompanyRecord }) {
  // Phone and email are staff-only (each read is logged by the server).
  const staff = useSession().user.role === "staff";
  const contacts = useApi<CompanyContacts>(
    staff ? `companies/${company.id}/contacts/` : null,
  );
  const { t } = useI18n();
  const evidence = (field: string) =>
    company.field_evidence?.find((item) => item.field === field);
  const registration = realDate(company.registration_date);
  const rows: [string, string, string | null][] = [
    ["name", t("Registered name"), company.name || null],
    [
      "registration_date",
      t("Registration date"),
      registration ? formatDate(registration) : null,
    ],
    ["company_status", t("Company status"), company.company_status || null],
    ["region", t("Region"), company.region || null],
    ["city", t("City"), company.city || null],
    ["address", t("Address"), company.address || null],
    ["oked", t("OKED"), company.oked || null],
    ...(staff
      ? ([
          ["phone", t("Phone"), contacts.data?.phone || null],
          ["email", t("Email"), contacts.data?.email || null],
        ] satisfies [string, string, string | null][])
      : []),
    ["company_size", t("Company size"), company.company_size || null],
    ["economic_sector", t("Economic sector"), company.economic_sector || null],
  ];
  const groups = new Map<
    string,
    { evidence?: FieldEvidence; rows: [string, string, string | null][] }
  >();
  for (const row of rows) {
    // An empty registration date is stated, not hidden: it is a key fact.
    if (row[2] === null && row[0] !== "registration_date") continue;
    const item = evidence(row[0]);
    const key =
      row[2] === null
        ? "empty"
        : item?.status === "source_backed"
          ? `${item.source}|${sourceDay(item.observed_at)}|${item.url ?? ""}`
          : item?.status === "legacy"
            ? "legacy"
            : "unconfirmed";
    const group = groups.get(key) ?? { evidence: item, rows: [] };
    group.rows.push(row);
    groups.set(key, group);
  }
  const ordered = [...groups.entries()].sort(
    ([a], [b]) =>
      Number(a === "empty") - Number(b === "empty") ||
      Number(a === "unconfirmed" || a === "legacy") -
        Number(b === "unconfirmed" || b === "legacy"),
  );
  return (
    <>
      {ordered.map(([key, group]) => (
        <div className="profile-fact-group" key={key}>
          <p className="profile-fact-source">
            {key === "empty" ? (
              t("No value saved")
            ) : key === "legacy" ? (
              t("Legacy record · not rechecked")
            ) : key === "unconfirmed" ? (
              t("Source not confirmed for these values")
            ) : (
              <>
                {safeHttpUrl(group.evidence?.url) ? (
                  <ExternalSource url={group.evidence?.url}>
                    {sourceName(group.evidence?.source ?? null)}
                  </ExternalSource>
                ) : (
                  sourceName(group.evidence?.source ?? null)
                )}
                <span>
                  {t("Retrieved")} {formatDate(group.evidence?.observed_at)}
                </span>
              </>
            )}
          </p>
          <dl className="profile-facts">
            {group.rows.map(([field, label, value]) => (
              <div key={field}>
                <dt>{label}</dt>
                <dd className={value === null ? "dir-missing" : undefined}>
                  {value ?? t("Not stated")}
                </dd>
              </div>
            ))}
          </dl>
        </div>
      ))}
      {company.description && (
        <p className="profile-description">{company.description}</p>
      )}
      <details className="profile-meta">
        <summary>{t("Record metadata")}</summary>
        <p>
          {t("Saved")} {formatDate(company.created_at)} {t("· Updated")}{" "}
          {formatDate(company.updated_at)}
          {company.adata_updated_at && (
            <>
              {" · "}
              {t("Adata update:")} {formatDate(company.adata_updated_at)}
            </>
          )}
          . {t("Database timestamps are not source verification dates.")}
        </p>
      </details>
    </>
  );
}

export function RoleSection({
  kind,
  companyId,
  personId,
}: {
  kind: "directorships" | "ownerships";
  companyId?: string;
  personId?: string;
}) {
  const { t } = useI18n();
  const [params, setParams] = useSearchParams();
  const owner = kind === "ownerships";
  const pageKey = owner ? "owners_page" : "directors_page";
  const page = validPage(params.get(pageKey));
  const filterKey = owner ? "owners_state" : "directors_state";
  const defaultRoleState = owner || personId ? "all" : "current";
  const roleState = ["all", "current", "historical"].includes(
    params.get(filterKey) || "",
  )
    ? params.get(filterKey)!
    : defaultRoleState;
  const query = new URLSearchParams({
    page: String(page),
    page_size: "10",
    ordering: "-id",
  });
  if (roleState === "current" || roleState === "historical")
    query.set("is_current", String(roleState === "current"));
  if (companyId) query.set("company_id", companyId);
  if (personId) query.set("person_id", personId);
  const { data, loading, error, reload } = useApi<
    Paginated<Directorship | Ownership>
  >(`${kind}/?${query}`);
  // Future ownership evidence remains readable, without advertising an empty integration.
  if (
    owner &&
    !error &&
    (loading || (data?.count === 0 && roleState === "all"))
  )
    return null;
  const title = owner
    ? t("Ownership records")
    : personId
      ? t("Role records")
      : t("Directors and people");
  return (
    <ProfileSection
      id={kind}
      part="directorships"
      label={owner ? t("Ownership records") : t("Directorship records")}
      title={title}
      count={formatCount(data?.count)}
      tip={t(
        "Recorded roles and their evidence. Identity verification and legal role applicability are separate; an observed current role may still have unknown legal dates.",
      )}
      actions={
        <Dropdown
          className="entity-role-filter"
          label={t("Show roles")}
          value={roleState}
          onChange={(value) => {
            const next = new URLSearchParams(params);
            next.set(filterKey, value);
            next.delete(pageKey);
            setParams(next);
          }}
          options={[
            { value: "current", label: t("Current records") },
            { value: "historical", label: t("Earlier records") },
            { value: "all", label: t("Source history (all records)") },
          ]}
        />
      }
    >
      {(loading || error) && (
        <EntityState
          loading={loading}
          error={error}
          empty={false}
          onRetry={reload}
          emptyTitle=""
          emptyText=""
        />
      )}
      {!loading && !error && data && !data.results.length && (
        <EmptyLine>
          {owner
            ? t("No ownership records saved")
            : t("No directorship records in this view")}
          {" · "}
          {t("Missing role data does not establish the absence of a role.")}
        </EmptyLine>
      )}
      {!loading && !error && !!data?.results.length && (
        <>
          <div className="detail-table">
            <table>
              <thead>
                <tr>
                  <th scope="col">{personId ? t("Company") : t("Person")}</th>
                  <th scope="col">{t("Identity evidence")}</th>
                  {owner && <th scope="col">{t("Share")}</th>}
                  <th scope="col">{t("Legal period")}</th>
                  <th scope="col">{t("Source")}</th>
                </tr>
              </thead>
              <tbody>
                {data.results.map((role) => (
                  <tr key={role.id}>
                    <td data-label={personId ? t("Company") : t("Person")}>
                      <RoleSubject role={role} company={!!personId} />
                      <span className="entity-subline">
                        {personId
                          ? `${t("BIN")} ${role.company.bin}`
                          : role.is_current
                            ? t("Observed as current")
                            : t("Observed as inactive")}
                      </span>
                    </td>
                    <td data-label={t("Identity evidence")}>
                      <span
                        className={`dir-badge ${role.identity_verified ? "dir-badge--success" : "dir-badge--neutral"}`}
                        title={
                          role.identity_verified
                            ? t("Supported by identifier evidence")
                            : t("Name alone does not verify identity")
                        }
                      >
                        {role.identity_verified
                          ? t("Verified identity")
                          : t("Unverified identity")}
                      </span>
                    </td>
                    {owner && (
                      <td className="entity-mono" data-label={t("Share")}>
                        {"share_percent" in role && role.share_percent !== null
                          ? `${role.share_percent}%`
                          : t("Unknown")}
                      </td>
                    )}
                    <td
                      className="entity-period"
                      data-label={t("Legal period")}
                      title={
                        role.temporal_status === "in_period"
                          ? t("In recorded period")
                          : role.temporal_status === "not_in_period"
                            ? t("Outside recorded period")
                            : role.temporal_status === "observed_inactive"
                              ? t("Observed inactive")
                              : t("Current applicability unknown")
                      }
                    >
                      {role.start_date || role.end_date ? (
                        <>
                          {role.start_date
                            ? formatDate(role.start_date)
                            : t("Start unknown")}{" "}
                          →{" "}
                          {role.end_date
                            ? formatDate(role.end_date)
                            : t("End unknown")}
                        </>
                      ) : (
                        <span className="dir-missing">
                          {t("Dates not recorded")}
                        </span>
                      )}
                      <ObservedWindow window={role} />
                    </td>
                    <td data-label={t("Source")}>
                      <RoleSource role={role} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {data.count > 10 && (
            <EntityPagination
              page={page}
              count={data.count}
              pageSize={10}
              onPage={(p) => {
                const next = new URLSearchParams(params);
                next.set(pageKey, String(p));
                setParams(next);
              }}
            />
          )}
        </>
      )}
    </ProfileSection>
  );
}

function RoleSubject({
  role,
  company,
}: {
  role: Directorship | Ownership;
  company: boolean;
}) {
  const { t } = useI18n();
  if (company) {
    const { display } = companyNameParts(role.company.name || "");
    return (
      <Link
        className="entity-inline-link entity-role-title"
        to={`/companies/${role.company.id}`}
        title={role.company.name}
      >
        {display || t("Unnamed company")}
      </Link>
    );
  }
  const name = role.person?.full_name || role.observed_name;
  if (role.person)
    return (
      <Link
        className="entity-inline-link entity-role-title"
        to={`/people/${role.person.id}`}
        title={name}
      >
        {titleCase(name)}
      </Link>
    );
  return (
    <span className="entity-role-title" title={role.observed_name}>
      {role.observed_name ? titleCase(role.observed_name) : t(missing)}
    </span>
  );
}

function RoleSource({ role }: { role: Directorship | Ownership }) {
  const { t } = useI18n();
  const reference = role.source_reference;
  if (!reference)
    return (
      <span title={t("No linked source observation")}>
        {role.source || t("Legacy record")}
      </span>
    );
  const date =
    reference.source === "legacy"
      ? t("Not rechecked · source date unknown")
      : `${reference.status === "success" ? t("Retrieved") : t("Attempted")} ${formatDate(reference.observed_at)}`;
  return (
    <>
      {safeHttpUrl(reference.url) ? (
        <ExternalSource url={reference.url} title={date}>
          {sourceName(reference.source)}
        </ExternalSource>
      ) : (
        <span title={date}>{sourceName(reference.source)}</span>
      )}
      <span className="entity-subline">{date}</span>
    </>
  );
}

export function ContractPreview({
  companyId,
  roles = true,
}: {
  companyId: string;
  /** Offer the customer view; hidden when the company never buys. */
  roles?: boolean;
}) {
  const { t } = useI18n();
  const [role, setRole] = useState("supplier");
  const { data, loading, error, reload } = useApi<Paginated<Contract>>(
    `contracts/?${role}_id=${encodeURIComponent(companyId)}&page_size=5`,
  );
  return (
    <ProfileSection
      id="contracts"
      title={t("Contracts")}
      count={formatCount(data?.count)}
      tip={t(
        "Latest saved contracts by signing date. The catalogue may be incomplete; missing contracts do not establish that the company has never participated.",
      )}
      actions={
        <>
          {roles && (
            <Dropdown
              className="entity-role-filter"
              label={t("Company acts as")}
              value={role}
              onChange={setRole}
              options={[
                { value: "supplier", label: t("Supplier") },
                { value: "customer", label: t("Customer") },
              ]}
            />
          )}
          {!!data?.count && (
            <Link
              className="entity-inline-link profile-view-all"
              to={`/contracts?${role}_id=${companyId}`}
            >
              {t("View all")} <ArrowUpRightIcon aria-hidden="true" />
            </Link>
          )}
        </>
      }
    >
      {(loading || error) && (
        <EntityState
          loading={loading}
          error={error}
          empty={false}
          onRetry={reload}
          emptyTitle=""
          emptyText=""
        />
      )}
      {!loading && !error && data && !data.results.length && (
        <EmptyLine>
          {role === "supplier"
            ? t("No supplier contracts saved")
            : t("No customer contracts saved")}
        </EmptyLine>
      )}
      {!loading && !error && !!data?.results.length && (
        <div className="detail-table">
          <table>
            <thead>
              <tr>
                <th scope="col">{t("Contract")}</th>
                <th scope="col">
                  {role === "supplier" ? t("Customer") : t("Supplier")}
                </th>
                <th scope="col">{t("Date")}</th>
                <th scope="col">{t("Amount, KZT")}</th>
              </tr>
            </thead>
            <tbody>
              {data.results.map((contract) => {
                const party =
                  role === "customer" ? contract.supplier : contract.customer;
                const retrieved = contract.source_observed_at
                  ? t("Retrieved {date}", {
                      date: formatDate(contract.source_observed_at),
                    })
                  : t("Source retrieval date not verified");
                return (
                  <tr key={contract.id}>
                    <td
                      className="entity-contract-title"
                      data-label={t("Contract")}
                    >
                      {/* The registry list gives the method; the subject comes
                          from the contract card once it has been read. */}
                      <strong
                        className={contract.subject ? undefined : "dir-missing"}
                      >
                        {contract.subject || t("Subject not loaded yet")}
                      </strong>
                      {(contract.procurement_method ||
                        (!contract.subject && contract.title)) && (
                        <MethodLine
                          text={contract.procurement_method || contract.title}
                        />
                      )}
                      <span className="entity-subline entity-mono">
                        {contract.contract_number || t("Number not recorded")}{" "}
                        <ExternalSource
                          url={contract.source_url}
                          title={retrieved}
                        >
                          {t("Source")}
                        </ExternalSource>
                      </span>
                    </td>
                    <td
                      data-label={
                        role === "supplier" ? t("Customer") : t("Supplier")
                      }
                    >
                      {party ? (
                        <Link
                          className="entity-inline-link"
                          to={`/companies/${party.id}`}
                          title={party.name}
                        >
                          {companyNameParts(party.name).display}
                        </Link>
                      ) : (
                        contract.customer_name || t("Not recorded")
                      )}
                    </td>
                    <td data-label={t("Signing date")}>
                      {formatDate(contract.contract_date)}
                    </td>
                    <td className="entity-money" data-label={t("Amount, KZT")}>
                      {formatMoney(contract.amount)}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </ProfileSection>
  );
}

function CompanyFigures({ company }: { company: CompanyRecord }) {
  const { t } = useI18n();
  const summary = company.summary;
  if (!summary) return null;
  const buyer = company.is_customer || summary.customer_count > 0;
  return (
    <dl className="profile-figures">
      <KeyFigure
        label={t("Supplier contracts")}
        value={formatCount(summary.supplier_count)}
        detail={
          summary.supplier_count ? (
            <span title={formatMoney(summary.supplier_total)}>
              {formatCompactMoney(summary.supplier_total)} ₸
            </span>
          ) : (
            t("None saved")
          )
        }
      />
      {buyer && (
        <KeyFigure
          label={t("Customer contracts")}
          value={formatCount(summary.customer_count)}
          detail={
            summary.customer_count ? (
              <span title={formatMoney(summary.customer_total)}>
                {formatCompactMoney(summary.customer_total)} ₸
              </span>
            ) : (
              t("None saved")
            )
          }
        />
      )}
      <KeyFigure
        label={t("Relationship groups")}
        value={formatCount(summary.related_group_count)}
        detail={
          summary.related_group_count
            ? t("Active saved groups")
            : t("Not in a saved group")
        }
      />
      <KeyFigure
        label={t("Current directors")}
        value={formatCount(summary.current_director_count)}
        detail={
          summary.director_count > summary.current_director_count
            ? t("{count} records in role history", {
                count: summary.director_count,
              })
            : t("Observed in saved sources")
        }
      />
    </dl>
  );
}

export function CompanyDetail() {
  const { t } = useI18n();
  const { id = "" } = useParams();
  const validId = /^[1-9]\d*$/.test(id);
  const {
    data: company,
    loading,
    error,
    reload,
  } = useApi<CompanyRecord>(validId ? `companies/${id}/` : null);
  if (!validId || loading || error || !company)
    return (
      <div className="ui ls dt">
        <Link className="detail-back" to="/companies">
          <ArrowLeftIcon /> {t("Companies")}
        </Link>
        <section>
          <EntityState
            loading={loading}
            error={
              error || (!validId ? t("This company link is invalid.") : null)
            }
            empty={!loading && !error && !company}
            onRetry={reload}
            emptyTitle={t("Company not available")}
            emptyText={t("This saved company record could not be found.")}
          />
        </section>
      </div>
    );
  const source = company.name || t("Unnamed company");
  const { form, display } = companyNameParts(source);
  const buyer =
    company.is_customer || (company.summary?.customer_count ?? 1) > 0;
  const sections = [
    { id: "contracts", title: t("Contracts") },
    { id: "directorships", title: t("People"), holds: ["ownerships"] },
    { id: "related-groups", title: t("Groups") },
    { id: "company-facts", title: t("Facts") },
  ];
  return (
    <div className="ui ls dt">
      <Link className="detail-back" to="/companies">
        <ArrowLeftIcon /> {t("Companies")}
      </Link>
      <header className="profile-head">
        <Monogram name={display} organisation={source} />
        <div className="profile-head-text">
          <h1 title={source}>{display}</h1>
          <div className="profile-tags">
            {form && <span className="dir-form">{legalFormLabel(form)}</span>}
            <span className={`dir-mono${company.bin ? "" : " dir-missing"}`}>
              {t("BIN")} {company.bin || t(missing)}
            </span>
            <CompanyRoles company={company} />
            {company.region && (
              <span
                className="profile-region"
                title={[company.city, company.region]
                  .filter(Boolean)
                  .join(" · ")}
              >
                {shortRegion(company.region)}
              </span>
            )}
            {company.website && (
              <ExternalSource url={company.website}>
                <GlobeIcon aria-hidden="true" /> {t("Website")}
              </ExternalSource>
            )}
          </div>
        </div>
      </header>
      <CompanyFigures company={company} />
      <CompanyChecks company={company} />
      <PageParts label={t("Company sections")} parts={sections}>
        <ContractPreview key={id} companyId={id} roles={buyer} />
        <RoleSection kind="directorships" companyId={id} />
        <RoleSection kind="ownerships" companyId={id} />
        <RelatedGroups key={`company-${id}`} companyId={id} />
        <ProfileSection
          id="company-facts"
          title={t("Company facts")}
          tip={t(
            "Saved values grouped by source and retrieval date. Fields without a saved value are omitted; missing information has not been verified.",
          )}
        >
          <CompanyFacts company={company} />
        </ProfileSection>
      </PageParts>
      <ProfileNote
        moreLabel={t("What the current sources cover")}
        more={
          <>
            {t(
              "Goszakup and Adata provide company profiles and recorded directors. The current collectors do not establish ownership or ownership shares.",
            )}{" "}
            {t(
              "KGD registration and company arrears are separate checks; registration alone does not establish that the company has no debt.",
            )}
          </>
        }
      >
        {t(
          "Saved records only. Unchecked is not clean, and company arrears are not its directors’ or owners’ debt.",
        )}
      </ProfileNote>
    </div>
  );
}

/** A recognised procurement method in the interface language; the source text is the tooltip. */
function MethodLine({ text }: { text: string }) {
  const { t } = useI18n();
  const method = procurementMethod(text);
  return method ? (
    <span className="entity-subline" title={text}>
      {t(METHOD_LABELS[method])}
    </span>
  ) : (
    <span className="entity-subline">{text}</span>
  );
}
