import {
  ArrowRightIcon,
  Building2Icon,
  ChevronDownIcon,
  ChevronUpIcon,
  HospitalIcon,
  InfoIcon,
  LandmarkIcon,
  LayoutGridIcon,
  ListIcon,
  SchoolIcon,
  type LucideIcon,
} from "lucide-react";
import {
  useEffect,
  useId,
  useRef,
  useState,
  type CSSProperties,
  type PointerEvent,
  type ReactNode,
} from "react";
import { motion } from "motion/react";
import { Link } from "react-router-dom";
import { useI18n } from "../../i18n";
import {
  monogram,
  organisationKind,
  type OrganisationKind,
} from "../../lib/names";
import { cx } from "../../lib/utils";
import { useMotionPreferences } from "../MotionPreferences";

const KIND_ICONS: Record<OrganisationKind, LucideIcon> = {
  business: Building2Icon,
  state: LandmarkIcon,
  education: SchoolIcon,
  health: HospitalIcon,
};

/**
 * A quiet monochrome avatar. Organisations show an icon for their legal form
 * or purpose when the name states one; otherwise, and for people, initials.
 */
export function Monogram({
  name,
  round = false,
  organisation,
}: {
  name: string;
  round?: boolean;
  /** The full saved organisation name: its legal form or purpose picks an icon. */
  organisation?: string;
}) {
  const kind = organisation ? organisationKind(organisation) : null;
  const Icon = kind ? KIND_ICONS[kind] : null;
  return (
    <span
      className={cx("dir-avatar", round && "dir-avatar--round")}
      data-kind={kind ?? undefined}
      aria-hidden="true"
    >
      {Icon ? <Icon /> : monogram(name)}
    </span>
  );
}

/**
 * The cursor spotlight for table rows: one listener on the table body marks the
 * row under the pointer and passes the pointer position to CSS (.dir-row). It
 * uses the same radius and strength as the card glow; off without motion.
 */
export function useRowSpotlight<T extends HTMLElement>() {
  const { enabled } = useMotionPreferences();
  const lit = useRef<HTMLElement | null>(null);
  const clear = () => {
    if (lit.current) delete lit.current.dataset.spot;
    lit.current = null;
  };
  return {
    onPointerMove: (event: PointerEvent<T>) => {
      if (!enabled || event.pointerType === "touch") return;
      const row = (event.target as Element).closest<HTMLElement>(".dir-row");
      if (row !== lit.current) clear();
      if (!row) return;
      const box = row.getBoundingClientRect();
      row.dataset.spot = "true";
      row.style.setProperty("--spot-x", `${event.clientX - box.left}px`);
      row.style.setProperty("--spot-y", `${event.clientY - box.top}px`);
      row.style.setProperty("--row-w", `${box.width}px`);
      lit.current = row;
    },
    onPointerLeave: clear,
  };
}

/** A thin bar showing a value relative to the largest one on the page. */
export function MiniBar({ value, max }: { value: number; max: number }) {
  const share = max > 0 ? Math.min(1, Math.max(0, value / max)) : 0;
  return (
    <span className="dir-bar" aria-hidden="true">
      <span style={{ "--share": share } as CSSProperties} />
    </span>
  );
}

/**
 * A column header that sorts. The field sorts ascending first unless
 * descFirst; the arrow turns with the direction.
 */
export function SortHeader({
  label,
  field,
  ordering,
  onSort,
  descFirst = false,
  className,
}: {
  label: string;
  field: string;
  ordering: string;
  onSort: (ordering: string) => void;
  descFirst?: boolean;
  className?: string;
}) {
  const { t } = useI18n();
  const active = ordering === field || ordering === `-${field}`;
  const descending = ordering === `-${field}`;
  const next = active
    ? descending
      ? field
      : `-${field}`
    : descFirst
      ? `-${field}`
      : field;
  return (
    <th
      scope="col"
      role="columnheader"
      className={className}
      aria-sort={active ? (descending ? "descending" : "ascending") : "none"}
    >
      <button
        type="button"
        className="dir-sort"
        data-active={active || undefined}
        onClick={() => onSort(next)}
        title={t("Sort by {column}", { column: label })}
      >
        {label}
        <ChevronUpIcon
          aria-hidden="true"
          className="dir-sort__arrow"
          data-direction={descending ? "down" : "up"}
        />
      </button>
    </th>
  );
}

export type DirectoryView = "list" | "cards";

/** The remembered list or cards layout for one directory. */
export function useViewMode(key: string) {
  const storage = `iz2-directory-view:${key}`;
  const [view, setView] = useState<DirectoryView>(() => {
    try {
      return localStorage.getItem(storage) === "cards" ? "cards" : "list";
    } catch {
      return "list";
    }
  });
  const choose = (next: DirectoryView) => {
    setView(next);
    try {
      localStorage.setItem(storage, next);
    } catch {
      /* Private mode: the choice lasts for this visit. */
    }
  };
  return [view, choose] as const;
}

