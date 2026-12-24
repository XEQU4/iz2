import { useId, type ReactNode } from "react";
import { cx, formatCount } from "../../lib/utils";
import { useI18n } from "../../i18n";
import { InfoTip } from "./DirectoryKit";
import "../../styles/lists.css";

export interface DirectoryPageProps {
  className?: string;
  title: string;
  lede?: ReactNode;
  /** The filters: their heading and the region's accessible name. */
  toolsTitle: string;
  toolsLabel: string;
  tools: ReactNode;
  /** The accessible name of the list. */
  resultsTitle: string;
  children: ReactNode;
  footnote?: ReactNode;
}

/** The shared list template: heading, search and filters, then the list. */
export function DirectoryPage({
  className,
  title,
  lede,
  toolsTitle,
  toolsLabel,
  tools,
  resultsTitle,
  children,
  footnote,
}: DirectoryPageProps) {
  const id = useId();
  return (
    <div className={cx("ui ls", className)}>
      <header className="ls-head">
        <h1>{title}</h1>
        {lede && <p>{lede}</p>}
      </header>
      <section className="ls-tools" aria-label={toolsLabel}>
        <h2 className="sr-only">{toolsTitle}</h2>
        {tools}
      </section>
      <section className="ls-results" aria-labelledby={`${id}-results`}>
        <span className="sr-only" id={`${id}-results`}>
          {resultsTitle}
        </span>
        {children}
      </section>
      {footnote && <p className="ls-footnote">{footnote}</p>}
    </div>
  );
}

/**
 * The list heading: title with a counted pill and an optional ⓘ explanation,
 * one status line, and actions (such as the layout switch) on the right.
 */
export function DirectoryResultsHead({
  title,
  count,
  status,
  note,
  actions,
}: {
  title: string;
  count?: number | null;
  status?: ReactNode;
  note?: ReactNode;
  actions?: ReactNode;
}) {
  const { t } = useI18n();
  return (
    <div className="ls-results-head">
      <div>
        <div className="ls-results-title">
          <div aria-live="polite" role="status">
            <h2>
              <span className="sr-only">{title} </span>
              {typeof count === "number" && (
                <span>
                  {t("Found: {count}", { count: formatCount(count) })}
                </span>
              )}
            </h2>
            {status && <p>{status}</p>}
          </div>
          {note && <InfoTip label={t("About this list")} text={note} />}
        </div>
      </div>
      {actions}
    </div>
  );
}

/** Long text kept to two lines with an ellipsis; the full text is the tooltip. */
export function Clamp({
  text,
  as: Tag = "span",
  className,
}: {
  text: string;
  as?: "span" | "strong" | "h1" | "h2" | "h3";
  className?: string;
}) {
  return (
    <Tag className={cx("dir-clamp", className)} title={text}>
      {text}
    </Tag>
  );
}
