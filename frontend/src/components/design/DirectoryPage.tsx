import { type ReactNode, type Ref } from "react";
import { cx, formatCount } from "../../lib/utils";
import { useI18n } from "../../i18n";
import { InfoTip } from "./DirectoryKit";
import "../../styles/directory-system.css";

export interface DirectoryPageProps {
  className?: string;
  /** The page heading: the plain name of the list, such as "Companies". */
  title: string;
  lede?: ReactNode;
  /** Accessible name of the search and filter panel. */
  toolsLabel: string;
  /** Extra classes for the tools panel (Clusters keeps its own layout). */
  toolsClassName?: string;
  tools: ReactNode;
  /** Accessible name of the results region. */
  resultsLabel: string;
  children: ReactNode;
  footnote?: ReactNode;
  rootRef?: Ref<HTMLDivElement>;
}

/** The shared directory template: heading, search and filters, then the list. */
export function DirectoryPage({
  className,
  title,
  lede,
  toolsLabel,
  toolsClassName,
  tools,
  resultsLabel,
  children,
  footnote,
  rootRef,
}: DirectoryPageProps) {
  return (
    <div ref={rootRef} className={cx("dir-page", className)}>
      <header className="dir-head">
        <h1 className="page-title">{title}</h1>
        {lede && <p className="page-lede">{lede}</p>}
      </header>
      <section
        className={cx("panel dir-tools", toolsClassName)}
        aria-label={toolsLabel}
      >
        {tools}
      </section>
      <section className="dir-section" aria-label={resultsLabel}>
        {children}
      </section>
      {footnote && <p className="dir-footnote">{footnote}</p>}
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
    <div className="dir-results-head">
      <div>
        <div className="dir-results-title">
          <div aria-live="polite" role="status">
            <h2>
              {title}{" "}
              {typeof count === "number" && (
                <span className="dir-count">{formatCount(count)}</span>
              )}
            </h2>
            {status && <p>{status}</p>}
          </div>
          {note && <InfoTip label={t("About this list")} text={note} />}
        </div>
      </div>
      {actions && <div className="dir-results-actions">{actions}</div>}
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
