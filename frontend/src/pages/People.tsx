import { useI18n } from "../i18n";
import { useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { ArrowRightIcon, PersonIcon } from "@radix-ui/react-icons";
import { useApi } from "../lib/api";
import type { Paginated, Person } from "../lib/types";
import {
  EntityPagination,
  EntityState,
  FilterActions,
  rowStyle,
  validPage,
} from "./Companies";
import {
  Clamp,
  DirectoryPage,
  DirectoryResultsHead,
} from "../components/design/DirectoryPage";
import { Dropdown } from "../components/forms/Dropdown";
import { SearchField } from "../components/forms/SearchField";
import { useDecorationActive } from "../components/motion/useDecorationActive";
import "./entities.css";
import "./directory.css";

export function People() {
  const { t } = useI18n();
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
  const { data, loading, error, reload } = useApi<Paginated<Person>>(
    `people/?${query}`,
  );
  function update(key: string, value: string) {
    const next = new URLSearchParams(params);
    value ? next.set(key, value) : next.delete(key);
    next.delete("page");
    setParams(next);
  }
  const results = data?.results ?? [];
  const verified = (person: Person) =>
    person.identity_status === "identifier_verified";
  // Unverified identities always carry their caution; the verified badge is
  // drawn only when the shown rows mix both states.
  const mixedIdentity =
    results.some(verified) && results.some((person) => !verified(person));
  const showIdentity = results.some((person) => !verified(person));
  const filtered = !!(search || verification !== "true" || roleScope === "all");
  return (
    <DirectoryPage
      rootRef={decoration.ref}
      decorative={decoration.active}
      className="entity-page directory-page people-directory-page"
      kicker={t("People and roles")}
      title={t("Follow the people behind the companies.")}
      accent={t("behind the companies")}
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
        count={error ? null : data?.count}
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
      />
      <section className="panel entity-directory" aria-label={t("People")}>
        <EntityState
          loading={loading}
          error={error}
          empty={!!data && !data.results.length}
          onRetry={reload}
          emptyTitle={t("No saved identities match")}
          emptyText={t("Try another name or clear the identity filter.")}
        />
        {!loading && !error && !!results.length && (
          <>
            <div
              className="table-scroll directory-results"
              tabIndex={0}
              role="region"
              aria-label={t("People results")}
            >
              <table className="data-table entity-table" role="table">
                <thead role="rowgroup">
                  <tr role="row">
                    <th scope="col" role="columnheader">
                      {t("Person")}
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
                    <tr
                      role="row"
                      key={person.id}
                      className="dir-row"
                      style={rowStyle(index)}
                    >
                      <td role="cell" data-label={t("Person")}>
                        <Link
                          className="entity-name-link"
                          to={`/people/${person.id}`}
                        >
                          <span
                            className="entity-company-symbol entity-person-avatar"
                            aria-hidden="true"
                          >
                            <PersonIcon />
                          </span>
                          <span className="directory-identity">
                            <Clamp
                              as="strong"
                              text={person.full_name || t("Unnamed identity")}
                            />
                            {person.role_context?.companies.length ? (
                              <Clamp
                                className="entity-subline"
                                text={
                                  person.role_context.companies
                                    .map((company) => company.name)
                                    .join(" · ") +
                                  (person.role_context.company_count > 2
                                    ? t(" · +{count} more", {
                                        count:
                                          person.role_context.company_count - 2,
                                      })
                                    : "")
                                }
                              />
                            ) : (
                              <span className="entity-subline dir-missing">
                                {t("Company context not recorded")}
                              </span>
                            )}
                            {roleScope === "all" && (
                              <span className="entity-subline">
                                {person.role_context?.has_current_role
                                  ? t("Current role record")
                                  : t("Historical source record")}
                              </span>
                            )}
                          </span>
                        </Link>
                      </td>
                      {showIdentity && (
                        <td role="cell" data-label={t("Identity evidence")}>
                          {!verified(person) ? (
                            <span className="dir-badge dir-badge--neutral">
                              {t("Unverified identity")}
                            </span>
                          ) : (
                            mixedIdentity && (
                              <span className="dir-badge dir-badge--success">
                                {t("Identifier verified")}
                              </span>
                            )
                          )}
                        </td>
                      )}
                      <td role="cell" className="directory-action-cell">
                        <Link
                          className="entity-row-open"
                          to={`/people/${person.id}`}
                          aria-label={t("Open {name}", {
                            name: person.full_name,
                          })}
                        >
                          <span className="directory-open-label">
                            {t("Open person")}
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
