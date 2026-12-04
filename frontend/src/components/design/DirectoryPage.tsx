import { useId, type ReactNode, type Ref } from "react";
import { TechHeading } from "../motion/TechHeading";
import CountUp from "../motion/CountUp";
import { SpotlightSurface } from "./SpotlightSurface";
import { useMotionPreferences } from "../MotionPreferences";
import { cx } from "../../lib/utils";
import { useI18n } from "../../i18n";
import { InfoTip } from "./DirectoryKit";
import "../../styles/directory-system.css";

export interface DirectoryPageProps {
  className?: string;
  /** Short mono line above the heading. */
  kicker: string;
  title: string;
  /** A word or phrase of the title shown in the accent colour. */
  accent?: string;
  lede?: ReactNode;
  /** Section 01: its visible title and the region's accessible name. */
  toolsTitle: string;
  toolsLabel: string;
  /** Extra classes for the tools panel (Clusters keeps its own layout). */
  toolsClassName?: string;
  tools: ReactNode;
  /** Section 02 title (the list). */
  resultsTitle: string;
  children: ReactNode;
  footnote?: ReactNode;
  /** Ref and flag from useDecorationActive, for off-screen motion pauses. */
  rootRef?: Ref<HTMLDivElement>;
  decorative?: boolean;
}

/**
 * The shared directory template: a display heading with one accent word and
 * letter hover, then numbered sections (01 search and filters, 02 the list).
 */
export function DirectoryPage({
  className,
  kicker,
  title,
  accent,
  lede,
  toolsTitle,
  toolsLabel,
  toolsClassName,
  tools,
  resultsTitle,
  children,
  footnote,
  rootRef,
  decorative,
}: DirectoryPageProps) {
  const { enabled } = useMotionPreferences();
  const id = useId();
  return (
    <div
      ref={rootRef}
      className={cx("dir-page", className)}
      data-decorative-active={decorative}
    >
      <header className="dir-head">
        <p className="dir-kicker">
          <span className="dir-kicker-line" aria-hidden="true" />
          {kicker}
        </p>
        <TechHeading
          as="h1"
          className="dir-display"
          text={title}
          accent={accent}
          enabled={enabled}
        />
        {lede && <p className="dir-lede">{lede}</p>}
      </header>
      <section
        className="dir-section dir-section--tools"
        aria-labelledby={`${id}-tools`}
      >
        <div className="dir-label" id={`${id}-tools`}>
          <span className="dir-index">01</span>
          {toolsTitle}
        </div>
        <SpotlightSurface
          className={cx("panel dir-tools", toolsClassName)}
          role="region"
          aria-label={toolsLabel}
        >
          {tools}
        </SpotlightSurface>
      </section>
      <section className="dir-section" aria-labelledby={`${id}-results`}>
        <div className="dir-label" id={`${id}-results`}>
          <span className="dir-index">02</span>
          {resultsTitle}
        </div>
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
                <span className="dir-count">
                  <CountUp value={count} />
                </span>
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
