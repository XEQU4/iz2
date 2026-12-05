import { IconBase, Node, type IconProps } from "./IconBase";

/*
 * The IZ2 interface icon set, drawn in the IZ² mark's style: rounded 1.6px
 * strokes on a 24px grid with an accent node where a record or link is meant.
 * Names match the icons they replace so call sites stay unchanged.
 */

export type { IconProps };

// ---- Navigation and entities ------------------------------------------

/** Overview: three tiles and one node. */
export function DashboardIcon(props: IconProps) {
  return (
    <IconBase {...props}>
      <rect x="4" y="4" width="7" height="7" rx="2" />
      <rect x="13" y="4" width="7" height="7" rx="2" />
      <rect x="4" y="13" width="7" height="7" rx="2" />
      <circle cx="16.5" cy="16.5" r="3.5" />
      <Node cx={16.5} cy={16.5} r={1.5} />
    </IconBase>
  );
}

/** Relationship groups: three linked records, one lit. */
export function LayersIcon(props: IconProps) {
  return (
    <IconBase {...props}>
      <path d="M10.9 7.4 6.6 15M13.1 7.4l4.3 7.6M8 18h8" />
      <circle cx="5.5" cy="18" r="2.3" />
      <circle cx="18.5" cy="18" r="2.3" />
      <circle cx="12" cy="5.5" r="2.3" />
      <Node cx={12} cy={5.5} r={1.1} />
    </IconBase>
  );
}

/** Companies: a building with a lit entrance. */
export function CubeIcon(props: IconProps) {
  return (
    <IconBase {...props}>
      <path d="M5.5 20V6a1.5 1.5 0 0 1 1.5-1.5h6.5A1.5 1.5 0 0 1 15 6v14" />
      <path d="M15 10h3a1.5 1.5 0 0 1 1.5 1.5V20" />
      <path d="M3.5 20h17M8.5 8.5h3M8.5 12h3" />
      <Node cx={10.25} cy={16.3} r={1.5} />
    </IconBase>
  );
}

/** People: a person with one link to a node. */
export function PersonIcon(props: IconProps) {
  return (
    <IconBase {...props}>
      <circle cx="10" cy="8.5" r="3.4" />
      <path d="M3.5 19.5c.8-3.4 3.3-5.3 6.5-5.3s5.7 1.9 6.5 5.3" />
      <path d="m13.2 7 3.4-1.6" />
      <Node cx={18.3} cy={4.8} r={1.8} />
    </IconBase>
  );
}

/** Contracts and documents: a sheet with a folded corner and a node. */
export function FileTextIcon(props: IconProps) {
  return (
    <IconBase {...props}>
      <path d="M6.5 3.5H14l4 4v12.5a.5.5 0 0 1-.5.5h-11a.5.5 0 0 1-.5-.5V4a.5.5 0 0 1 .5-.5Z" />
      <path d="M14 3.5V7a.5.5 0 0 0 .5.5H18M9 11.5h6M9 14.5h3.5" />
      <Node cx={15} cy={17} r={1.4} />
    </IconBase>
  );
}

/** Explanations and reading: an open book with a node. */
export function ReaderIcon(props: IconProps) {
  return (
    <IconBase {...props}>
      <path d="M12 6.5C10.2 5 7.6 4.5 4 4.5v13c3.6 0 6.2.5 8 2 1.8-1.5 4.4-2 8-2v-13c-3.6 0-6.2.5-8 2Z" />
      <path d="M12 6.5v13M6.8 8.5h2.4M6.8 11.5h2.4" />
      <Node cx={16} cy={9.5} r={1.4} />
    </IconBase>
  );
}

/** About and information: a ring with a node over the stem. */
export function InfoCircledIcon(props: IconProps) {
  return (
    <IconBase {...props}>
      <circle cx="12" cy="12" r="8.5" />
      <path d="M12 11v5.2" />
      <Node cx={12} cy={7.9} r={1.3} />
    </IconBase>
  );
}

/** Search: a lens with a node inside. */
export function MagnifyingGlassIcon(props: IconProps) {
  return (
    <IconBase {...props}>
      <circle cx="10.5" cy="10.5" r="6" />
      <path d="m15 15 4.5 4.5" />
      <Node cx={10.5} cy={10.5} r={1.6} />
    </IconBase>
  );
}

