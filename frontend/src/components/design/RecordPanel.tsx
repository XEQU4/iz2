import {
  ArrowRightIcon,
  ChevronDownIcon,
  ChevronUpIcon,
  PanelRightIcon,
  XIcon,
} from "lucide-react";
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type MouseEvent,
  type ReactNode,
} from "react";
import { createPortal } from "react-dom";
import { Link, useSearchParams } from "react-router-dom";
import { translate as t, useI18n } from "../../i18n";
import { useMotionPreferences } from "../MotionPreferences";
import "./RecordPanel.css";

const PARAM = "open";
/** How long the panel takes to leave; the same as in RecordPanel.css. */
const LEAVE_MS = 260;

/**
 * Which record of a list is open beside it. The id lives in the address, so a
 * link keeps it and Back closes the panel. `reset` is the current query: a new
 * page or filter closes the record.
 */
export function useRecordPanel(ids: number[], reset: string) {
  const [params, setParams] = useSearchParams();
  const raw = params.get(PARAM) ?? "";
  const id = /^[1-9]\d{0,15}$/.test(raw) ? Number(raw) : null;
  const show = useCallback(
    (next: number | null, replace: boolean) =>
      setParams(
        (now) => {
          const changed = new URLSearchParams(now);
          if (next === null) changed.delete(PARAM);
          else changed.set(PARAM, String(next));
          return changed;
        },
        { replace, preventScrollReset: true },
      ),
    [setParams],
  );
  const known = useRef(reset);
  useEffect(() => {
    if (known.current === reset) return;
    known.current = reset;
    if (id !== null) show(null, true);
  }, [reset]);
  const place = id === null ? -1 : ids.indexOf(id);
  const neighbour = (step: number) =>
    place < 0 ? undefined : ids[place + step];
  return {
    id,
    /** Opens the record; pressing the open one again closes it. */
    toggle: (next: number) => show(next === id ? null : next, id !== null),
    close: () => {
      show(null, true);
      if (id !== null)
        document
          .querySelector<HTMLElement>(`[data-record="${id}"]`)
          ?.focus({ preventScroll: true });
    },
    previous: neighbour(-1),
    next: neighbour(1),
    go: (next: number) => {
      show(next, true);
      document
        .querySelector(`[data-record="${next}"]`)
        ?.scrollIntoView?.({ block: "nearest" });
    },
  };
}
export type RecordPanelState = ReturnType<typeof useRecordPanel>;

/** A plain press opens the panel; a new tab or window still gets the page. */
export const opensPanel = (event: MouseEvent) =>
  event.button === 0 &&
  !event.ctrlKey &&
  !event.metaKey &&
  !event.shiftKey &&
  !event.altKey;

/** The mark at the end of a row: it opens at the side. */
export function PanelMark() {
  return (
    <span className="dir-peek" aria-hidden="true">
      <PanelRightIcon />
    </span>
  );
}

/**
 * The record beside its list. On a wide screen the list moves over and stays
 * usable; on a small one the panel covers it.
 */