/** Segmented list / cards switch with a sliding marker. */
export function ViewToggle({
  value,
  onChange,
}: {
  value: DirectoryView;
  onChange: (view: DirectoryView) => void;
}) {
  const { t } = useI18n();
  const { enabled } = useMotionPreferences();
  const id = useId();
  const options: [DirectoryView, string, ReactNode][] = [
    ["list", t("List"), <ListIcon key="list" aria-hidden="true" />],
    ["cards", t("Cards"), <LayoutGridIcon key="cards" aria-hidden="true" />],
  ];
  return (
    <div className="dir-view" role="group" aria-label={t("Layout")}>
      {options.map(([key, label, icon]) => (
        <button
          key={key}
          type="button"
          aria-pressed={value === key}
          onClick={() => onChange(key)}
        >
          {value === key && (
            <motion.span
              layoutId={`${id}-view`}
              className="dir-view__marker"
              transition={
                enabled
                  ? { type: "spring", stiffness: 420, damping: 34 }
                  : { duration: 0 }
              }
            />
          )}
          {icon}
          <span>{label}</span>
        </button>
      ))}
    </div>
  );
}

/** An ⓘ button whose explanation shows on hover or focus. */
export function InfoTip({ text, label }: { text: ReactNode; label: string }) {
  const id = useId();
  return (
    <span className="dir-tip">
      <button type="button" aria-label={label} aria-describedby={id}>
        <InfoIcon aria-hidden="true" />
      </button>
      <span role="tooltip" id={id} className="dir-tip__bubble">
        {text}
      </span>
    </span>
  );
}

/** Open the record: the same square button as the preview toggle. */
export function OpenButton({ to, label }: { to: string; label: string }) {
  return (
    <Link className="dir-action" to={to} aria-label={label} title={label}>
      <ArrowRightIcon aria-hidden="true" />
    </Link>
  );
}

/** The chevron that opens a row preview. */
export function ExpandToggle({
  open,
  controls,
  label,
  onToggle,
}: {
  open: boolean;
  controls: string;
  label: string;
  onToggle: () => void;
}) {
  return (
    <button
      type="button"
      className="dir-action dir-expand"
      title={label}
      aria-expanded={open}
      aria-controls={controls}
      aria-label={label}
      onClick={(event) => {
        event.stopPropagation();
        onToggle();
      }}
    >
      <ChevronDownIcon aria-hidden="true" />
    </button>
  );
}

/**
 * Keep the last loaded data while the next page or filter loads, so the list
 * fades between results instead of flashing empty.
 */
export function useHeldData<T>(data: T | null | undefined, path: string) {
  const held = useRef<{ data: T; path: string } | null>(null);
  if (data) held.current = { data, path };
  return {
    data: data ?? held.current?.data ?? null,
    stale: !data && !!held.current && held.current.path !== path,
  };
}

/** Shimmering placeholders shaped like the coming rows or cards. */
export function DirectorySkeleton({
  view,
  rows = 6,
}: {
  view: DirectoryView;
  rows?: number;
}) {
  const { t } = useI18n();
  return (
    <div
      className={cx("dir-skeleton", view === "cards" && "dir-skeleton--cards")}
      role="status"
      aria-label={t("Loading records")}
    >
      {Array.from({ length: rows }, (_, index) => (
        <div
          className="dir-skeleton__row"
          key={index}
          style={{ "--row": index } as CSSProperties}
        >
          <span className="dir-skeleton__avatar" />
          <span className="dir-skeleton__lines">
            <span />
            <span />
          </span>
          <span className="dir-skeleton__metric" />
        </div>
      ))}
    </div>
  );
}

/**
 * One open preview per list. The previous row stays mounted while it closes,
 * so both opening and closing animate.
 */
export function usePreview<K extends string | number>(reset: unknown) {
  const [open, setOpen] = useState<K | null>(null);
  const [mounted, setMounted] = useState<K[]>([]);
  useEffect(() => {
    setOpen(null);
    setMounted([]);
  }, [reset]);
  return {
    isOpen: (key: K) => open === key,
    isMounted: (key: K) => open === key || mounted.includes(key),
    toggle: (key: K) => {
      setMounted((list) => (list.includes(key) ? list : [...list, key]));
      setOpen((current) => (current === key ? null : key));
    },
    closed: (key: K) =>
      setMounted((list) => list.filter((item) => item !== key)),
  };
}

/** Animate a preview open and closed; on reduced motion it simply appears. */
export function Reveal({
  open,
  id,
  children,
  onClosed,
}: {
  open: boolean;
  id: string;
  children: ReactNode;
  onClosed?: () => void;
}) {
  const { enabled } = useMotionPreferences();
  const [mounted, setMounted] = useState(open);
  useEffect(() => {
    if (open) setMounted(true);
    else if (!enabled) {
      setMounted(false);
      onClosed?.();
    }
  }, [open, enabled]);
  if (!mounted) return null;
  return (
    <motion.div
      id={id}
      className="dir-reveal"
      initial={enabled ? { height: 0, opacity: 0 } : false}
      animate={
        open ? { height: "auto", opacity: 1 } : { height: 0, opacity: 0 }
      }
      transition={{ duration: enabled ? 0.32 : 0, ease: [0.22, 1, 0.36, 1] }}
      onAnimationComplete={() => {
        if (!open) {
          setMounted(false);
          onClosed?.();
        }
      }}
    >
      {children}
    </motion.div>
  );
}