/** A focus target: two rings around a node. */
export function TargetIcon(props: IconProps) {
  return (
    <IconBase {...props}>
      <circle cx="12" cy="12" r="8.5" />
      <circle cx="12" cy="12" r="4.5" />
      <Node cx={12} cy={12} r={1.6} />
    </IconBase>
  );
}

/** A link between records. */
export function Link2Icon(props: IconProps) {
  return (
    <IconBase {...props}>
      <path d="M10.5 13.5a3.5 3.5 0 0 0 5 0l3-3a3.5 3.5 0 0 0-5-5l-1 1" />
      <path d="M13.5 10.5a3.5 3.5 0 0 0-5 0l-3 3a3.5 3.5 0 0 0 5 5l1-1" />
    </IconBase>
  );
}

/** A repository (code) link. */
export function GitHubLogoIcon(props: IconProps) {
  return (
    <IconBase {...props}>
      <path d="m8 8-4 4 4 4M16 8l4 4-4 4M13.5 5.5l-3 13" />
    </IconBase>
  );
}

// ---- Arrows and chevrons ----------------------------------------------

export function ArrowRightIcon(props: IconProps) {
  return (
    <IconBase {...props}>
      <path d="M5 12h13.5M13 6.5l5.5 5.5-5.5 5.5" />
    </IconBase>
  );
}

export function ArrowLeftIcon(props: IconProps) {
  return (
    <IconBase {...props}>
      <path d="M19 12H5.5M11 6.5 5.5 12l5.5 5.5" />
    </IconBase>
  );
}

/** An external link. */
export function ArrowTopRightIcon(props: IconProps) {
  return (
    <IconBase {...props}>
      <path d="M7 17 17 7M9 7h8v8" />
    </IconBase>
  );
}

export function ChevronDownIcon(props: IconProps) {
  return (
    <IconBase {...props}>
      <path d="m6.5 9.5 5.5 5.5 5.5-5.5" />
    </IconBase>
  );
}

export function ChevronLeftIcon(props: IconProps) {
  return (
    <IconBase {...props}>
      <path d="M14.5 6.5 9 12l5.5 5.5" />
    </IconBase>
  );
}

export function ChevronRightIcon(props: IconProps) {
  return (
    <IconBase {...props}>
      <path d="m9.5 6.5 5.5 5.5-5.5 5.5" />
    </IconBase>
  );
}

/** Sort direction (rotated by the caller for descending order). */
export function TriangleUpIcon(props: IconProps) {
  return (
    <IconBase {...props}>
      <path d="m7 14.5 5-5 5 5" />
    </IconBase>
  );
}

// ---- Actions ----------------------------------------------------------

export function Cross2Icon(props: IconProps) {
  return (
    <IconBase {...props}>
      <path d="M6.5 6.5l11 11M17.5 6.5l-11 11" />
    </IconBase>
  );
}

export function CheckIcon(props: IconProps) {
  return (
    <IconBase {...props}>
      <path d="m5.5 12.5 4.2 4.2L18.5 7.5" />
    </IconBase>
  );
}

export function CheckCircledIcon(props: IconProps) {
  return (
    <IconBase {...props}>
      <circle cx="12" cy="12" r="8.5" />
      <path d="m8.5 12.2 2.4 2.3 4.6-5" />
    </IconBase>
  );
}

export function MinusCircledIcon(props: IconProps) {
  return (
    <IconBase {...props}>
      <circle cx="12" cy="12" r="8.5" />
      <path d="M8.5 12h7" />
    </IconBase>
  );
}

export function CircleIcon(props: IconProps) {
  return (
    <IconBase {...props}>
      <circle cx="12" cy="12" r="7" />
    </IconBase>
  );
}

/** Reload and retry. */
export function ReloadIcon(props: IconProps) {
  return (
    <IconBase {...props}>
      <path d="M19.5 12a7.5 7.5 0 1 1-2.2-5.3" />
      <path d="M19.5 4.5v4h-4" />
    </IconBase>
  );
}

