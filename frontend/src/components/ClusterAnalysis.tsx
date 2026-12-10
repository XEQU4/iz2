import {
  ArrowUpRightIcon,
  BookOpenTextIcon,
  Building2Icon,
  ChevronDownIcon,
  CircleCheckIcon,
  InfoIcon,
  TargetIcon,
  ZapIcon,
} from "lucide-react";
import { useI18n, translate } from "../i18n";
import { useRef, type ReactNode, type RefObject } from "react";
import { Link } from "react-router-dom";
import type {
  AnalysisSnapshot,
  Explanation,
  ExplanationDocument,
  GraphNode,
  StrengthLevel,
} from "../lib/types";
import { formatDate, formatDateTime, formatTextAmounts } from "../lib/utils";
import {
  composedByModel,
  displayedDocument,
  explanationLanguageNote,
  SAVED_EXPLANATION_ID,
} from "../lib/explanations";
import { Badge } from "./ui";
import { LEVEL_LABELS } from "../lib/evidenceLabels";
import "./ClusterAnalysis.css";

const findingLabels: Record<string, string> = {
  shared_director: "Shared director",
  shared_owner: "Shared owner",
  mixed_person_roles: "Ownership and management connection",
  shared_address: "Shared address",
  shared_phone: "Shared phone number",
  shared_email: "Shared email address",
  company_arrears: "Reported company arrears",
  company_zero_arrears: "Dated zero-arrears result",
  stored_contract_summary: "Available procurement records",
  restricted_participant: "Register of unscrupulous participants",
  shared_customer: "Common procurement customer",
  kgd_status_list: "KGD lists of unreliable taxpayers",
};
const findingTarget = (id: string) => "explanation-finding-" + id;

function SavedFacts({
  document,
  factsRef,
}: {
  document: ExplanationDocument;
  factsRef: RefObject<HTMLDetailsElement | null>;
}) {
  useI18n();
  return (
    <details ref={factsRef} className="explanation-saved-facts">
      <summary>
        <BookOpenTextIcon aria-hidden="true" />
        <span>{translate("Saved evidence and facts")}</span>
        <small>
          {translate(
            document.findings.length === 1
              ? "{count} finding"
              : "{count} findings",
            { count: document.findings.length },
          )}
        </small>
        <ChevronDownIcon
          className="explanation-disclosure-arrow"
          aria-hidden="true"
        />
      </summary>
      <div className="explanation-facts-body">
        {document.findings.map((finding) => (
          <section
            className="explanation-finding"
            id={findingTarget(finding.finding_id)}
            key={finding.finding_id}
            tabIndex={-1}
          >
            <h3>{finding.title}</h3>
            <p>{formatTextAmounts(finding.fact)}</p>
            {finding.details?.length ? (
              <ul className="explanation-fact-details">
                {finding.details.map((detail, index) => (
                  <li key={index}>{detail}</li>
                ))}
              </ul>
            ) : null}
            {finding.meaning && (
              <p className="explanation-fact-context">{finding.meaning}</p>
            )}
            {finding.companies.length > 0 && (
              <div className="explanation-companies">
                {finding.companies.map((company) => (
                  <Link key={company.id} to={"/companies/" + company.id}>
                    {company.name}
                    <ArrowUpRightIcon aria-hidden="true" />
                  </Link>
                ))}
                {finding.additional_companies > 0 && (
                  <span>
                    {translate("and {count} more", {
                      count: finding.additional_companies,
                    })}
                  </span>
                )}
              </div>
            )}
            {finding.notes.length > 0 && (
              <details className="explanation-finding-limits">
                <summary>{translate("Evidence limits")}</summary>
                {finding.notes.map((note, index) => (
                  <p key={index}>{note}</p>
                ))}
              </details>
            )}
          </section>
        ))}
        {document.additional_findings > 0 && (
          <p>
            {translate(
              "{count} additional findings are included in the saved evidence.",
              { count: document.additional_findings },
            )}
          </p>
        )}
      </div>
    </details>
  );
}

