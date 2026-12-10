import { cleanName } from "./names";
import type { Cluster } from "./types";
import { getLanguage, translate } from "../i18n";
import { formatCount } from "./utils";

/** Localize generated presentation labels without renaming stored groups or source names. */
export function clusterDisplayTitle(cluster: Cluster): string {
  if (getLanguage() !== "en" && cluster.directory) {
    if (!cluster.current_snapshot)
      return translate("Group awaiting a saved graph");
    const count = new Set(cluster.current_snapshot.member_ids).size;
    return translate(
      count === 1
        ? "{reason} · {count} company"
        : "{reason} · {count} companies",
      {
        reason: translate(
          cluster.directory.primary_reason?.label ?? "Relationship group",
        ),
        count: formatCount(count),
      },
    );
  }
  return (
    cluster.directory?.title ||
    cluster.name ||
    translate("Saved relationship group")
  );
}

/**
 * A card title made of the group's own company names: "A + B" for two, "A and
 * N more" for three or more. Quotation marks are dropped for display; the
 * stored names are otherwise unchanged. Without listed
 * names it falls back to the generated display title.
 */
export function clusterCompanyTitle(cluster: Cluster): string {
  const companies = cluster.directory?.companies ?? [];
  if (!companies.length) return clusterDisplayTitle(cluster);
  const names = companies.map(
    (company) =>
      (company.name && cleanName(company.name)) ||
      `${translate("BIN")} ${company.bin}`,
  );
  const total = Math.max(
    cluster.company_count,
    companies.length + (cluster.directory?.additional_companies ?? 0),
  );
  if (total <= 1) return names[0];
  if (total === 2 && names.length >= 2) return `${names[0]} + ${names[1]}`;
  return translate("{name} and {count} more", {
    name: names[0],
    count: formatCount(total - 1),
  });
}
