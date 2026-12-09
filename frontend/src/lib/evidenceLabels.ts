/**
 * Plain-language presentation for saved evidence records. Display only: the
 * stored source key, kind and confidence stay unchanged (the exact confidence
 * is shown in a tooltip next to its label).
 */
import {
  Building2Icon,
  DatabaseIcon,
  FileSignatureIcon,
  LandmarkIcon,
  MailIcon,
  MapPinIcon,
  PhoneIcon,
  ShieldAlertIcon,
  UserRoundIcon,
  type LucideIcon,
} from "lucide-react";
import type { SnapshotEvidence } from "./types";
import { translate } from "../i18n";

/** English message keys (translated by the caller) for known source keys. */
export const SOURCE_LABELS: Record<string, string> = {
  adata: "Adata · company profile",
  goszakup_supplier: "Goszakup · supplier profile",
  goszakup_contracts: "Goszakup · contracts",
  goszakup_rnu: "Register of unscrupulous participants",
  kgd_taxpayer: "KGD · taxpayer registration",
  kgd_tax_debt: "KGD · tax arrears",
  kgd_status_lists: "KGD lists of unreliable taxpayers",
  legacy: "Earlier import",
};

const SOURCE_ICONS: Record<string, LucideIcon> = {
  adata: Building2Icon,
  goszakup_supplier: Building2Icon,
  goszakup_contracts: FileSignatureIcon,
  goszakup_rnu: ShieldAlertIcon,
  kgd_status_lists: ShieldAlertIcon,
  kgd_taxpayer: LandmarkIcon,
  kgd_tax_debt: LandmarkIcon,
};

const EDGE_ICONS: Record<string, LucideIcon> = {
  address: MapPinIcon,
  phone: PhoneIcon,
  email: MailIcon,
  director: UserRoundIcon,
  owner: UserRoundIcon,
};

/** English message keys for relationship types shown as a record title. */
export const EDGE_LABELS: Record<string, string> = {
  address: "Shared address",
  phone: "Shared phone",
  email: "Shared email",
  director: "Director",
  owner: "Owner",
};

/** The source key as readable words when no label is known. */
export function sourceLabel(source: string): string {
  return SOURCE_LABELS[source] ?? source.replaceAll("_", " ");
}

export function evidenceIcon(record: SnapshotEvidence): LucideIcon {
  if (record.graph_edge)
    return EDGE_ICONS[record.graph_edge.type] ?? DatabaseIcon;
  if (record.kind === "contract_record") return FileSignatureIcon;
  return (record.source && SOURCE_ICONS[record.source]) || DatabaseIcon;
}

/**
 * A label for a saved confidence value. The cut points follow the values the
 * evidence index writes: 0.950 for a source-bound role, 0.250 for a shared
 * contact, 0.100 for a high-frequency contact excluded from grouping.
 */
export function strengthLabel(confidence: string): string | null {
  const value = Number(confidence);
  if (!Number.isFinite(value) || confidence.trim() === "") return null;
  if (value >= 0.8) return "Strong evidence";
  if (value >= 0.5) return "Moderate evidence";
  if (value >= 0.2) return "Weak evidence";
  return "Very weak evidence";
}

/** Labels for a pair's or group's evidence strength (apps.graph.strength). */
export const LEVEL_LABELS: Record<"strong" | "medium" | "weak", string> = {
  strong: "Strong evidence",
  medium: "Medium evidence",
  weak: "Weak evidence",
};

/** Contact values masked for privacy are saved as the generic label itself. */
const HIDDEN_VALUES: Record<string, string> = {
  phone: "number hidden",
  email: "email hidden",
  address: "address hidden",
};
export function edgeValueText(type: string, value: string): string {
  if (!value) return "";
  const masked =
    value === EDGE_LABELS[type] ||
    /^shared (phone|email|address)$/i.test(value.trim());
  return masked && HIDDEN_VALUES[type] ? translate(HIDDEN_VALUES[type]) : value;
}

/** Kinds of shared evidence behind a pair's strength level. */
export const SIGNAL_LABELS: Record<
  "director" | "owner" | "address" | "phone" | "email",
  string
> = {
  director: "Director",
  owner: "Owner",
  address: "Address",
  phone: "Phone",
  email: "Email",
};

/** Statuses of a normal retrieval: the row shows no status for them. */
export const ROUTINE_STATUSES = new Set(["success", "succeeded", "completed"]);

/** English message keys for the other observation statuses. */
export const STATUS_LABELS: Record<string, string> = {
  verified: "verified",
  partial: "partially retrieved",
  failed: "retrieval failed",
  unavailable: "source unavailable",
  invalid: "response rejected",
  rejected: "response rejected",
  not_checked: "not checked",
  unverified: "unverified",
};
