import type { ReactNode, SVGProps } from "react";

/**
 * IZ2 line icons: one 24px grid, 1.5px rounded strokes and a node motif
 * (small filled circles) shared with the graph. Decorative by default.
 */
type IconProps = SVGProps<SVGSVGElement> & { size?: number };

function Icon({
  size = 20,
  children,
  ...props
}: IconProps & { children: ReactNode }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.5}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
      {...props}
    >
      {children}
    </svg>
  );
}

/** A source record: a sheet with a folded corner and a linked node. */
export function RecordIcon(props: IconProps) {
  return (
    <Icon {...props}>
      <path d="M6 3.5h8l4 4V20a.5.5 0 0 1-.5.5h-11A.5.5 0 0 1 6 20V4a.5.5 0 0 1 .5-.5Z" />
      <path d="M14 3.5V7a.5.5 0 0 0 .5.5H18" />
      <path d="M9 11.5h6M9 14.5h3.5" />
      <circle cx="15" cy="17" r="1.25" fill="currentColor" stroke="none" />
    </Icon>
  );
}

/** Relationship evidence: two records joined by a typed link. */
export function EvidenceIcon(props: IconProps) {
  return (
    <Icon {...props}>
      <circle cx="6" cy="7" r="2.5" />
      <circle cx="18" cy="17" r="2.5" />
      <path d="M8 8.5 16 15.5" strokeDasharray="2 2.2" />
      <path d="m12 10 2 2-2 2-2-2Z" fill="currentColor" stroke="none" />
    </Icon>
  );
}

/** The saved graph: a small network around one hub. */
export function GraphIcon(props: IconProps) {
  return (
    <Icon {...props}>
      <circle cx="12" cy="12" r="2.25" />
      <circle cx="5" cy="6" r="1.75" />
      <circle cx="19" cy="5.5" r="1.75" />
      <circle cx="5.5" cy="18.5" r="1.75" />
      <circle cx="18.5" cy="18" r="1.75" />
      <path d="m6.4 7.2 3.9 3.3M17.6 6.7l-3.9 3.6M6.9 17.3l3.4-3.6M17 16.8l-3.4-3.3" />
    </Icon>
  );
}

/** An explanation: a note with lines and a highlighted fact. */
export function ExplainIcon(props: IconProps) {
  return (
    <Icon {...props}>
      <path d="M4.5 5.5a2 2 0 0 1 2-2h11a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H11l-4.5 4v-4h0a2 2 0 0 1-2-2Z" />
      <path d="M8.5 8h7M8.5 11h4" />
      <circle cx="15.5" cy="11" r="1" fill="currentColor" stroke="none" />
    </Icon>
  );
}

/** A reviewer: a lens over one node. */
export function ReviewIcon(props: IconProps) {
  return (
    <Icon {...props}>
      <circle cx="10.5" cy="10.5" r="6" />
      <path d="m15 15 5 5" />
      <circle cx="10.5" cy="10.5" r="1.75" fill="currentColor" stroke="none" />
      <path d="M7.5 10.5h1M12.5 10.5h1" />
    </Icon>
  );
}

/** A researcher: a path traced back to its source. */
export function TraceIcon(props: IconProps) {
  return (
    <Icon {...props}>
      <circle cx="5.5" cy="18.5" r="2" />
      <circle cx="18.5" cy="5.5" r="2" />
      <path d="M7.5 18.5H13a2.5 2.5 0 0 0 0-5h-2a2.5 2.5 0 0 1 0-5h5.5" />
    </Icon>
  );
}

/** A learner: a mortarboard. */
export function LearnIcon(props: IconProps) {
  return (
    <Icon {...props}>
      <path d="m12 4.5 9 4.5-9 4.5L3 9Z" />
      <path d="M7 11v4.5c0 1.4 2.2 2.5 5 2.5s5-1.1 5-2.5V11" />
      <path d="M21 9v5" />
    </Icon>
  );
}

/** A search over saved profiles. */
export function SearchIcon(props: IconProps) {
  return (
    <Icon {...props}>
      <circle cx="10.5" cy="10.5" r="6" />
      <path d="m15 15 5 5M8 9h5M8 12h3" />
    </Icon>
  );
}

/** A contract: a sheet with a signature line. */
export function ContractIcon(props: IconProps) {
  return (
    <Icon {...props}>
      <path d="M6.5 3.5h11a.5.5 0 0 1 .5.5v16a.5.5 0 0 1-.5.5h-11A.5.5 0 0 1 6 20V4a.5.5 0 0 1 .5-.5Z" />
      <path d="M9 8h6M9 11h6" />
      <path d="M9 16.5c.8-1.2 1.6-1.2 2 0s1.2 1.2 2 0 1.2-.6 2 .2" />
    </Icon>
  );
}

/** A relationship group: three linked nodes inside one boundary. */
export function GroupIcon(props: IconProps) {
  return (
    <Icon {...props}>
      <circle cx="12" cy="12" r="8.5" strokeDasharray="2.4 2.4" />
      <circle cx="12" cy="8.5" r="1.6" />
      <circle cx="8.5" cy="14.5" r="1.6" />
      <circle cx="15.5" cy="14.5" r="1.6" />
      <path d="m11.2 9.9-1.9 3.2M12.8 9.9l1.9 3.2M10.1 14.5h3.8" />
    </Icon>
  );
}

/** Reading a saved result: an open book. */
export function ReadIcon(props: IconProps) {
  return (
    <Icon {...props}>
      <path d="M12 6.5C10.2 5 7.6 4.5 4 4.5v13c3.6 0 6.2.5 8 2 1.8-1.5 4.4-2 8-2v-13c-3.6 0-6.2.5-8 2Z" />
      <path d="M12 6.5v13" />
    </Icon>
  );
}

/** An email address. */
export function MailIcon(props: IconProps) {
  return (
    <Icon {...props}>
      <rect x="3.5" y="5.5" width="17" height="13" rx="2" />
      <path d="m4.5 7 7.5 6 7.5-6" />
    </Icon>
  );
}

/** A messenger handle. */
export function SendIcon(props: IconProps) {
  return (
    <Icon {...props}>
      <path d="M20.5 3.5 3.5 10.5l6.5 2.5 2.5 6.5Z" />
      <path d="m10 13 4-4" />
    </Icon>
  );
}

/** A source registry: stacked records. */
export function SourceIcon(props: IconProps) {
  return (
    <Icon {...props}>
      <ellipse cx="12" cy="6" rx="7" ry="2.5" />
      <path d="M5 6v6c0 1.4 3.1 2.5 7 2.5s7-1.1 7-2.5V6" />
      <path d="M5 12v6c0 1.4 3.1 2.5 7 2.5s7-1.1 7-2.5v-6" />
    </Icon>
  );
}

/** A completed check. */
export function CheckIcon(props: IconProps) {
  return (
    <Icon {...props}>
      <circle cx="12" cy="12" r="8.5" />
      <path d="m8.5 12.2 2.4 2.3 4.6-5" />
    </Icon>
  );
}