export function SavedExplanation({
  explanation,
}: {
  explanation: Explanation | null;
}) {
  const { language } = useI18n();
  const factsRef = useRef<HTMLDetailsElement>(null);
  if (!explanation)
    return (
      <article
        id={SAVED_EXPLANATION_ID}
        tabIndex={-1}
        className="panel cluster-explanation cluster-explanation-empty"
      >
        <div className="cluster-review-card-heading">
          <span className="cluster-review-card-icon">
            <BookOpenTextIcon aria-hidden="true" />
          </span>
          <div>
            <h2>{translate("No saved explanation")}</h2>
          </div>
        </div>
        <p>
          {translate("No explanation is published for this analysis version.")}
        </p>
      </article>
    );
  const shown = displayedDocument(explanation, language);
  const languageNote = explanationLanguageNote(language, shown.language);
  const document = shown.document;
  const narrative = document?.narrative?.paragraphs.length
    ? document.narrative
    : null;
  const preparedClaims = document?.grounding_policy === "prepared-claims-1";
  const modelComposed = composedByModel(explanation);
  function evidenceLinks(ids: string[]) {
    if (!document) return null;
    const findings = Array.from(new Set(ids))
      .map((id) =>
        document.findings.find((finding) => finding.finding_id === id),
      )
      .filter((finding) => finding !== undefined);
    if (!findings.length) return null;
    return (
      <div
        className="explanation-references"
        aria-label={translate("Supporting saved evidence")}
      >
        {findings.map((finding) => (
          <a
            key={finding.finding_id}
            href={"#" + encodeURIComponent(findingTarget(finding.finding_id))}
            aria-label={translate("Read evidence for {title}", {
              title: finding.title,
            })}
            onClick={() => {
              if (factsRef.current) factsRef.current.open = true;
            }}
          >
            <BookOpenTextIcon aria-hidden="true" />
            {finding.title}
          </a>
        ))}
      </div>
    );
  }
  return (
    <article
      id={SAVED_EXPLANATION_ID}
      tabIndex={-1}
      className="panel cluster-explanation"
    >
      <header className="cluster-review-card-heading">
        <span className="cluster-review-card-icon">
          <BookOpenTextIcon aria-hidden="true" />
        </span>
        <div>
          <h2>
            {narrative
              ? preparedClaims
                ? translate("AI-assisted explanation")
                : translate("Saved AI explanation")
              : translate("Saved summary")}
          </h2>
          {/* Who wrote this saved text: a model, or the template when no model result was accepted. */}
          {modelComposed ? (
            <Badge tone="success" className="explanation-provider-label">
              <ZapIcon aria-hidden="true" />
              {translate("Composed by model {model}", {
                model: explanation.model || explanation.provider,
              })}
            </Badge>
          ) : (
            <Badge tone="amber" className="explanation-provider-label">
              <InfoIcon aria-hidden="true" />
              {translate("Template (model unavailable)")}
            </Badge>
          )}
        </div>
        <Badge tone="blue">{shown.language.toUpperCase()}</Badge>
      </header>
      {narrative && (
        <p className="explanation-language-note">
          {translate(
            preparedClaims
              ? "AI selected and ordered prepared statements. Their wording comes from saved facts and fixed rules."
              : "This saved AI text uses an earlier generation method. It has not been rechecked under the current prepared-statement policy.",
          )}
        </p>
      )}
      {languageNote && (
        <p className="explanation-language-note">
          <InfoIcon aria-hidden="true" /> {translate(languageNote)}
        </p>
      )}
      {document ? (
        <>
          {narrative ? (
            <div className="explanation-narrative">
              {narrative.paragraphs.map((paragraph, index) => (
                <section key={index}>
                  <p>{formatTextAmounts(paragraph.text)}</p>
                  {evidenceLinks(paragraph.finding_ids)}
                </section>
              ))}
            </div>
          ) : (
            <p className="explanation-summary">{document.summary}</p>
          )}
          <section
            className="explanation-next-checks"
            aria-labelledby="explanation-next-title"
          >
            <h3 id="explanation-next-title">
              <TargetIcon aria-hidden="true" />{" "}
              {translate("What to check next")}{" "}
            </h3>
            <ol>
              {narrative
                ? narrative.checks.map((check, index) => (
                    <li key={index}>
                      <p>{formatTextAmounts(check.text)}</p>
                      {evidenceLinks(check.finding_ids)}
                    </li>
                  ))
                : document.checks.map((text, index) => (
                    <li key={index}>{text}</li>
                  ))}
            </ol>
          </section>
          <SavedFacts document={document} factsRef={factsRef} />
          <details className="explanation-coverage">
            <summary>
              <InfoIcon aria-hidden="true" />
              <span>{translate("Data coverage and missing checks")}</span>
              <ChevronDownIcon
                className="explanation-disclosure-arrow"
                aria-hidden="true"
              />
            </summary>
            <ul>
              {document.coverage.map((text, index) => (
                <li key={index}>{text}</li>
              ))}
            </ul>
          </details>
          {!narrative && (
            <p className="explanation-conclusion">{document.conclusion}</p>
          )}
        </>
      ) : (
        <div className="legacy-explanation">
          {explanation.text.split(/\n{2,}/).map((paragraph, index) => (
            <p key={index}>{paragraph}</p>
          ))}
        </div>
      )}
      <footer className="explanation-source">
        <span>
          <CircleCheckIcon aria-hidden="true" /> {translate("Saved")}{" "}
          {formatDate(explanation.created_at)}
        </span>
        <span>
          {explanation.status === "fallback"
            ? translate("Saved template fallback")
            : narrative
              ? preparedClaims
                ? translate("AI-selected prepared statements")
                : translate("Saved AI text · earlier method")
              : explanation.provider === "template"
                ? translate("Prepared from saved facts")
                : translate("Saved model-assisted summary")}
        </span>
        {narrative && (
          <span className="explanation-model-name">
            {explanation.provider}
            {explanation.model ? " · " + explanation.model : ""}
          </span>
        )}
        {explanation.status === "fallback" && (
          <p className="explanation-fallback-note">
            {" "}
            {translate(
              "No AI result was accepted. This explanation uses the saved factual summary. Remaining gaps are listed under Data coverage and missing checks.",
            )}{" "}
          </p>
        )}
      </footer>
      <details className="cluster-technical">
        <summary>{translate("Explanation metadata")}</summary>
        <dl>
          <div>
            <dt>{translate("Provider")}</dt>
            <dd>
              {explanation.provider}
              {explanation.model ? " · " + explanation.model : ""}
            </dd>
          </div>
          <div>
            <dt>{translate("Status")}</dt>
            <dd>{translate(explanation.status)}</dd>
          </div>
          <div>
            <dt>{translate("Prompt version")}</dt>
            <dd>{explanation.prompt_version}</dd>
          </div>
          {document?.grounding_policy && (
            <div>
              <dt>{translate("Wording policy")}</dt>
              <dd>{document.grounding_policy}</dd>
            </div>
          )}
          <div>
            <dt>{translate("Saved")}</dt>
            <dd>{formatDateTime(explanation.created_at)}</dd>
          </div>
        </dl>
      </details>
    </article>
  );
}

