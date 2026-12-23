import { LinkIcon } from "lucide-react";
import { useI18n } from "../i18n";
import { Fragment, useEffect, useState, type ReactNode } from "react";
import { cleanName, shortRegion, titleCase } from "../lib/names";
import { Link, useSearchParams } from "react-router-dom";
import { useApi } from "../lib/api";
import { formatCount } from "../lib/utils";
import { clusterCompanyTitle } from "../lib/clusterDirectory";
import type { Cluster, Directorship, Paginated, Person } from "../lib/types";
import {
  DirectorySkeleton,
  ExpandToggle,
  Monogram,
  OpenButton,
  Reveal,
  usePreview,
  SortHeader,
  ViewToggle,
  useHeldData,
  useViewMode,
} from "../components/design/DirectoryKit";
import { BorderGlow } from "../components/design/BorderGlow";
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

/** The title's accent word in each interface language. */
const ACCENT = {
  "en-US": "people",
  "ru-RU": "людей",
  "kk-KZ": "адамдарды",
} as const;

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
  const preview = usePreview<number>(path);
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
  // The company count says something only when some person has several.
  const showCount = results.some(
    (person) => (person.role_context?.company_count ?? 0) > 1,
  );
  // Region or groups fill the space right of the name when any row has one.
  const showPlace = results.some(
    (person) => personRegion(person) || personGroups(person) > 0,
  );
  const columns =
    2 + Number(showPlace) + Number(showCount) + Number(showIdentity);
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
        open={preview.isOpen(person.id)}
        controls={`person-preview-${person.id}`}
        label={t("Preview {name}", { name: titleCase(person.full_name) })}
        onToggle={() => preview.toggle(person.id)}
      />
      <OpenButton
        to={`/people/${person.id}`}
        label={t("Open {name}", { name: titleCase(person.full_name) })}
      />
    </span>
  );
  return (
    <DirectoryPage
      rootRef={decoration.ref}
      decorative={decoration.active}
      className="entity-page directory-page people-directory-page"
      kicker={t("People and roles")}
      title={t("Follow the people behind the companies.")}
      accent={ACCENT[locale]}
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
                        {showPlace && (
                          <th scope="col" role="columnheader">
                            {t("Region and groups")}
                          </th>
                        )}
                        {showCount && (
                          <th scope="col" role="columnheader">
                            {t("Companies")}
                          </th>
                        )}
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
                            data-open={preview.isOpen(person.id) || undefined}
                            style={rowStyle(index)}
                          >
                            <td role="cell" data-label={t("Person")}>
                              <PersonIdentity
                                person={person}
                                roleScope={roleScope}
                              />
                            </td>
                            {showPlace && (
                              <td
                                role="cell"
                                data-label={t("Region and groups")}
                                data-empty={
                                  (!personRegion(person) &&
                                    !personGroups(person)) ||
                                  undefined
                                }
                              >
                                <PersonPlace person={person} />
                              </td>
                            )}
                            {showCount && (
                              <td
                                role="cell"
                                data-label={t("Companies")}
                                data-empty={
                                  (person.role_context?.company_count ?? 0) <=
                                    1 || undefined
                                }
                              >
                                <RoleMetric person={person} />
                              </td>
                            )}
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
                          {preview.isMounted(person.id) && (
                            <tr className="dir-preview-row">
                              <td colSpan={columns}>
                                <Reveal
                                  open={preview.isOpen(person.id)}
                                  id={`person-preview-${person.id}`}
                                  onClosed={() => preview.closed(person.id)}
                                >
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
                    <BorderGlow
                      as="li"
                      className="dir-card"
                      key={person.id}
                      style={rowStyle(index)}
                    >
                      <PersonIdentity
                        person={person}
                        roleScope={roleScope}
                        card
                      />
                      <PersonCardBody
                        person={person}
                        badge={showIdentity && identityBadge(person)}
                      />
                      <div className="dir-card__foot">
                        <PersonRegion person={person} />
                        {actions(person)}
                      </div>
                      <Reveal
                        open={preview.isOpen(person.id)}
                        id={`person-preview-${person.id}`}
                        onClosed={() => preview.closed(person.id)}
                      >
                        <PersonPreview person={person} />
                      </Reveal>
                    </BorderGlow>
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

// Graph legends call a director "Руководитель"; rows use the user's wording.
const ROLE_LABELS = {
  en: { director: "Director", owner: "Founder" },
  ru: { director: "Директор", owner: "Учредитель" },
  kk: { director: "Басшы", owner: "Құрылтайшы" },
} as const;

/**
 * Name in title case (the saved spelling stays in the tooltip) over one line:
 * role and company.
 */
function PersonIdentity({
  person,
  roleScope,
  card = false,
}: {
  person: Person;
  roleScope: string;
  /** Cards show the company in full below, so the line keeps only the role. */
  card?: boolean;
}) {
  const { t, language } = useI18n();
  const labels = ROLE_LABELS[language];
  const saved = person.full_name || t("Unnamed identity");
  const name = titleCase(saved);
  const context = person.role_context;
  const first = context?.companies[0];
  const role = first
    ? [
        (first.roles ?? []).map((kind) => labels[kind]).join(", "),
        card ? "" : cleanName(first.name),
      ]
        .filter(Boolean)
        .join(" · ")
    : "";
  return (
    <Link className="dir-identity" to={`/people/${person.id}`}>
      <Monogram name={name} round />
      <span>
        <strong className={card ? "dir-clamp" : "dir-ellipsis"} title={saved}>
          {name}
        </strong>
        {role ? (
          <span className="entity-subline dir-ellipsis" title={first?.name}>
            {role}
          </span>
        ) : (
          <span className="entity-subline dir-missing">
            {t("Company context not recorded")}
          </span>
        )}
        {roleScope === "all" && (
          <span className="entity-subline dir-ellipsis">
            {context?.has_current_role
              ? t("Current role record")
              : t("Historical source record")}
          </span>
        )}
      </span>
    </Link>
  );
}

const personRegion = (person: Person) =>
  person.role_context?.companies[0]?.region || "";
const personGroups = (person: Person) =>
  person.role_context?.related_group_count ?? 0;

/** Groups as a chip to the person's group section; an empty count shows nothing. */
function PersonGroups({ person }: { person: Person }) {
  const { t } = useI18n();
  const count = personGroups(person);
  if (!count) return null;
  return (
    <Link
      className="dir-link-count"
      to={`/people/${person.id}#related-groups`}
      aria-label={t("{count} relationship groups", { count })}
      title={t("{count} relationship groups", { count })}
    >
      <LinkIcon aria-hidden="true" />
      {formatCount(count)}
    </Link>
  );
}

/** The first company's region, shortened, with the saved text as tooltip. */
function PersonRegion({ person }: { person: Person }) {
  const region = personRegion(person);
  if (!region) return <span />;
  return (
    <span className="dir-card__meta dir-ellipsis" title={region}>
      {shortRegion(region)}
    </span>
  );
}

/** Right of the name in the list: group chip and region. */
function PersonPlace({ person }: { person: Person }) {
  return (
    <span className="dir-place">
      <PersonGroups person={person} />
      <PersonRegion person={person} />
    </span>
  );
}

/** Card body: the company in full, then groups and company count. */
function PersonCardBody({
  person,
  badge,
}: {
  person: Person;
  badge: ReactNode;
}) {
  const { t } = useI18n();
  const context = person.role_context;
  const first = context?.companies[0];
  const more = (context?.company_count ?? 0) - 1;
  const chips = personGroups(person) > 0 || more > 0 || !!badge;
  if (!first && !chips) return null;
  return (
    <div className="dir-card__body">
      {first && (
        <Link
          className="dir-card__company"
          to={`/companies/${first.id}`}
          title={first.name}
        >
          {cleanName(first.name)}
        </Link>
      )}
      {chips && (
        <span className="dir-card__chips">
          <PersonGroups person={person} />
          {more > 0 && (
            <span className="dir-chip-quiet">
              {t("+{count} more companies", { count: more })}
            </span>
          )}
          {badge}
        </span>
      )}
    </div>
  );
}

/** A chip only when the person appears in several companies. */
function RoleMetric({ person }: { person: Person }) {
  const { t } = useI18n();
  const count = person.role_context?.company_count ?? 0;
  if (count <= 1) return null;
  const names = person
    .role_context!.companies.map((company) => cleanName(company.name))
    .join(" · ");
  return (
    <span className="dir-chip" title={names}>
      {t("{count} companies", { count: formatCount(count) })}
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
                  className="dir-ellipsis"
                  title={role.company.name}
                  to={`/companies/${role.company.id}`}
                >
                  {cleanName(role.company.name)}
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
