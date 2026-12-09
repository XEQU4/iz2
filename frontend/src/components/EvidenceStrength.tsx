import { useState } from "react";
import { translate, useI18n } from "../i18n";
import { formatCount } from "../lib/utils";
import { LEVEL_LABELS } from "../lib/evidenceLabels";
import { Badge } from "./ui";
import type {
  EvidenceStrength,
  GraphNode,
  StrengthLevel,
  StrengthSignal,
} from "../lib/types";
import "./EvidenceStrength.css";

const LEVEL_MEANINGS: Record<StrengthLevel, string> = {
  strong:
    "The same verified director or owner, or three different shared contacts.",
  medium: "Two different shared contacts, for example an address and a phone.",
  weak: "One shared contact type only.",
};

const GROUP_MEANINGS: Record<StrengthLevel | "none", string> = {
  strong: "Every company is linked to the group through strong evidence.",
  medium:
    "Every company is linked to the group through at least medium evidence.",
  weak: "Some companies are linked to the group only through weak evidence.",
  none: "The saved graph does not link every company in this group.",
};

const SIGNAL_LABELS: Record<StrengthSignal, string> = {
  director: "Director",
  owner: "Owner",
  address: "Address",
  phone: "Phone",
  email: "Email",
};

const VISIBLE_PAIRS = 8;

/** Pair-by-pair strength read from the saved graph; never a score or a finding. */
export function EvidenceStrengthPanel({
  strength,
  nodes,
}: {
  strength: EvidenceStrength;
  nodes: GraphNode[];
}) {
  useI18n();
  const [expanded, setExpanded] = useState(false);
  const names = new Map(
    nodes
      .filter((node) => node.kind === "company" && node.company_id)
      .map((node) => [node.company_id as number, node.name]),
  );
  const pairs = expanded
    ? strength.pairs
    : strength.pairs.slice(0, VISIBLE_PAIRS);
  const name = (id: number) =>
    names.get(id) || translate("Company #{id}", { id });
  return (
    <section
      className="panel cluster-evidence cluster-strength"
      aria-labelledby="cluster-strength-title"
    >
      <div className="cluster-section-heading">
        <div>
          <h2 id="cluster-strength-title">{translate("Evidence strength")}</h2>
          <p className="cluster-strength-lead">
            {translate(GROUP_MEANINGS[strength.level ?? "none"])}
          </p>
        </div>
        {strength.level && (
          <Badge className="cluster-strength-badge">
            <span
              className="cluster-strength-level"
              data-strength={strength.level}
            >
              {translate(LEVEL_LABELS[strength.level])}
            </span>
          </Badge>
        )}
      </div>
      <h3 className="cluster-strength-caption">
        {translate("Company pairs by evidence strength")}
      </h3>
      <dl className="cluster-strength-counts">
        {(["strong", "medium", "weak"] as StrengthLevel[]).map((level) => (
          <div key={level} data-strength={level}>
            <dt>{translate(LEVEL_LABELS[level])}</dt>
            <dd>
              <strong>{formatCount(strength.counts[level])}</strong>
            </dd>
            <dd className="cluster-strength-meaning">
              {translate(LEVEL_MEANINGS[level])}
            </dd>
          </div>
        ))}
      </dl>
      {pairs.length > 0 && (
        <ul
          className="cluster-strength-pairs"
          aria-label={translate("Company pairs by evidence strength")}
        >
          {pairs.map((pair) => (
            <li
              key={pair.company_ids.join("-")}
              className="cluster-strength-pair"
            >
              <span className="cluster-strength-names">
                {name(pair.company_ids[0])}
                <span aria-hidden="true"> — </span>
                <span className="sr-only"> {translate("and")} </span>
                {name(pair.company_ids[1])}
              </span>
              <span className="cluster-strength-signals">
                {pair.signals.map((signal) => (
                  <span key={signal} className="cluster-strength-signal">
                    {translate(SIGNAL_LABELS[signal])}
                  </span>
                ))}
                <span className="cluster-strength-count">
                  {translate(
                    pair.signal_count === 1
                      ? "{count} type of evidence"
                      : "{count} different types of evidence",
                    { count: pair.signal_count },
                  )}
                </span>
              </span>
              <span
                className="cluster-strength-level"
                data-strength={pair.strength}
              >
                {translate(LEVEL_LABELS[pair.strength])}
              </span>
            </li>
          ))}
        </ul>
      )}
      {strength.pairs.length > VISIBLE_PAIRS && (
        <button
          type="button"
          className="button button-quiet cluster-strength-more"
          aria-expanded={expanded}
          onClick={() => setExpanded((value) => !value)}
        >
          {expanded
            ? translate("Show fewer pairs")
            : translate("Show all {count} pairs", {
                count: formatCount(strength.pairs.length),
              })}
        </button>
      )}
      {strength.total_pairs > strength.pairs.length && (
        <p className="cluster-strength-note">
          {translate("The {shown} strongest of {total} pairs are listed.", {
            shown: formatCount(strength.pairs.length),
            total: formatCount(strength.total_pairs),
          })}
        </p>
      )}
      <p className="cluster-strength-note">
        {translate(
          "A link is a reason to review, not evidence of affiliation or a violation.",
        )}
      </p>
    </section>
  );
}