/** Reset a layout. */
export function ResetIcon(props: IconProps) {
  return (
    <IconBase {...props}>
      <path d="M4.5 12a7.5 7.5 0 1 0 2.2-5.3" />
      <path d="M4.5 4.5v4h4" />
      <Node cx={12} cy={12} r={1.4} />
    </IconBase>
  );
}

/** Filter: two sliders with nodes. */
export function MixerHorizontalIcon(props: IconProps) {
  return (
    <IconBase {...props}>
      <path d="M4 7.5h8.5M17.5 7.5H20M4 16.5h2.5M11.5 16.5H20" />
      <circle cx="15" cy="7.5" r="2.3" />
      <circle cx="9" cy="16.5" r="2.3" />
    </IconBase>
  );
}

export function Pencil1Icon(props: IconProps) {
  return (
    <IconBase {...props}>
      <path d="m15 5.5 3.5 3.5L9 18.5l-4.5 1 1-4.5Z" />
      <path d="m13 7.5 3.5 3.5" />
    </IconBase>
  );
}

export function BookmarkIcon(props: IconProps) {
  return (
    <IconBase {...props}>
      <path d="M7 4.5h10a.5.5 0 0 1 .5.5v14.5l-5.5-3.7-5.5 3.7V5a.5.5 0 0 1 .5-.5Z" />
    </IconBase>
  );
}

export function DownloadIcon(props: IconProps) {
  return (
    <IconBase {...props}>
      <path d="M12 4.5v10.5M7.5 10.5 12 15l4.5-4.5M5 19.5h14" />
    </IconBase>
  );
}

/** An image export: a frame with a lit node. */
export function ImageIcon(props: IconProps) {
  return (
    <IconBase {...props}>
      <rect x="4" y="5" width="16" height="14" rx="2.5" />
      <path d="m4.5 16 4.5-4.5 4 4 2.5-2.5 4.5 4.5" />
      <Node cx={15.5} cy={9.3} r={1.6} />
    </IconBase>
  );
}

export function HamburgerMenuIcon(props: IconProps) {
  return (
    <IconBase {...props}>
      <path d="M4.5 7h15M4.5 12h15M4.5 17h10" />
    </IconBase>
  );
}

/** List view: two rows. */
export function RowsIcon(props: IconProps) {
  return (
    <IconBase {...props}>
      <rect x="4" y="5" width="16" height="5.5" rx="1.8" />
      <rect x="4" y="13.5" width="16" height="5.5" rx="1.8" />
    </IconBase>
  );
}

/** Fit the view: four corners around a node. */
export function CornersIcon(props: IconProps) {
  return (
    <IconBase {...props}>
      <path d="M4.5 9V4.5H9M15 4.5h4.5V9M19.5 15v4.5H15M9 19.5H4.5V15" />
      <Node cx={12} cy={12} r={1.6} />
    </IconBase>
  );
}

export function EnterFullScreenIcon(props: IconProps) {
  return (
    <IconBase {...props}>
      <path d="M4.5 9V4.5H9M15 4.5h4.5V9M19.5 15v4.5H15M9 19.5H4.5V15" />
    </IconBase>
  );
}

export function ExitFullScreenIcon(props: IconProps) {
  return (
    <IconBase {...props}>
      <path d="M9 4.5V9H4.5M15 4.5V9h4.5M19.5 15H15v4.5M4.5 15H9v4.5" />
    </IconBase>
  );
}

export function ZoomInIcon(props: IconProps) {
  return (
    <IconBase {...props}>
      <circle cx="10.5" cy="10.5" r="6" />
      <path d="m15 15 4.5 4.5M8 10.5h5M10.5 8v5" />
    </IconBase>
  );
}

export function ZoomOutIcon(props: IconProps) {
  return (
    <IconBase {...props}>
      <circle cx="10.5" cy="10.5" r="6" />
      <path d="m15 15 4.5 4.5M8 10.5h5" />
    </IconBase>
  );
}

// ---- Account, status and feedback --------------------------------------

export function LockClosedIcon(props: IconProps) {
  return (
    <IconBase {...props}>
      <rect x="5.5" y="10.5" width="13" height="9.5" rx="2.2" />
      <path d="M8.5 10.5V8a3.5 3.5 0 0 1 7 0v2.5" />
      <Node cx={12} cy={15.2} r={1.4} />
    </IconBase>
  );
}

