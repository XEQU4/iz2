import { useI18n } from "../i18n";
import { formatDate } from "../lib/utils";
import type { ObservedWindowFields } from "../lib/types";
import { InfoTip } from "./design/DirectoryKit";
import "./ObservedWindow.css";

const WINDOW_NOTE =
  "Collection dates, not an appointment date. “Since” is the first collection that showed the role, or an earlier update date of a registry card that already showed it. “To” is the latest collection that still showed it, or the first that no longer did.";

/** When the sources showed a role: collection dates, never presented as an appointment. */
export function ObservedWindow({
  window,
  tip = true,
}: {
  window: ObservedWindowFields;
  /** A tooltip button cannot sit inside a link; there the note becomes a title. */
  tip?: boolean;
}) {
  const { t } = useI18n();
  if (!window.observed_since && !window.observed_last) return null;
  const since = window.observed_since
    ? formatDate(window.observed_since)
    : t("unknown");
  const last = window.observed_last ? formatDate(window.observed_last) : "…";
  const text =
    window.observed_since && window.observed_since === window.observed_last
      ? t("Observed {date}", { date: since })
      : window.observed_ended
        ? t("Observed from {since} to {last}", { since, last })
        : t("Observed since {since} to {last}", { since, last });
  return (
    <span className="observed-window" title={tip ? undefined : t(WINDOW_NOTE)}>
      <span>{text}</span>
      <span className="observed-window-note">
        {window.observed_since_basis === "source_record"
          ? t("collection dates, start from the registry card")
          : t("collection dates, not appointment")}
      </span>
      {tip && (
        <InfoTip label={t("About observation dates")} text={t(WINDOW_NOTE)} />
      )}
    </span>
  );
}
