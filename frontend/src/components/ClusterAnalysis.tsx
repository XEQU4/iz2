import {
  ArrowUpRightIcon,
  Building2Icon,
  InfoIcon,
  LinkIcon,
  MailIcon,
  MapPinIcon,
  PhoneIcon,
  UserRoundIcon,
  type LucideIcon,
  ZapIcon,
} from "lucide-react";
import { useI18n, translate } from "../i18n";
import { type ReactNode } from "react";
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
import { companyNameParts } from "../lib/names";
import {
  FINDING_LABELS as findingLabels,
  LEVEL_LABELS,
  findingLabel,
} from "../lib/evidenceLabels";

type Finding = ExplanationDocument["findings"][number];
type Claim = { text: string; finding_ids: string[] };

const REASON_ICONS: Record<string, LucideIcon> = {
  shared_director: UserRoundIcon,
  shared_owner: UserRoundIcon,
  mixed_person_roles: UserRoundIcon,
  shared_address: MapPinIcon,
  shared_phone: PhoneIcon,
  shared_email: MailIcon,
};
/** One such reason alone: a verified person is strong, a contact is weak. */
const REASON_LEVEL: Record<string, StrengthLevel> = {
  shared_director: "strong",
  shared_owner: "strong",
  mixed_person_roles: "strong",
  shared_address: "weak",
  shared_phone: "weak",
  shared_email: "weak",
};

/**
 * The first sentence and the rest of a saved text; nothing is reworded. A full
 * stop after an initial, an abbreviation or inside quotes does not end it.
 */
