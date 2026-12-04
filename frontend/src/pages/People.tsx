import { useI18n } from "../i18n";
import { Fragment, useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { ArrowRightIcon } from "@radix-ui/react-icons";
import { useApi } from "../lib/api";
import { formatCount } from "../lib/utils";
import { clusterCompanyTitle } from "../lib/clusterDirectory";
import type { Cluster, Directorship, Paginated, Person } from "../lib/types";
import {
  DirectorySkeleton,
  ExpandToggle,
  Monogram,
  Reveal,
  SortHeader,
  ViewToggle,
  useHeldData,
  useViewMode,
} from "../components/design/DirectoryKit";
import {
  EntityPagination,
  EntityState,
  FilterActions,
  rowStyle,
  validPage,
} from "./Companies";
import {
  DirectoryPage,
  DirectoryResultsHead,
} from "../components/design/DirectoryPage";
import { Dropdown } from "../components/forms/Dropdown";
import { SearchField } from "../components/forms/SearchField";
import { useDecorationActive } from "../components/motion/useDecorationActive";
import "./entities.css";
import "./directory.css";

export function People() {
  const { t, locale } = useI18n();
  const decoration = useDecorationActive<HTMLDivElement>();
  const [params, setParams] = useSearchParams();
  const search = (params.get("search") || "").slice(0, 100);
  const [draft, setDraft] = useState(search);
  useEffect(() => setDraft(search), [search]);
  const page = validPage(params.get("page"));
  const roleScope = params.get("roles") === "all" ? "all" : "current";
  const verification =
    params.get("is_verified") === "all"
      ? ""
      : params.get("is_verified") === "false"
        ? "false"
        : "true";
  const ordering = ["full_name", "-full_name"].includes(
    params.get("ordering") || "",
  )
    ? params.get("ordering")!
    : "full_name";
  const query = new URLSearchParams({
    page: String(page),
    page_size: "25",
    ordering,
  });
  if (search) query.set("search", search);
  if (verification) query.set("is_verified", verification);
  if (roleScope === "current") query.set("has_current_role", "true");
  const path = `people/?${query}`;
  const { data, loading, error, reload } = useApi<Paginated<Person>>(path);
  const held = useHeldData(data, path);
  const [view, setView] = useViewMode("people");
  const [open, setOpen] = useState<number | null>(null);
  useEffect(() => setOpen(null), [path]);
  function update(key: string, value: string) {
    const next = new URLSearchParams(params);
    value ? next.set(key, value) : next.delete(key);
    next.delete("page");
    setParams(next);
  }
  const results = held.data?.results ?? [];
  // Unverified identities always carry their caution; the verified badge is
  // drawn only when the shown rows mix both states.
  const mixedIdentity =
    results.some(verified) && results.some((person) => !verified(person));
  const showIdentity = results.some((person) => !verified(person));
  const filtered = !!(search || verification !== "true" || roleScope === "all");
  const toggle = (id: number) =>
    setOpen((current) => (current === id ? null : id));
  const firstLoad = loading && !held.data;
  const identityBadge = (person: Person) =>
    !verified(person) ? (
      <span className="dir-badge dir-badge--neutral">
        {t("Unverified identity")}
      </span>
    ) : (
      mixedIdentity && (
        <span className="dir-badge dir-badge--success">
          {t("Identifier verified")}
        </span>
      )
    );
  const actions = (person: Person) => (
    <span className="dir-row-actions">
      <ExpandToggle
        open={open === person.id}
        controls={`person-preview-${person.id}`}
        label={t("Preview {name}", { name: person.full_name })}
        onToggle={() => toggle(person.id)}
      />
      <Link
        className="entity-row-open"
        to={`/people/${person.id}`}
        aria-label={t("Open {name}", { name: person.full_name })}
      >
        <span className="directory-open-label">{t("Open person")}</span>
        <ArrowRightIcon aria-hidden="true" />
      </Link>
    </span>
  );
  return (
    <DirectoryPage
      rootRef={decoration.ref}
      decorative={decoration.active}
      className="entity-page directory-page people-directory-page"
      kicker={t("People and roles")}
      title={t("Follow the people behind the companies.")}
      accent={locale === "ru-RU" ? "людей" : "people"}
      lede={t(
        "Inspect people named in company records and the evidence behind their roles.",
      )}
      toolsTitle={t("Search and filters")}
      toolsLabel={t("Filter people")}
      resultsTitle={t("People list")}
      footnote={t(
        "Matching names do not establish that two records describe the same person. Personal identifiers are not exposed in this directory.",
      )}
      tools={
        <>
          <SearchField
            id="person-search"
            label={t("Search people by name")}
            value={draft}
            onChange={setDraft}
            onSubmit={(value) => update("search", value.trim())}
            placeholder={t("Search a saved name")}
            buttonLabel={t("Search")}
          />
          <div className="dir-filters">
            <Dropdown
              label={t("Role records")}
              value={roleScope}
              onChange={(value) =>
                update("roles", value === "all" ? "all" : "")
              }
              options={[
                { value: "current", label: t("Current people") },
                {
                  value: "all",
                  label: t("Source history (includes repeats)"),
                },
              ]}
            />
            <Dropdown
              label={t("Identity verification filter")}
              value={verification}
              onChange={(value) => update("is_verified", value || "all")}
              options={[
                { value: "", label: t("All identities") },
                { value: "true", label: t("Verified records") },
                { value: "false", label: t("Unverified records") },
              ]}
            />
            <Dropdown
              label={t("People ordering")}
              value={ordering}
              onChange={(value) => update("ordering", value)}
              options={[
                { value: "full_name", label: t("Name A–Z") },
                { value: "-full_name", label: t("Name Z–A") },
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
        title={t("People")}
        count={error ? null : held.data?.count}
        status={
          loading
            ? t("Reading saved records…")
            : roleScope === "all"
              ? t(
                  "You are viewing source history. Repeated names can be earlier records for the same company, not additional people. Select Current people to return to the main list.",
                )
              : filtered && !error
                ? t("Matching your current filters")
                : null
        }
        note={t(
          "Verified identities with current roles appear by default. Unverified names and earlier source records remain available through the filters.",
        )}
        actions={<ViewToggle value={view} onChange={setView} />}
      />
      <section
        className={
          view === "list" ? "panel entity-directory" : "dir-cards-panel"
        }
        aria-label={t("People")}
      >
        {firstLoad && <DirectorySkeleton view={view} />}
        <EntityState
          loading={false}
          error={error}
          empty={!!data && !data.results.length}
          onRetry={reload}
          emptyTitle={t("No saved identities match")}
          emptyText={t("Try another name or clear the identity filter.")}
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
                  aria-label={t("People results")}
                >
                  <table className="data-table entity-table" role="table">
                    <thead role="rowgroup">
                      <tr role="row">
                        <SortHeader
                          label={t("Person")}
                          field="full_name"
                          ordering={ordering}
                          onSort={(value) => update("ordering", value)}
                        />
                        <th scope="col" role="columnheader">
                          {t("Companies and roles")}
                        </th>
                        {showIdentity && (
                          <th scope="col" role="columnheader">
                            {t("Identity evidence")}
                          </th>
                        )}
                        <th scope="col" role="columnheader">
                          <span className="sr-only">{t("Open person")}</span>
                        </th>
                      </tr>
                    </thead>
                    <tbody role="rowgroup">
                      {results.map((person, index) => (
                        <Fragment key={person.id}>
                          <tr
                            role="row"
                            className="dir-row"
                            data-open={open === person.id || undefined}
                            style={rowStyle(index)}
                          >
                            <td role="cell" data-label={t("Person")}>
                              <PersonIdentity
                                person={person}
                                roleScope={roleScope}
                              />
                            </td>
                            <td
                              role="cell"
                              data-label={t("Companies and roles")}
                            >
                              <RoleMetric person={person} />
                            </td>
                            {showIdentity && (
                              <td
                                role="cell"
                                data-label={t("Identity evidence")}
                              >
                                {identityBadge(person)}
                              </td>
                            )}
                            <td role="cell" className="directory-action-cell">
                              {actions(person)}
                            </td>
                          </tr>
                          {open === person.id && (
                            <tr className="dir-preview-row">
                              <td colSpan={showIdentity ? 4 : 3}>
                                <Reveal open id={`person-preview-${person.id}`}>
                                  <PersonPreview person={person} />
                                </Reveal>
                              </td>
                            </tr>
                          )}
                        </Fragment>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : (
                <ul className="dir-cards" aria-label={t("People results")}>
                  {results.map((person, index) => (
                    <li
                      className="dir-card"
                      key={person.id}
                      style={rowStyle(index)}
                    >
                      <PersonIdentity person={person} roleScope={roleScope} />
                      <div className="dir-card__metrics">
                        <RoleMetric person={person} />
                        <span>{showIdentity && identityBadge(person)}</span>
                      </div>
                      <div className="dir-card__foot">
                        <span />
                        {actions(person)}
                      </div>
                      <Reveal
                        open={open === person.id}
                        id={`person-preview-${person.id}`}
                      >
                        <PersonPreview person={person} />
                      </Reveal>
                    </li>
                  ))}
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
      </section>
    </DirectoryPage>
  );
}

const verified = (person: Person) =>
  person.identity_status === "identifier_verified";

function PersonIdentity({
  person,
  roleScope,
}: {
  person: Person;
  roleScope: string;
}) {
  const { t } = useI18n();
  const name = person.full_name || t("Unnamed identity");
  const context = person.role_context;
  const companies = context?.companies.length
    ? context.companies.map((company) => company.name).join(" · ") +
      (context.company_count > 2
        ? t(" · +{count} more", { count: context.company_count - 2 })
        : "")
    : "";
  return (
    <Link className="dir-identity" to={`/people/${person.id}`}>
      <Monogram name={name} round />
      <span>
        <strong className="dir-clamp" title={name}>
          {name}
        </strong>
        {companies ? (
          <span className="entity-subline dir-clamp" title={companies}>
            {companies}
          </span>
        ) : (
          <span className="entity-subline dir-missing">
            {t("Company context not recorded")}
          </span>
        )}
        {roleScope === "all" && (
          <span className="entity-subline">
            {context?.has_current_role
              ? t("Current role record")
              : t("Historical source record")}
          </span>
        )}
      </span>
    </Link>
  );
}

function RoleMetric({ person }: { person: Person }) {
  const { t } = useI18n();
  const context = person.role_context;
  if (!context?.company_count) return <span className="dir-missing">—</span>;
  return (
    <span className="dir-metric">
      <strong>
        {t(
          context.company_count === 1 ? "{count} company" : "{count} companies",
          {
            count: formatCount(context.company_count),
          },
        )}
      </strong>
      {/* Role records matter only when they differ from the company count. */}
      {context.role_count != null &&
        context.role_count !== context.company_count && (
          <small>
            {t("{count} role records", {
              count: formatCount(context.role_count),
            })}
          </small>
        )}
    </span>
  );
}

/** Opened preview: saved roles and groups for this identity. GET only. */
function PersonPreview({ person }: { person: Person }) {
  const { t } = useI18n();
  const roles = useApi<Paginated<Directorship>>(
    `directorships/?person_id=${person.id}&page_size=4`,
  );
  const groups = useApi<Paginated<Cluster>>(
    `clusters/?person_id=${person.id}&page_size=3`,
  );
  const pending = <span className="dir-missing">{t("Loading…")}</span>;
  return (
    <div className="dir-preview">
      <section>
        <h3>{t("Directorship records")}</h3>
        {roles.loading ? (
          pending
        ) : roles.data?.results.length ? (
          <ul>
            {roles.data.results.map((role) => (
              <li key={role.id}>
                <Link
                  className="dir-clamp"
                  title={role.company.name}
                  to={`/companies/${role.company.id}`}
                >
                  {role.company.name}
                </Link>
                <small>
                  {role.is_current
                    ? t("Observed as current")
                    : t("Observed as inactive")}
                </small>
              </li>
            ))}
          </ul>
        ) : (
          <span className="dir-missing">
            {t("No directorship records saved")}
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
                  className="dir-clamp"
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
          <span className="dir-missing">
            {verified(person)
              ? t("Not in a saved group")
              : t("Unverified names do not connect companies")}
          </span>
        )}
      </section>
    </div>
  );
}
