import { useI18n } from "../i18n";
import { useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import type { CSSProperties, ReactNode } from "react";
import {
  ArrowRightIcon,
  MagnifyingGlassIcon,
  ReloadIcon,
  Cross2Icon,
  CubeIcon,
  ChevronLeftIcon,
  ChevronRightIcon,
} from "@radix-ui/react-icons";
import { useApi } from "../lib/api";
import { isNotFoundError } from "../lib/utils";
import type { Company, Paginated } from "../lib/types";
import { useDecorationActive } from "../components/motion/useDecorationActive";
import {
  Clamp,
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
          <ReloadIcon className="loading-spin" /> {t("Loading saved records")}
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
          <MagnifyingGlassIcon />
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
          <Cross2Icon />
        </span>
        <h3>{t("We could not load these records")}</h3>
        <p className="muted">
          {t(typeof error === "string" ? error : error.message)}
        </p>
        <button className="button" onClick={onRetry}>
          <ReloadIcon /> {t("Try again")}
        </button>
      </div>
    );
  if (empty)
    return (
      <div className="empty-state entity-state">
        <span className="entity-state-icon">
          <MagnifyingGlassIcon />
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
          <Cross2Icon aria-hidden="true" />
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

export function Companies() {
  const { t } = useI18n();
  const decoration = useDecorationActive<HTMLDivElement>();
  const [params, setParams] = useSearchParams();
  const search = (params.get("search") || "").slice(0, 100);
  const [draft, setDraft] = useState(search);
  useEffect(() => setDraft(search), [search]);
  const page = validPage(params.get("page"));
  const profiles = ["all", "pending"].includes(params.get("profiles") || "")
    ? params.get("profiles")!
    : "checked";
  const role = ["supplier", "customer"].includes(params.get("role") || "")
    ? params.get("role")!
    : "";
  const ordering = ["name", "-name", "bin", "-bin"].includes(
    params.get("ordering") || "",
  )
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
  const { data, loading, error, reload } = useApi<Paginated<Company>>(
    `companies/?${query}`,
  );
  function update(key: string, value: string) {
    const next = new URLSearchParams(params);
    value ? next.set(key, value) : next.delete(key);
    next.delete("page");
    setParams(next);
  }
  const results = data?.results ?? [];
  // Role badges only when the shown rows differ in role.
  const showRoles = new Set(results.map(roleKey)).size > 1;
  const filtered = !!(search || role || profiles !== "checked");
  return (
    <DirectoryPage
      rootRef={decoration.ref}
      decorative={decoration.active}
      className="entity-page directory-page companies-directory-page"
      kicker={t("Company directory")}
      title={t("Know who is behind the contract.")}
      accent={t("behind the contract")}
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
        count={error ? null : data?.count}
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
      />
      <section
        className="panel entity-directory"
        aria-label={t("Company directory")}
      >
        <EntityState
          loading={loading}
          error={error}
          empty={!!data && data.results.length === 0}
          onRetry={reload}
        />
        {!loading && !error && !!results.length && (
          <>
            <div
              className="table-scroll directory-results"
              tabIndex={0}
              role="region"
              aria-label={t("Companies results")}
            >
              <table className="data-table entity-table" role="table">
                <thead role="rowgroup">
                  <tr role="row">
                    <th scope="col" role="columnheader">
                      {t("Company")}
                    </th>
                    {showRoles && (
                      <th scope="col" role="columnheader">
                        {t("Business role")}
                      </th>
                    )}
                    <th scope="col" role="columnheader">
                      {t("Location")}
                    </th>
                    <th scope="col" role="columnheader">
                      <span className="sr-only">{t("Open company")}</span>
                    </th>
                  </tr>
                </thead>
                <tbody role="rowgroup">
                  {results.map((company, index) => (
                    <tr
                      role="row"
                      key={company.id}
                      className="dir-row"
                      style={rowStyle(index)}
                    >
                      <td role="cell" data-label={t("Company")}>
                        <Link
                          className="entity-name-link"
                          to={`/companies/${company.id}`}
                        >
                          <span
                            className="entity-company-symbol"
                            aria-hidden="true"
                          >
                            <CubeIcon />
                          </span>
                          <span className="directory-identity">
                            <Clamp
                              as="strong"
                              text={company.name || t("Unnamed company")}
                            />
                            <span className="entity-subline dir-mono">
                              {company.bin ? (
                                <>
                                  {t("BIN")} {company.bin}
                                </>
                              ) : (
                                <span className="dir-missing">
                                  {t("BIN")} {t("not recorded")}
                                </span>
                              )}
                            </span>
                          </span>
                        </Link>
                      </td>
                      {showRoles && (
                        <td role="cell" data-label={t("Business role")}>
                          <CompanyRoles company={company} />
                        </td>
                      )}
                      <td role="cell" data-label={t("Location")}>
                        {company.city || company.region ? (
                          <span>{company.city || company.region}</span>
                        ) : (
                          <span className="dir-missing">
                            {t("Not recorded")}
                          </span>
                        )}
                        {company.city && company.region && (
                          <span className="entity-subline">
                            {company.region}
                          </span>
                        )}
                      </td>
                      <td role="cell" className="directory-action-cell">
                        <Link
                          className="entity-row-open"
                          to={`/companies/${company.id}`}
                          aria-label={t("Open {name}", { name: company.name })}
                        >
                          <span className="directory-open-label">
                            {t("Open company")}
                          </span>
                          <ArrowRightIcon aria-hidden="true" />
                        </Link>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <EntityPagination
              page={page}
              count={data!.count}
              pageSize={25}
              onPage={(p) => {
                const next = new URLSearchParams(params);
                next.set("page", String(p));
                setParams(next);
              }}
            />
          </>
        )}
      </section>
    </DirectoryPage>
  );
}
