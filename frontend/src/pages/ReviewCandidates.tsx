import { useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { useI18n } from "../i18n";
import { formatDate, useApi } from "../lib/api";
import { companyNameParts } from "../lib/names";
import type { Paginated, ReviewCandidate } from "../lib/types";
import { formatShortDate } from "../lib/utils";
import { useHeldData } from "../components/design/DirectoryKit";
import {
  DirectoryPage,
  DirectoryResultsHead,
} from "../components/design/DirectoryPage";
import { Dropdown } from "../components/forms/Dropdown";
import { SearchField } from "../components/forms/SearchField";
import { useDecorationActive } from "../components/motion/useDecorationActive";
import {
  EntityPagination,
  EntityState,
  FilterActions,
  rowStyle,
  validPage,
} from "./Companies";
import "./entities.css";
import "./directory.css";

const CONTACT_LABELS = {
  address: "Shared address",
  phone: "Shared phone",
  email: "Shared email",
} as const;

/**
 * Shared contacts below the group rule. They are listed for manual review
 * only: no review priority, no group, and no claim of affiliation.
 */
/** The title's accent word in each interface language. */
const ACCENT = {
  "en-US": "review",
  "ru-RU": "проверку",
  "kk-KZ": "Тексеруге",
} as const;

export function ReviewCandidates() {
  const { t, locale } = useI18n();
  const decoration = useDecorationActive<HTMLDivElement>();
  const [params, setParams] = useSearchParams();
  const page = validPage(params.get("page"));
  const search = (params.get("search") || "").slice(0, 100);
  const kind = ["address", "phone", "email"].includes(
    params.get("contact_type") || "",
  )
    ? params.get("contact_type")!
    : "";
  const active = params.get("active") === "false" ? "false" : "true";
  const [draft, setDraft] = useState(search);
  useEffect(() => setDraft(search), [search]);
  const query = new URLSearchParams({
    page: String(page),
    page_size: "25",
    active,
  });
  if (search) query.set("search", search);
  if (kind) query.set("contact_type", kind);
  const path = `review-candidates/?${query}`;
  const { data, loading, error, reload } =
    useApi<Paginated<ReviewCandidate>>(path);
  const held = useHeldData(data, path);
  function update(key: string, value: string) {
    const next = new URLSearchParams(params);
    value ? next.set(key, value) : next.delete(key);
    next.delete("page");
    setParams(next);
  }
  const filtered = !!(search || kind || active === "false");
  const results = held.data?.results ?? [];
  return (
    <DirectoryPage
      rootRef={decoration.ref}
      decorative={decoration.active}
      className="entity-page directory-page candidates-directory-page"
      kicker={t("Weak signals")}
      title={t("Candidates for review.")}
      accent={ACCENT[locale]}
      lede={
        <>
          {t(
            "Companies that share a single contact type. This is a weak signal: it does not form a group and has no review priority.",
          )}{" "}
          <Link to="/clusters">{t("Back to relationship groups")}</Link>
        </>
      }
      toolsTitle={t("Search and filters")}
      toolsLabel={t("Filter review candidates")}
      resultsTitle={t("Candidate list")}
      footnote={t(
        "A group needs a verified shared person, or two different contact types shared by the same pair of suppliers. A shared office, registration agent or accountant often explains a single match.",
      )}
      tools={
        <>
          <SearchField
            id="candidate-search"
            label={t("Search candidates by company, BIN or contact")}
            value={draft}
            onChange={setDraft}
            onSubmit={(value) => update("search", value.trim())}
            placeholder={t("Company, BIN or contact")}
            buttonLabel={t("Search")}
          />
          <div className="dir-filters">
            <Dropdown
              label={t("Contact type")}
              value={kind}
              onChange={(value) => update("contact_type", value)}
              options={[
                { value: "", label: t("All contact types") },
                { value: "address", label: t("Shared address") },
                { value: "phone", label: t("Shared phone") },
                { value: "email", label: t("Shared email") },
              ]}
            />
            <Dropdown
              label={t("Candidate state")}
              value={active}
              onChange={(value) =>
                update("active", value === "true" ? "" : value)
              }
              options={[
                { value: "true", label: t("Current candidates") },
                { value: "false", label: t("No longer applying") },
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
        title={t("Candidates for review")}
        count={error ? null : held.data?.count}
        status={loading ? t("Reading saved records…") : null}
        note={t("Weak signal: listed for manual checking only.")}
      />
      <section className="dir-cards-panel" aria-label={t("Candidate list")}>
        <EntityState
          loading={loading && !held.data}
          error={error}
          empty={!!data && !data.results.length}
          onRetry={reload}
          emptyTitle={t("No candidates match these filters")}
          emptyText={t("This list only covers saved records.")}
        />
        {!error && !!results.length && (
          <>
            <ul
              className="dir-cards"
              aria-label={t("Candidate list")}
              data-stale={held.stale || undefined}
            >
              {results.map((candidate, index) => (
                <li
                  className="dir-card candidate-card"
                  key={candidate.id}
                  style={rowStyle(index)}
                >
                  <div className="dir-card__chips">
                    <span className="dir-method candidate-weak">
                      {t("Weak signal")}
                    </span>
                    <span className="dir-method">
                      {t(CONTACT_LABELS[candidate.contact_type])}
                    </span>
                    {!candidate.is_active && (
                      <span className="dir-method dir-missing">
                        {t("No longer applies")}
                      </span>
                    )}
                  </div>
                  <strong className="candidate-value" title={candidate.value}>
                    {candidate.value}
                  </strong>
                  <ul className="candidate-companies">
                    {candidate.companies.map((company) => (
                      <li key={company.id}>
                        <Link
                          to={`/companies/${company.id}`}
                          title={company.name}
                        >
                          {companyNameParts(company.name).display ||
                            company.bin}
                        </Link>{" "}
                        <span className="entity-mono">{company.bin}</span>
                        {company.city && <> · {company.city}</>}
                      </li>
                    ))}
                  </ul>
                  <div className="dir-card__foot">
                    <span title={formatDate(candidate.first_seen_at)}>
                      {t("Listed since {date}", {
                        date: formatShortDate(candidate.first_seen_at),
                      })}
                    </span>
                    <span>
                      {t("{count} companies", {
                        count: candidate.company_count,
                      })}
                    </span>
                  </div>
                </li>
              ))}
            </ul>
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