export function splitLead(text: string): [lead: string, rest: string] {
  const ends = /(?:\p{L}{3,}|["»)\d])[.!?](?=\s+["«]?\p{Lu})/gu;
  for (const match of text.matchAll(ends)) {
    const end = match.index + match[0].length;
    const lead = text.slice(0, end);
    const open = (lead.match(/"/g) ?? []).length % 2;
    if (!open && lead.split("«").length === lead.split("»").length)
      return [lead, text.slice(end).trim()];
  }
  return [text, ""];
}

function Companies({ finding }: { finding: Finding }) {
  if (!finding.companies.length) return null;
  return (
    <p className="reason-companies">
      {finding.companies.map((company) => (
        <Link
          key={company.id}
          to={"/companies/" + company.id}
          title={company.name}
        >
          {companyNameParts(company.name).display}
        </Link>
      ))}
      {finding.additional_companies > 0 && (
        <span>
          {translate("and {count} more", {
            count: finding.additional_companies,
          })}
        </span>
      )}
    </p>
  );
}

/** The saved fact behind a reason, with its details and limits. */
function Fact({
  finding,
  told = false,
}: {
  finding: Finding;
  /** A prepared statement above already says the fact itself. */
  told?: boolean;
}) {
  return (
    <>
      {!told && <p>{formatTextAmounts(finding.fact)}</p>}
      {!!finding.details?.length && (
        <ul>
          {finding.details.map((detail, index) => (
            <li key={index}>{detail}</li>
          ))}
        </ul>
      )}
      {[finding.meaning, ...finding.notes]
        .filter(Boolean)
        .map((note, index) => (
          <p className="reason-note" key={index}>
            {note}
          </p>
        ))}
    </>
  );
}

/** One reason: what is shared and by whom, and what to check about it. */
function Reason({
  findings,
  text,
  checks,
  code,
  everyone,
  prepared,
}: {
  findings: Finding[];
  everyone: (id: string) => boolean;
  prepared: boolean;
  /** The saved explanation of this reason. */
  text?: string;
  checks: string[];
  code: (id: string) => string | undefined;
}) {
  const known = code(findings[0].finding_id) ?? "";
  const Icon = REASON_ICONS[known] ?? LinkIcon;
  const level = REASON_LEVEL[known];
  const leads = checks.map((check) => splitLead(formatTextAmounts(check)));
  return (
    <li className="reason">
      <span className="reason-icon">
        <Icon aria-hidden="true" />
      </span>
      <div className="reason-what">
        <h3>{findings.map((finding) => finding.title).join(" · ")}</h3>
        {level && (
          <span className="cluster-strength-level" data-strength={level}>
            {translate(LEVEL_LABELS[level])}
          </span>
        )}
        {everyone(findings[0].finding_id) ? (
          <p className="reason-companies">
            {translate("All companies of the group")}
          </p>
        ) : (
          <Companies finding={findings[0]} />
        )}
      </div>
      {leads.length > 0 && (
        <div className="reason-check">
          <h4>{translate("What to check")}</h4>
          {leads.map(([lead], index) => (
            <p key={index}>{lead}</p>
          ))}
        </div>
      )}
      <details className="reason-more">
        <summary>{translate("In detail")}</summary>
        {text && <p className="reason-text">{formatTextAmounts(text)}</p>}
        {leads.map(([, rest], index) => rest && <p key={index}>{rest}</p>)}
        {findings.map((finding) => (
          <Fact key={finding.finding_id} finding={finding} told={prepared} />
        ))}
      </details>
    </li>
  );
}

export function SavedExplanation({
  explanation,
  analysis,
}: {
  explanation: Explanation | null;
  /** Names the kind of each finding; without it they carry no icon or strength. */
  analysis?: AnalysisSnapshot | null;
}) {
  const { language } = useI18n();
  if (!explanation)
    return (
      <article
        id={SAVED_EXPLANATION_ID}
        tabIndex={-1}
        className="gp-card cluster-explanation cluster-explanation-empty"
      >
        <h2>{translate("No saved explanation")}</h2>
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
  const model = explanation.model || explanation.provider;
  const code = (id: string) =>
    analysis?.findings.find((finding) => finding.id === id)?.code;

  const everyone = (id: string) => {
    const members = analysis?.findings.find((finding) => finding.id === id)
      ?.company_ids.length;
    return !!members && members === analysis?.metrics.company_count;
  };

  // Each paragraph of the saved text explains one reason; the saved checks that
  // cite the same facts stand beside it.
  const all = document?.findings ?? [];
  const cited = (claim: Claim) =>
    all.filter((finding) => claim.finding_ids.includes(finding.finding_id));
  const used = new Set<string>();
  const waiting = new Set(narrative?.checks ?? []);
  const loose: string[] = [];
  const reasons: { findings: Finding[]; text?: string; checks: string[] }[] =
    [];
  for (const paragraph of narrative?.paragraphs ?? []) {
    const findings = cited(paragraph).filter(
      (finding) => !used.has(finding.finding_id),
    );
    if (!findings.length) {
      loose.push(paragraph.text);
      continue;
    }
    const ids = findings.map((finding) => finding.finding_id);
    ids.forEach((id) => used.add(id));
    const checks = [...waiting].filter((check) =>
      check.finding_ids.some((id) => ids.includes(id)),
    );
    checks.forEach((check) => waiting.delete(check));
    reasons.push({
      findings,
      text: paragraph.text,
      checks: checks.map((check) => check.text),
    });
  }
  if (!narrative)
    for (const finding of all) {
      const kind = code(finding.finding_id);
      if (kind && !REASON_LEVEL[kind]) continue;
      used.add(finding.finding_id);
      reasons.push({ findings: [finding], checks: [] });
    }
  const rest = all.filter((finding) => !used.has(finding.finding_id));
  const checks = narrative
    ? [...waiting].map((check) => check.text)
    : (document?.checks ?? []);

  return (
    <article
      id={SAVED_EXPLANATION_ID}
      tabIndex={-1}
      className="gp-card cluster-explanation"
    >
      <header className="reason-head">
        <h2>{translate("Why these companies are linked")}</h2>
        {/* Who chose this saved text: a model, or the template without one. */}
        <p>
          {composedByModel(explanation)
            ? translate("Composed by model {model}", { model })
            : translate("Template (model unavailable)")}
          {" · "}
          {formatDate(explanation.created_at)}
        </p>
      </header>
      {languageNote && (
        <p className="explanation-language-note">
          <InfoIcon aria-hidden="true" /> {translate(languageNote)}
        </p>
      )}
      {!document && (
        <div className="legacy-explanation">
          {explanation.text.split(/\n{2,}/).map((paragraph, index) => (
            <p key={index}>{paragraph}</p>
          ))}
        </div>
      )}
      {document && !narrative && (
        <p className="explanation-summary">{document.summary}</p>
      )}
      {loose.map((text, index) => (
        <p className="explanation-summary" key={index}>
          {formatTextAmounts(text)}
        </p>
      ))}
      {reasons.length > 0 && (
        <ul className="reasons">
          {reasons.map((reason) => (
            <Reason
              key={reason.findings[0].finding_id}
              {...reason}
              code={code}
              everyone={everyone}
              prepared={preparedClaims && !!reason.text}
            />
          ))}
        </ul>
      )}
      {checks.length > 0 && (
        <section className="reason-checks">
          <h3>
            {translate(narrative ? "Also worth checking" : "What to check")}
          </h3>
          <ul>
            {checks.map((text, index) => (
              <li key={index}>{formatTextAmounts(text)}</li>
            ))}
          </ul>
        </section>
      )}
      <details className="cluster-technical explanation-about">
        <summary>
          {translate("Data gaps and where the text comes from")}
        </summary>
        {document && (
          <section>
            <h3>{translate("Data coverage and missing checks")}</h3>
            <ul>
              {document.coverage.map((text, index) => (
                <li key={index}>{text}</li>
              ))}
            </ul>
            {!narrative && <p>{document.conclusion}</p>}
          </section>
        )}
        {(rest.length > 0 || !!document?.additional_findings) && (
          <section>
            <h3>{translate("Other saved facts")}</h3>
            {rest.map((finding) => (
              <div className="explanation-finding" key={finding.finding_id}>
                <h4>{finding.title}</h4>
                <Companies finding={finding} />
                <Fact finding={finding} />
              </div>
            ))}
            {!!document?.additional_findings && (
              <p>
                {translate(
                  "{count} additional findings are included in the saved evidence.",
                  { count: document.additional_findings },
                )}
              </p>
            )}
          </section>
        )}
        <section>
          <h3>{translate("Where this text comes from")}</h3>
          <p>
            {explanation.status === "fallback"
              ? translate(
                  "No AI result was accepted. This explanation uses the saved factual summary. Remaining gaps are listed under Data coverage and missing checks.",
                )
              : narrative
                ? translate(
                    preparedClaims
                      ? "AI selected and ordered prepared statements. Their wording comes from saved facts and fixed rules."
                      : "This saved AI text uses an earlier generation method. It has not been rechecked under the current prepared-statement policy.",
                  )
                : explanation.provider === "template"
                  ? translate("Prepared from saved facts")
                  : translate("Saved model-assisted summary")}
          </p>
          <dl>
            <div>
              <dt>{translate("Language")}</dt>
              <dd>{shown.language.toUpperCase()}</dd>
            </div>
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
        </section>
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
    <aside className="gp-card cluster-analysis-summary">
      <header className="cluster-review-card-heading">
        <div>
          <h2>{translate("Review priority")}</h2>
        </div>
      </header>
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
          <section className="priority-contributions">
            <h3>{translate("What adds points")}</h3>
            {breakdown.length ? (
              <ul>
                {breakdown.map((item) => {
                  const finding = analysis.findings.find(
                    (entry) => entry.id === item.finding_id,
                  );
                  const label = findingLabel(
                    finding?.code,
                    displayedDocument(
                      explanation,
                      language,
                    ).document?.score.items.find(
                      (entry) => entry.finding_id === item.finding_id,
                    )?.label,
                  );
                  return (
                    <li key={item.finding_id}>
                      <span>{label}</span>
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
      <details className="cluster-technical">
        <summary>{translate("How to read the priority")}</summary>
        <p className="priority-purpose">
          {" "}
          {translate(
            "A guide to which connections deserve a closer look.",
          )}{" "}
        </p>
        <p className="priority-difference">
          {translate(
            "Review priority orders groups for manual review; evidence strength says how directly saved facts link the companies. They are different measures.",
          )}
        </p>
      </details>
      {children}
    </aside>
  );
}