/** A card heading with its last word in the accent colour. */
export function ReviewPriority({
  analysis,
  explanation,
  companies,
  loading,
  unavailable,
  strength,
  children,
}: {
  analysis: AnalysisSnapshot | null | undefined;
  explanation: Explanation | null;
  companies: GraphNode[];
  loading: boolean;
  unavailable: boolean;
  /** The group's evidence level from the saved graph, the same as the strength panel. */
  strength?: StrengthLevel | null;
  children: ReactNode;
}) {
  const { language } = useI18n();
  const breakdown = analysis?.metrics.score_breakdown ?? [];
  // Contact findings share one category: only the strongest one earns points.
  const credited = new Set(breakdown.map((item) => item.finding_id));
  const uncredited = (analysis?.findings ?? []).filter(
    (finding) =>
      finding.dimension === "relationship" &&
      finding.candidate_contribution > 0 &&
      !credited.has(finding.id),
  );
  const score = analysis?.metrics.review_priority;
  return (
    <aside className="panel cluster-analysis-summary">
      <header className="cluster-review-card-heading">
        <span className="cluster-review-card-icon">
          <TargetIcon aria-hidden="true" />
        </span>
        <div>
          <h2>{translate("Review priority")}</h2>
        </div>
      </header>
      <p className="priority-purpose">
        {" "}
        {translate("A guide to which connections deserve a closer look.")}{" "}
      </p>
      {analysis ? (
        <>
          <div className="priority-score">
            <strong>
              {score}
              <span>/100</span>
            </strong>
            <small>{translate("Manual review index")}</small>
          </div>
          <div className="priority-track" aria-hidden="true">
            <span
              style={{ width: Math.max(0, Math.min(100, score ?? 0)) + "%" }}
            />
          </div>
          <p className="priority-interpretation">
            <InfoIcon aria-hidden="true" />
            <span>
              {" "}
              {translate(
                "Points come from saved facts and fixed rules. They are not a percentage chance of wrongdoing.",
              )}{" "}
            </span>
          </p>
          <p className="priority-difference">
            {translate(
              "Review priority orders groups for manual review; evidence strength says how directly saved facts link the companies. They are different measures.",
            )}
          </p>
          <section className="priority-contributions">
            <h3>{translate("What adds points")}</h3>
            {breakdown.length ? (
              <ul>
                {breakdown.map((item) => {
                  const finding = analysis.findings.find(
                    (entry) => entry.id === item.finding_id,
                  );
                  const label =
                    displayedDocument(
                      explanation,
                      language,
                    ).document?.score.items.find(
                      (entry) => entry.finding_id === item.finding_id,
                    )?.label ||
                    (finding
                      ? findingLabels[finding.code] ||
                        finding.code.replaceAll("_", " ")
                      : translate("Saved finding"));
                  return (
                    <li key={item.finding_id}>
                      <span>
                        {language !== "en" &&
                        finding &&
                        findingLabels[finding.code]
                          ? translate(findingLabels[finding.code])
                          : label}
                      </span>
                      <strong>
                        +{item.points}
                        <small> {translate("points")}</small>
                      </strong>
                    </li>
                  );
                })}
              </ul>
            ) : (
              <p>
                {translate(
                  "No credited finding is listed in this saved analysis.",
                )}
              </p>
            )}
            {!!uncredited.length && (
              <ul className="priority-uncredited">
                {uncredited.map((finding) => (
                  <li key={finding.id}>
                    <span>
                      {translate(
                        findingLabels[finding.code] ||
                          finding.code.replaceAll("_", " "),
                      )}
                      <small>
                        {translate(
                          "Shared contacts count once: only the strongest contact type adds points.",
                        )}
                      </small>
                    </span>
                    <strong>
                      +0
                      <small> {translate("points")}</small>
                    </strong>
                  </li>
                ))}
              </ul>
            )}
          </section>
          <dl className="analysis-metrics">
            <div>
              <dt>
                {" "}
                {translate("Relationship strength")}{" "}
                <small>
                  {translate("Strength of the saved connection evidence")}
                </small>
              </dt>
              <dd className="is-text">
                {strength
                  ? translate(LEVEL_LABELS[strength])
                  : translate("Not established")}
              </dd>
            </div>
            <div>
              <dt>
                {" "}
                {translate("Behavioural risk")}{" "}
                <small>
                  {translate("A separate assessment from relationships")}
                </small>
              </dt>
              <dd
                className={
                  analysis.metrics.behavioural_risk === null
                    ? "is-text"
                    : undefined
                }
              >
                {analysis.metrics.behavioural_risk === null
                  ? translate("Not assessable")
                  : analysis.metrics.behavioural_risk + "/100"}
              </dd>
            </div>
            <div>
              <dt>
                {" "}
                {translate("Fresh arrears checks")}{" "}
                <small>{translate("Successful current company checks")}</small>
              </dt>
              <dd>
                {analysis.metrics.fresh_arrears_checks}
                <small>/{analysis.metrics.company_count}</small>
              </dd>
            </div>
          </dl>
          <p className="priority-evidence-date">
            {" "}
            {translate("Evidence date")}{" "}
            <strong>{formatDate(analysis.as_of)}</strong>
          </p>
        </>
      ) : (
        <div className="priority-unavailable">
          <ZapIcon aria-hidden="true" />
          <strong>
            {loading
              ? translate("Loading saved analysis")
              : unavailable
                ? translate("Score unavailable")
                : translate("Not calculated")}
          </strong>
          <p>
            {unavailable
              ? translate("Retry the analysis read to view saved rule results.")
              : loading
                ? translate("Reading the saved rule result for this graph.")
                : translate(
                    "This graph has no saved review-priority result to display yet.",
                  )}
          </p>
        </div>
      )}
      <details className="priority-companies" open={companies.length <= 6}>
        <summary>
          <Building2Icon aria-hidden="true" />
          <span>{translate("Companies")}</span>
          <strong>{companies.length}</strong>
        </summary>
        <ul className="analysis-company-list">
          {companies.map((company) => (
            <li key={company.id}>
              {company.company_id ? (
                <Link to={"/companies/" + company.company_id}>
                  {company.name}
                  <ArrowUpRightIcon aria-hidden="true" />
                </Link>
              ) : (
                company.name
              )}
            </li>
          ))}
        </ul>
      </details>
      {children}
    </aside>
  );
}
