import { InfoIcon } from "lucide-react";
import {
  createContext,
  useContext,
  useEffect,
  useId,
  useState,
  type ReactNode,
} from "react";
import { useLocation } from "react-router-dom";
import { useI18n } from "../i18n";
import { InfoTip } from "../components/design/DirectoryKit";
import { cx } from "../lib/utils";
import "../components/controls/controls.css";
import "../styles/lists.css";
import "./detail.css";

/** The part of the page that is open; sections of the others are hidden. */
const OpenPart = createContext<string | null>(null);

/**
 * One section: a heading with an optional count and ⓘ, then its content.
 * It shows while its part of the page is open.
 */
export function ProfileSection({
  id,
  part = id,
  title,
  count,
  tip,
  tipLabel,
  actions,
  label,
  children,
}: {
  id: string;
  /** Several sections can share one part; by default a section is its own. */
  part?: string;
  title: ReactNode;
  count?: ReactNode;
  tip?: ReactNode;
  tipLabel?: string;
  actions?: ReactNode;
  /** Accessible region name when the title carries extra markup. */
  label?: string;
  children: ReactNode;
}) {
  const { t } = useI18n();
  const headingId = useId();
  const open = useContext(OpenPart);
  return (
    <section
      className="profile-section"
      id={id}
      data-open={open === null || open === part}
      aria-labelledby={label ? undefined : headingId}
      aria-label={label}
    >
      <header className="profile-section-head">
        <h2 id={headingId}>
          {title}
          {count !== undefined && (
            <span className="profile-count">{count}</span>
          )}
        </h2>
        {tip && (
          <InfoTip text={tip} label={tipLabel ?? t("About this section")} />
        )}
        {actions && <div className="profile-section-actions">{actions}</div>}
      </header>
      {children}
    </section>
  );
}

/** Anything else that belongs to one part of the page. */
export function PagePart({
  name,
  children,
}: {
  name: string;
  children: ReactNode;
}) {
  const open = useContext(OpenPart);
  return (
    <div
      className="profile-section"
      id={name}
      data-open={open === null || open === name}
    >
      {children}
    </div>
  );
}

/** The one-line state used in place of an empty card. */
export function EmptyLine({ children }: { children: ReactNode }) {
  return <p className="profile-empty">{children}</p>;
}

/** The parts of a page as tabs; an address with #part opens that one. */
export function PageParts({
  label,
  parts,
  children,
}: {
  label: string;
  /** `holds` names further sections that live in the same part. */
  parts: { id: string; title: string; holds?: string[] }[];
  children: ReactNode;
}) {
  const { hash } = useLocation();
  const asked = hash.slice(1);
  const linked = parts.find(
    ({ id, holds }) => id === asked || holds?.includes(asked),
  )?.id;
  const [chosen, setChosen] = useState(linked);
  useEffect(() => {
    if (linked) setChosen(linked);
  }, [linked, hash]);
  const open = parts.some(({ id }) => id === chosen) ? chosen! : parts[0].id;
  const index = parts.findIndex(({ id }) => id === open);
  return (
    <OpenPart.Provider value={open}>
      <nav className="segmented detail-parts" aria-label={label}>
        <span
          className="segmented-thumb"
          aria-hidden="true"
          style={{
            width: `calc((100% - 6px) / ${parts.length})`,
            transform: `translateX(${index * 100}%)`,
          }}
        />
        {parts.map((part) => (
          <a
            key={part.id}
            href={`#${part.id}`}
            aria-current={part.id === open ? "true" : undefined}
            onClick={(event) => {
              event.preventDefault();
              setChosen(part.id);
            }}
          >
            {part.title}
          </a>
        ))}
      </nav>
      {children}
    </OpenPart.Provider>
  );
}

/** The page's caveats as one short line; the longer notes sit behind ⓘ. */
export function ProfileNote({
  children,
  more,
  moreLabel,
}: {
  children: ReactNode;
  more: ReactNode;
  moreLabel: string;
}) {
  return (
    <p className="profile-note">
      <InfoIcon aria-hidden="true" />
      <span>{children}</span>
      <InfoTip text={more} label={moreLabel} />
    </p>
  );
}

/** One key figure: a label, a large value and an optional quiet line. */
export function KeyFigure({
  label,
  value,
  detail,
  className,
}: {
  label: ReactNode;
  value: ReactNode;
  detail?: ReactNode;
  className?: string;
}) {
  return (
    <div className={cx("profile-figure", className)}>
      <dt>{label}</dt>
      <dd>
        <strong>{value}</strong>
        {detail && <small>{detail}</small>}
      </dd>
    </div>
  );
}