export function LockOpen1Icon(props: IconProps) {
  return (
    <IconBase {...props}>
      <rect x="5.5" y="10.5" width="13" height="9.5" rx="2.2" />
      <path d="M8.5 10.5V8a3.5 3.5 0 0 1 6.8-1.2" />
      <Node cx={12} cy={15.2} r={1.4} />
    </IconBase>
  );
}

/** Sign out. */
export function ExitIcon(props: IconProps) {
  return (
    <IconBase {...props}>
      <path d="M13.5 4.5h-7A1.5 1.5 0 0 0 5 6v12a1.5 1.5 0 0 0 1.5 1.5h7" />
      <path d="M10 12h9.5M16 8.5l3.5 3.5-3.5 3.5" />
    </IconBase>
  );
}

/** Sign in: an arrow entering a frame. */
export function SignInIcon(props: IconProps) {
  return (
    <IconBase {...props}>
      <path d="M10.5 4.5h7A1.5 1.5 0 0 1 19 6v12a1.5 1.5 0 0 1-1.5 1.5h-7" />
      <path d="M4.5 12H14M10.5 8.5 14 12l-3.5 3.5" />
      <Node cx={4.5} cy={12} r={1.5} />
    </IconBase>
  );
}

/** Sign up: a person with a plus. */
export function SignUpIcon(props: IconProps) {
  return (
    <IconBase {...props}>
      <circle cx="10" cy="8" r="3.4" />
      <path d="M3.5 19.5c.8-3.4 3.3-5.3 6.5-5.3 1.2 0 2.3.3 3.2.8" />
      <path d="M18 13.5v6M15 16.5h6" />
    </IconBase>
  );
}

/** Interface language. */
export function GlobeIcon(props: IconProps) {
  return (
    <IconBase {...props}>
      <circle cx="12" cy="12" r="8.5" />
      <path d="M3.5 12h17M12 3.5c2.3 2.4 3.5 5.2 3.5 8.5s-1.2 6.1-3.5 8.5c-2.3-2.4-3.5-5.2-3.5-8.5s1.2-6.1 3.5-8.5Z" />
    </IconBase>
  );
}

/** Connection status: a node with a pulse ring. */
export function StatusIcon(props: IconProps) {
  return (
    <IconBase {...props}>
      <circle cx="12" cy="12" r="6.5" opacity="0.45" />
      <Node cx={12} cy={12} r={3} />
    </IconBase>
  );
}

/** Preview a record. */
export function EyeIcon(props: IconProps) {
  return (
    <IconBase {...props}>
      <path d="M3 12c2.2-4 5.2-6 9-6s6.8 2 9 6c-2.2 4-5.2 6-9 6s-6.8-2-9-6Z" />
      <circle cx="12" cy="12" r="3" />
      <Node cx={12} cy={12} r={1.2} />
    </IconBase>
  );
}

/** Motion and quick actions. */
export function LightningBoltIcon(props: IconProps) {
  return (
    <IconBase {...props}>
      <path d="M13 3.5 5.5 13.5h6l-1 7 8-10.5h-6l.5-6.5Z" />
    </IconBase>
  );
}

export function ClockIcon(props: IconProps) {
  return (
    <IconBase {...props}>
      <circle cx="12" cy="12" r="8.5" />
      <path d="M12 7.5V12l3 2" />
    </IconBase>
  );
}

export function ExclamationTriangleIcon(props: IconProps) {
  return (
    <IconBase {...props}>
      <path d="M10.3 4.7a2 2 0 0 1 3.4 0l7 12a2 2 0 0 1-1.7 3H5a2 2 0 0 1-1.7-3Z" />
      <path d="M12 9.5v4" />
      <Node cx={12} cy={16.5} r={1.2} />
    </IconBase>
  );
}

export function QuestionMarkCircledIcon(props: IconProps) {
  return (
    <IconBase {...props}>
      <circle cx="12" cy="12" r="8.5" />
      <path d="M9.6 9.5a2.5 2.5 0 1 1 3.5 2.3c-.7.3-1.1.9-1.1 1.7v.3" />
      <Node cx={12} cy={16.6} r={1.2} />
    </IconBase>
  );
}
