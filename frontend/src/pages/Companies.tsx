import {
  ArrowRightIcon,
  ChevronLeftIcon,
  ChevronRightIcon,
  LinkIcon,
  RefreshCwIcon,
  SearchIcon,
  XIcon,
} from "lucide-react";
import { useI18n } from "../i18n";
import { Fragment, useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import type { CSSProperties, ReactNode } from "react";
import { formatDate, formatMoney, useApi } from "../lib/api";
import { formatCompactMoney, formatCount, isNotFoundError } from "../lib/utils";
import {
  cleanName,
  companyNameParts,
  shortRegion,
  titleCase,
} from "../lib/names";
import type {
  Cluster,
  Company,
  Contract,
  Directorship,
  Paginated,
} from "../lib/types";
import {
  DirectorySkeleton,
  ExpandToggle,
  MiniBar,
  Monogram,
  OpenButton,
  Reveal,
  usePreview,
  SortHeader,
  ViewToggle,
  useHeldData,
  useViewMode,
  useRowSpotlight,
} from "../components/design/DirectoryKit";
import { BorderGlow } from "../components/design/BorderGlow";
import { clusterCompanyTitle } from "../lib/clusterDirectory";
import { useDecorationActive } from "../components/motion/useDecorationActive";
import {
  DirectoryPage,
  DirectoryResultsHead,
} from "../components/design/DirectoryPage";
import { Dropdown } from "../components/forms/Dropdown";
import { SearchField } from "../components/forms/SearchField";
import "./entities.css";
import "./directory.css";

export function validPage(value: string | null): number {
  return value && /^[1-9]\d*$/.test(value)
    ? Math.min(Number(value), 1_000_000)
    : 1;
}

export function EntityState({
  loading,
  error,
  empty,
  onRetry,
  emptyTitle = "No records found",
  emptyText = "Try a different search or clear the filters.",
  notFoundHref = "/",
  notFoundLabel = "Back to overview",
}: {
  loading: boolean;
  error: Error | string | null;
  empty: boolean;
  onRetry: () => void;
  emptyTitle?: string;
  emptyText?: string;
  notFoundHref?: string;
  notFoundLabel?: string;
}) {
  const { t } = useI18n();
  if (loading)
    return (
      <div
        className="entity-loading"
        role="status"
        aria-label={t("Loading records")}
      >
        <div className="entity-loading-label">
          <RefreshCwIcon className="loading-spin" />{" "}
          {t("Loading saved records")}
        </div>
        {[0, 1, 2, 3].map((i) => (
          <div className="entity-skeleton-row" key={i}>
            <span className="skeleton" />
            <span className="skeleton" />
            <span className="skeleton" />
          </div>
        ))}
      </div>
    );
  if (isNotFoundError(error))
    return (
      <div className="empty-state entity-state" role="alert">
        <span className="entity-state-icon">
          <SearchIcon />
        </span>
        <h3>{t("This record was not found")}</h3>
        <p className="muted">
          {t(
            "It is not in the saved catalogue. The link may be outdated or mistyped.",
          )}
        </p>
        <Link className="button" to={notFoundHref}>
          {t(notFoundLabel)} <ArrowRightIcon />
        </Link>
      </div>
    );
  if (error)
    return (
      <div className="empty-state entity-state" role="alert">
        <span className="entity-state-icon">
          <XIcon />
        </span>
        <h3>{t("We could not load these records")}</h3>
        <p className="muted">
          {t(typeof error === "string" ? error : error.message)}
        </p>
        <button className="button" onClick={onRetry}>
          <RefreshCwIcon /> {t("Try again")}
        </button>
      </div>
    );
  if (empty)
    return (
      <div className="empty-state entity-state">
        <span className="entity-state-icon">
          <SearchIcon />
        </span>
        <h3>{t(emptyTitle)}</h3>
        <p className="muted">{t(emptyText)}</p>
      </div>
    );
  return null;
}

export function EntityPagination({
  page,
  count,
  pageSize,
  onPage,
}: {
  page: number;
  count: number;
  pageSize: number;
  onPage: (page: number) => void;
}) {
  const { t, locale } = useI18n();
  const pages = Math.max(1, Math.ceil(count / pageSize));
  const start = count ? (page - 1) * pageSize + 1 : 0;
  const end = Math.min(page * pageSize, count);
  return (
    <nav className="entity-pagination" aria-label={t("Results pagination")}>
      <span className="muted">
        {t("{start}–{end} of {count} records", {
          start: start.toLocaleString(locale),
          end: end.toLocaleString(locale),
          count: count.toLocaleString(locale),
        })}
      </span>
      <div>
        <button
          className="button"
          disabled={page <= 1}
          onClick={() => onPage(page - 1)}
        >
          <ChevronLeftIcon aria-hidden="true" /> {t("Previous")}
        </button>
        <span className="directory-page-indicator" aria-live="polite">
          <span className="sr-only">{t("Page")} </span>
          <strong>{page}</strong> <span className="muted">/ {pages}</span>
        </span>
        <button
          className="button"
          disabled={page >= pages}
          onClick={() => onPage(page + 1)}
        >
          {t("Next")} <ChevronRightIcon aria-hidden="true" />
        </button>
      </div>
    </nav>
  );
}

/** Stagger index for the row reveal. */
export const rowStyle = (index: number) =>
  ({ "--row": index }) as CSSProperties;

/** Applied-filter chips and a reset link under the shared filters. */
export function FilterActions({
  chips,
  onReset,
}: {
  chips: { key: string; label: ReactNode; onRemove: () => void }[];
  onReset?: () => void;
}) {
  const { t } = useI18n();
  if (!chips.length && !onReset) return null;
  return (
    <div className="dir-filter-actions" aria-label={t("Applied filters")}>
      {chips.map((chip) => (
        <button
          key={chip.key}
          type="button"
          className="dir-chip"
          onClick={chip.onRemove}
        >
          {chip.label}
          <XIcon aria-hidden="true" />
        </button>
      ))}
      {onReset && (
        <button type="button" className="dir-reset" onClick={onReset}>
          {t("Reset filters")}
        </button>
      )}
    </div>
  );
}

/**
 * Supplier and customer badges. They are drawn only where they tell rows
 * apart; a company with neither role shows nothing.
 */
export function CompanyRoles({ company }: { company: Company }) {
  const { t } = useI18n();
  if (!company.is_supplier && !company.is_customer) return null;
  return (
    <div className="entity-badges">
      {company.is_supplier && (
        <span className="dir-badge dir-badge--supplier">{t("Supplier")}</span>
      )}
      {company.is_customer && (
        <span className="dir-badge dir-badge--customer">{t("Customer")}</span>
      )}
    </div>
  );
}

const roleKey = (company: Company) =>
  `${company.is_supplier ? 1 : 0}${company.is_customer ? 1 : 0}`;

const FINDING_LABELS = {
  register: [
    "Unscrupulous register",
    "Listed in the Goszakup register of unscrupulous participants",
  ],
  kgd_list: ["KGD list", "On a KGD list of unreliable taxpayers"],
  tax_arrears: [
    "Tax arrears",
    "Arrears above zero in the last usable KGD debt check",
  ],
} as const;

/** Red flags only for real saved findings; nothing is shown otherwise. */
export function FindingFlags({ findings }: { findings?: Company["findings"] }) {
  const { t } = useI18n();
  if (!findings?.length) return null;
  return (
    <>
      {findings.map((finding) => (
        <span
          className="dir-flag"
          key={finding}
          title={t(FINDING_LABELS[finding][1])}
        >
          {t(FINDING_LABELS[finding][0])}
        </span>
      ))}
    </>
  );
}

/** Monogram, cleaned name (source name in the tooltip), form, BIN, findings. */
export function CompanyIdentity({
  company,
  card = false,
}: {
  company: Company;
  /** Cards allow two lines for the name and show findings in their body. */
  card?: boolean;
}) {
  const { t } = useI18n();
  const source = company.name || t("Unnamed company");
  const { form, display } = companyNameParts(source);
  return (
    <Link className="dir-identity" to={`/companies/${company.id}`}>
      <Monogram name={display} organisation={source} />
      <span>
        <strong className={card ? "dir-clamp" : "dir-ellipsis"} title={source}>
          {display}
        </strong>
        <span className="dir-tags">
          {form && <span className="dir-form">{form}</span>}
          <span className={`dir-mono${company.bin ? "" : " dir-missing"}`}>
            {t("BIN")} {company.bin || t("not recorded")}
          </span>
          {!card && <FindingFlags findings={company.findings} />}
        </span>
      </span>
    </Link>
  );
}

function ContractMetric({ company, max }: { company: Company; max: number }) {
  const { t } = useI18n();
  const summary = company.contracts;
  if (!summary || (!summary.supplier_count && !summary.customer_count))
    return <span className="dir-missing">{t("No saved contracts")}</span>;
  if (!summary.supplier_count)
    return (
      <span className="dir-metric">
        <small>
          {t("As customer: {count}", {
            count: formatCount(summary.customer_count),
          })}
        </small>
      </span>
    );
  return (
    <span className="dir-metric">
      <strong title={`${formatMoney(summary.supplier_total)}`}>
        {formatCompactMoney(summary.supplier_total)} ₸
      </strong>
      <MiniBar value={Number(summary.supplier_total)} max={max} />
      <small>
        {t("{count} as supplier", {
          count: formatCount(summary.supplier_count),
        })}
        {summary.customer_count
          ? ` · ${t("{count} as customer", { count: formatCount(summary.customer_count) })}`
          : ""}
      </small>
    </span>
  );
}

/** A chip link only when the company is in a saved group. */
function GroupMetric({ company }: { company: Company }) {
  const { t } = useI18n();
  const count = company.related_group_count ?? 0;
  if (!count) return null;
  return (
    <Link
      className="dir-link-count"
      to={`/clusters?search=${encodeURIComponent(company.bin || company.name)}`}
      aria-label={t("{count} relationship groups", { count })}
    >
      <LinkIcon aria-hidden="true" />
      {formatCount(count)}
    </Link>
  );
}

/** The opened preview: current directors, latest contracts, groups. GET only. */
function CompanyPreview({ company }: { company: Company }) {
  const { t } = useI18n();
  const directors = useApi<Paginated<Directorship>>(
    `directorships/?company_id=${company.id}&is_current=true&page_size=3`,
  );
  const contracts = useApi<Paginated<Contract>>(
    `contracts/?supplier_id=${company.id}&page_size=3`,
  );
  const groups = useApi<Paginated<Cluster>>(
    `clusters/?company_id=${company.id}&page_size=3`,
  );
  const pending = <span className="dir-missing">{t("Loading…")}</span>;
  return (
    <div className="dir-preview">
      <section>
        <h3>{t("Current directors")}</h3>
        {directors.loading ? (
          pending
        ) : directors.data?.results.length ? (
          <ul>
            {directors.data.results.map((role) => (
              <li key={role.id}>
                {role.person ? (
                  <Link
                    className="dir-ellipsis"
                    to={`/people/${role.person.id}`}
                    title={role.person.full_name || role.observed_name}
                  >
                    {titleCase(role.person.full_name || role.observed_name)}
                  </Link>
                ) : (
                  <span className="dir-ellipsis" title={role.observed_name}>
                    {role.observed_name
                      ? titleCase(role.observed_name)
                      : t("Not recorded")}
                  </span>
                )}
                <small>
                  {role.identity_verified
                    ? t("Verified identity")
                    : t("Unverified identity")}
                </small>
              </li>
            ))}
          </ul>
        ) : (
          <span className="dir-missing">{t("No current director saved")}</span>
        )}
      </section>
      <section>
        <h3>{t("Latest contracts")}</h3>
        {contracts.loading ? (
          pending
        ) : contracts.data?.results.length ? (
          <ul>
            {contracts.data.results.map((contract) => (
              <li key={contract.id}>
                <span className="dir-ellipsis">
                  {formatMoney(contract.amount)}
                </span>
                <small className="dir-ellipsis" title={contract.title}>
                  {formatDate(contract.contract_date)} ·{" "}
                  {cleanName(
                    contract.customer?.name || contract.customer_name || "",
                  ) || t("Customer not recorded")}
                </small>
              </li>
            ))}
          </ul>
        ) : (
          <span className="dir-missing">
            {t("No supplier contracts saved")}
          </span>
        )}
      </section>
      <section>
        <h3>{t("Relationship groups")}</h3>
        {groups.loading ? (
          pending
        ) : groups.data?.results.length ? (
          <ul>
            {groups.data.results.map((group) => (
              <li key={group.uuid}>
                <Link
                  className="dir-ellipsis"
                  to={`/clusters/${group.uuid}`}
                  title={clusterCompanyTitle(group)}
                >
                  {clusterCompanyTitle(group)}
                </Link>
                <small>
                  {t(
                    group.company_count === 1
                      ? "{count} company"
                      : "{count} companies",
                    { count: group.company_count },
                  )}
                </small>
              </li>
            ))}
          </ul>
        ) : (
          <span className="dir-missing">{t("Not in a saved group")}</span>
        )}
      </section>
    </div>
  );
}

function OpenLink({ company }: { company: Company }) {
  const { t } = useI18n();
  return (
    <OpenButton
      to={`/companies/${company.id}`}
      label={t("Open {name}", { name: cleanName(company.name) })}
    />
  );
}

/** One line: "г.Косшы · Акмолинская обл."; the full text is the tooltip. */
function Location({ company }: { company: Company }) {
  const { t } = useI18n();
  const parts = [company.city, company.region && shortRegion(company.region)]
    .filter(Boolean)
    .filter((part, index, list) => list.indexOf(part) === index);
  if (!parts.length)
    return <span className="dir-missing">{t("Not recorded")}</span>;
  return (
    <span
      className="dir-ellipsis"
      title={[company.city, company.region].filter(Boolean).join(" · ")}
    >
      {parts.join(" · ")}
    </span>
  );
}

export function Companies() {
  const { t, locale } = useI18n();
  const decoration = useDecorationActive<HTMLDivElement>();
  const [params, setParams] = useSearchParams();
  const search = (params.get("search") || "").slice(0, 100);
  const [draft, setDraft] = useState(search);
  useEffect(() => setDraft(search), [search]);
  const [view, setView] = useViewMode("companies");
  const rowSpot = useRowSpotlight<HTMLTableSectionElement>();
  const page = validPage(params.get("page"));
  const profiles = ["all", "pending"].includes(params.get("profiles") || "")
    ? params.get("profiles")!
    : "checked";
  const role = ["supplier", "customer"].includes(params.get("role") || "")
    ? params.get("role")!
    : "";
  const ordering = [
    "name",
    "-name",
    "bin",
    "-bin",
    "contract_total",
    "-contract_total",
  ].includes(params.get("ordering") || "")
    ? params.get("ordering")!
    : "name";
  const query = new URLSearchParams({
    page: String(page),
    page_size: "25",
    ordering,
  });
  if (search) query.set("search", search);
  if (role) query.set(`is_${role}`, "true");
  if (profiles !== "all") query.set("profile_status", profiles);
  const path = `companies/?${query}`;
  const { data, loading, error, reload } = useApi<Paginated<Company>>(path);
  const held = useHeldData(data, path);
  const preview = usePreview<number>(path);
  function update(key: string, value: string) {
    const next = new URLSearchParams(params);
    value ? next.set(key, value) : next.delete(key);
    next.delete("page");
    setParams(next);
  }
  const results = held.data?.results ?? [];
  // Role badges only when the shown rows differ in role.
  const showRoles = new Set(results.map(roleKey)).size > 1;
  const maxTotal = Math.max(
    0,
    ...results.map((company) => Number(company.contracts?.supplier_total ?? 0)),
  );
  const filtered = !!(search || role || profiles !== "checked");
  // Columns appear only when they tell rows apart or carry something.
  const showGroups = results.some((company) => !!company.related_group_count);
  const showContracts = results.some(
    (company) =>
      !!company.contracts?.supplier_count ||
      !!company.contracts?.customer_count,
  );
  const columns =
    3 + Number(showRoles) + Number(showGroups) + Number(showContracts);
  const firstLoad = loading && !held.data;
  return (
    <DirectoryPage
      rootRef={decoration.ref}
      decorative={decoration.active}
      className="entity-page directory-page companies-directory-page"
      kicker={t("Company directory")}
      title={t("Know who is behind the contract.")}
      accent={locale === "ru-RU" ? "контрактом" : "contract"}
      lede={t(
        "Search saved company records, inspect their roles, and follow the evidence.",
      )}
      toolsTitle={t("Search and filters")}
      toolsLabel={t("Filter companies")}
      resultsTitle={t("Company list")}
      footnote={t(
        "Directory entries reflect saved source data. Company names and contact details alone do not establish a relationship.",
      )}
      tools={
        <>
          <SearchField
            id="company-search"
            label={t("Search companies by name or BIN")}
            value={draft}
            onChange={setDraft}
            onSubmit={(value) => update("search", value.trim())}
            placeholder={t("Company name or BIN")}
            buttonLabel={t("Search")}
          />
          <div className="dir-filters">
            <Dropdown
              label={t("Profile evidence")}
              value={profiles}
              onChange={(value) =>
                update("profiles", value === "checked" ? "" : value)
              }
              options={[
                { value: "checked", label: t("Source-checked profiles") },
                { value: "pending", label: t("Awaiting profile evidence") },
                { value: "all", label: t("All collected records") },
              ]}
            />
            <Dropdown
              label={t("Company role")}
              value={role}
              onChange={(value) => update("role", value)}
              options={[
                { value: "", label: t("All roles") },
                { value: "supplier", label: t("Suppliers") },
                { value: "customer", label: t("Customers") },
              ]}
            />
            <Dropdown
              label={t("Company ordering")}
              value={ordering}
              onChange={(value) => update("ordering", value)}
              options={[
                { value: "name", label: t("Name A–Z") },
                { value: "-name", label: t("Name Z–A") },
                {
                  value: "-contract_total",
                  label: t("Largest contract total"),
                },
                {
                  value: "contract_total",
                  label: t("Smallest contract total"),
                },
                { value: "bin", label: t("BIN ascending") },
                { value: "-bin", label: t("BIN descending") },
              ]}
            />
          </div>
          {filtered && (
            <FilterActions
              chips={[]}
              onReset={() => {
                setDraft("");
                setParams({});
              }}
            />
          )}
        </>
      }
    >
      <DirectoryResultsHead
        title={t("Companies")}
        count={error ? null : held.data?.count}
        status={
          loading
            ? t("Reading saved records…")
            : filtered && !error
              ? t("Matching your current filters")
              : null
        }
        note={t(
          "Source-checked profiles appear here after collection. A checked profile does not mean every field or tax check is complete.",
        )}
        actions={<ViewToggle value={view} onChange={setView} />}
      />
      <BorderGlow
        as="section"
        enabled={view === "list"}
        className={
          view === "list" ? "panel entity-directory" : "dir-cards-panel"
        }
        aria-label={t("Company directory")}
      >
        {firstLoad && <DirectorySkeleton view={view} />}
        <EntityState
          loading={false}
          error={error}
          empty={!!data && data.results.length === 0}
          onRetry={reload}
        />
        {!error && !!results.length && !(data && !data.results.length) && (
          <>
            <div
              className="dir-results"
              data-stale={held.stale || undefined}
              aria-busy={loading}
            >
              {view === "list" ? (
                <div
                  className="table-scroll directory-results"
                  tabIndex={0}
                  role="region"
                  aria-label={t("Companies results")}
                >
                  <table className="data-table entity-table" role="table">
                    <thead role="rowgroup">
                      <tr role="row">
                        <SortHeader
                          label={t("Company")}
                          field="name"
                          ordering={ordering}
                          onSort={(value) => update("ordering", value)}
                          className="dir-col-name"
                        />
                        {showRoles && (
                          <th scope="col" role="columnheader">
                            {t("Business role")}
                          </th>
                        )}
                        {showContracts && (
                          <SortHeader
                            label={t("Contracts")}
                            field="contract_total"
                            ordering={ordering}
                            onSort={(value) => update("ordering", value)}
                            descFirst
                          />
                        )}
                        {showGroups && (
                          <th scope="col" role="columnheader">
                            {t("Groups")}
                          </th>
                        )}
                        <th
                          scope="col"
                          role="columnheader"
                          className="dir-col-location"
                        >
                          {t("Location")}
                        </th>
                        <th scope="col" role="columnheader">
                          <span className="sr-only">{t("Open company")}</span>
                        </th>
                      </tr>
                    </thead>
                    <tbody role="rowgroup" {...rowSpot}>
                      {results.map((company, index) => {
                        const isOpen = preview.isOpen(company.id);
                        const previewId = `company-preview-${company.id}`;
                        return (
                          <Fragment key={company.id}>
                            <tr
                              role="row"
                              className="dir-row"
                              data-open={isOpen || undefined}
                              style={rowStyle(index)}
                            >
                              <td role="cell" data-label={t("Company")}>
                                <CompanyIdentity company={company} />
                              </td>
                              {showRoles && (
                                <td role="cell" data-label={t("Business role")}>
                                  <CompanyRoles company={company} />
                                </td>
                              )}
                              {showContracts && (
                                <td role="cell" data-label={t("Contracts")}>
                                  <ContractMetric
                                    company={company}
                                    max={maxTotal}
                                  />
                                </td>
                              )}
                              {showGroups && (
                                <td
                                  role="cell"
                                  data-label={t("Groups")}
                                  data-empty={
                                    !company.related_group_count || undefined
                                  }
                                >
                                  <GroupMetric company={company} />
                                </td>
                              )}
                              <td
                                role="cell"
                                data-label={t("Location")}
                                className="dir-location"
                              >
                                <Location company={company} />
                              </td>
                              <td role="cell" className="directory-action-cell">
                                <span className="dir-row-actions">
                                  <ExpandToggle
                                    open={isOpen}
                                    controls={previewId}
                                    label={t("Preview {name}", {
                                      name: cleanName(company.name),
                                    })}
                                    onToggle={() => preview.toggle(company.id)}
                                  />
                                  <OpenLink company={company} />
                                </span>
                              </td>
                            </tr>
                            {preview.isMounted(company.id) && (
                              <tr className="dir-preview-row">
                                <td colSpan={columns}>
                                  <Reveal
                                    open={isOpen}
                                    id={previewId}
                                    onClosed={() => preview.closed(company.id)}
                                  >
                                    <CompanyPreview company={company} />
                                  </Reveal>
                                </td>
                              </tr>
                            )}
                          </Fragment>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              ) : (
                <ul className="dir-cards" aria-label={t("Companies results")}>
                  {results.map((company, index) => {
                    const isOpen = preview.isOpen(company.id);
                    const previewId = `company-preview-${company.id}`;
                    return (
                      <BorderGlow
                        as="li"
                        className="dir-card"
                        key={company.id}
                        style={rowStyle(index)}
                      >
                        <CompanyIdentity company={company} card />
                        <div className="dir-card__body">
                          <ContractMetric company={company} max={maxTotal} />
                          {(showRoles ||
                            !!company.related_group_count ||
                            !!company.findings?.length) && (
                            <span className="dir-card__chips">
                              {showRoles && <CompanyRoles company={company} />}
                              <GroupMetric company={company} />
                              <FindingFlags findings={company.findings} />
                            </span>
                          )}
                        </div>
                        <div className="dir-card__foot">
                          <span className="dir-card__meta">
                            <Location company={company} />
                          </span>
                          <span className="dir-row-actions">
                            <ExpandToggle
                              open={isOpen}
                              controls={previewId}
                              label={t("Preview {name}", {
                                name: cleanName(company.name),
                              })}
                              onToggle={() => preview.toggle(company.id)}
                            />
                            <OpenLink company={company} />
                          </span>
                        </div>
                        <Reveal
                          open={isOpen}
                          id={previewId}
                          onClosed={() => preview.closed(company.id)}
                        >
                          <CompanyPreview company={company} />
                        </Reveal>
                      </BorderGlow>
                    );
                  })}
                </ul>
              )}
            </div>
            <EntityPagination
              page={page}
              count={held.data!.count}
              pageSize={25}
              onPage={(p) => {
                const next = new URLSearchParams(params);
                next.set("page", String(p));
                setParams(next);
              }}
            />
          </>
        )}
      </BorderGlow>
    </DirectoryPage>
  );
}