export function RecordPanel({
  state,
  label,
  href,
  children,
}: {
  state: RecordPanelState;
  /** What the panel holds, for screen readers. */
  label: string;
  /** The full page of the record, when it has one. */
  href?: string;
  children: ReactNode;
}) {
  useI18n();
  const { enabled } = useMotionPreferences();
  const open = state.id !== null;
  const [leaving, setLeaving] = useState(false);
  const kept = useRef<{ children: ReactNode; href?: string }>({ children });
  if (open) kept.current = { children, href };
  const panel = useRef<HTMLDivElement>(null);
  const body = useRef<HTMLDivElement>(null);
  const current = useRef(state);
  current.current = state;

  const wasOpen = useRef(false);
  useLayoutEffect(() => {
    const root = document.documentElement;
    if (open) root.dataset.panel = "open";
    else delete root.dataset.panel;
    if (!open && wasOpen.current && enabled) {
      setLeaving(true);
      const timer = window.setTimeout(() => setLeaving(false), LEAVE_MS);
      wasOpen.current = false;
      return () => {
        window.clearTimeout(timer);
        setLeaving(false);
      };
    }
    wasOpen.current = open;
  }, [open]);
  useEffect(
    () => () => {
      delete document.documentElement.dataset.panel;
    },
    [],
  );
  useEffect(() => {
    if (!open) return;
    body.current?.scrollTo?.({ top: 0 });
    panel.current?.focus({ preventScroll: true });
  }, [state.id]);
  useEffect(() => {
    if (!open) return;
    const keys = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      if (
        event.defaultPrevented ||
        event.ctrlKey ||
        event.metaKey ||
        event.altKey ||
        target?.closest?.(
          "input, select, textarea, [role=listbox], [role=combobox], [aria-modal=true]",
        ) ||
        document.querySelector(".command-overlay, .shell-veil")
      )
        return;
      const { close, go, previous, next } = current.current;
      if (event.key === "Escape") close();
      else if (event.key === "ArrowDown" && next !== undefined) go(next);
      else if (event.key === "ArrowUp" && previous !== undefined) go(previous);
      else return;
      event.preventDefault();
    };
    document.addEventListener("keydown", keys);
    return () => document.removeEventListener("keydown", keys);
  }, [open]);

  if (!open && !leaving) return null;
  const shown = kept.current;
  return createPortal(
    <>
      <div
        className="rp-veil"
        data-leaving={leaving || undefined}
        onClick={state.close}
      />
      <div
        ref={panel}
        className="ui rp"
        role="dialog"
        aria-label={label}
        tabIndex={-1}
        data-leaving={leaving || undefined}
      >
        <div className="rp-bar">
          <button
            type="button"
            className="ui-icon-button"
            aria-label={t("Previous record")}
            title={t("Previous record") + " ↑"}
            disabled={state.previous === undefined}
            onClick={() => state.go(state.previous!)}
          >
            <ChevronUpIcon aria-hidden="true" />
          </button>
          <button
            type="button"
            className="ui-icon-button"
            aria-label={t("Next record")}
            title={t("Next record") + " ↓"}
            disabled={state.next === undefined}
            onClick={() => state.go(state.next!)}
          >
            <ChevronDownIcon aria-hidden="true" />
          </button>
          {shown.href && (
            <Link className="rp-page" to={shown.href}>
              {t("Open the full page")}
              <ArrowRightIcon aria-hidden="true" />
            </Link>
          )}
          <button
            type="button"
            className="ui-icon-button rp-close"
            aria-label={t("Close panel")}
            title={t("Close panel") + " Esc"}
            onClick={state.close}
          >
            <XIcon aria-hidden="true" />
          </button>
        </div>
        {/* A new record starts its entrance again. */}
        <div className="rp-body" ref={body} key={state.id ?? "leaving"}>
          {shown.children}
        </div>
      </div>
    </>,
    document.body,
  );
}

/** One titled block of the panel. */
export function PanelSection({
  title,
  count,
  children,
}: {
  title: string;
  count?: number;
  children: ReactNode;
}) {
  return (
    <section className="rp-section">
      <h3>
        {title}
        {!!count && <span>{count}</span>}
      </h3>
      {children}
    </section>
  );
}

/** Names on the left, saved values on the right; an empty value is left out. */
export function PanelFacts({
  rows,
}: {
  rows: [name: string, value: ReactNode][];
}) {
  return (
    <dl className="rp-facts">
      {rows
        .filter(
          ([, value]) => value !== null && value !== "" && value !== undefined,
        )
        .map(([name, value]) => (
          <div key={name}>
            <dt>{name}</dt>
            <dd>{value}</dd>
          </div>
        ))}
    </dl>
  );
}

/** A list of linked records: a name and one quiet line. */
export function PanelList({
  loading,
  empty,
  items,
}: {
  loading: boolean;
  empty: string;
  items: {
    key: string | number;
    name: string;
    title?: string;
    to?: string;
    note?: ReactNode;
    value?: ReactNode;
  }[];
}) {
  useI18n();
  if (loading) return <p className="rp-quiet">{t("Loading…")}</p>;
  if (!items.length) return <p className="rp-quiet">{empty}</p>;
  return (
    <ul className="rp-list">
      {items.map(({ key, name, title, to, note, value }) => {
        const content = (
          <>
            <span>
              <strong>{name}</strong>
              {note && <small>{note}</small>}
            </span>
            {value && <b>{value}</b>}
            {to && <ArrowRightIcon aria-hidden="true" />}
          </>
        );
        return (
          <li key={key} title={title}>
            {to ? <Link to={to}>{content}</Link> : <div>{content}</div>}
          </li>
        );
      })}
    </ul>
  );
}
