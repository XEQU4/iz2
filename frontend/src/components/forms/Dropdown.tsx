import { CheckIcon, ChevronDownIcon } from "lucide-react";
import {
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
  type KeyboardEvent,
} from "react";
import { createPortal } from "react-dom";
import { cx } from "../../lib/utils";
import "./Dropdown.css";

export interface DropdownOption<V extends string = string> {
  value: V;
  label: string;
}

export interface DropdownProps<V extends string = string> {
  /** Accessible name; shown above the control unless hideLabel is set. */
  label: string;
  value: V;
  options: readonly DropdownOption<V>[];
  onChange: (value: V) => void;
  hideLabel?: boolean;
  className?: string;
  disabled?: boolean;
}

const TYPEAHEAD_RESET_MS = 500;
const LIST_GAP = 6;
const LIST_MAX_HEIGHT = 280;

/**
 * A select-only combobox (WAI-ARIA APG pattern): focus stays on the button and
 * aria-activedescendant names the highlighted option. Supports arrows,
 * Home/End, PageUp/PageDown, Enter/Space, Escape, Tab and type-ahead.
 */
export function Dropdown<V extends string = string>({
  label,
  value,
  options,
  onChange,
  hideLabel = false,
  className,
  disabled = false,
}: DropdownProps<V>) {
  const baseId = useId();
  const labelId = `${baseId}-label`;
  const listId = `${baseId}-list`;
  const optionId = (index: number) => `${baseId}-option-${index}`;
  const root = useRef<HTMLDivElement>(null);
  const list = useRef<HTMLUListElement>(null);
  const selectedIndex = Math.max(
    0,
    options.findIndex((option) => option.value === value),
  );
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(selectedIndex);
  const [place, setPlace] = useState<CSSProperties>({});
  const typed = useRef({ text: "", at: 0 });

  const show = useCallback(
    (index = selectedIndex) => {
      setActive(index);
      setOpen(true);
    },
    [selectedIndex],
  );
  const commit = (index: number) => {
    const option = options[index];
    setOpen(false);
    if (option && option.value !== value) onChange(option.value);
  };

  // Close on an outside press; a press on the list itself keeps focus.
  useEffect(() => {
    if (!open) return;
    const outside = (event: PointerEvent) => {
      const target = event.target as Node;
      if (!root.current?.contains(target) && !list.current?.contains(target))
        setOpen(false);
    };
    document.addEventListener("pointerdown", outside);
    return () => document.removeEventListener("pointerdown", outside);
  }, [open]);

  // The list renders in a portal above every container (no clipping by an
  // overflow: hidden panel); it follows the button and opens upwards when the
  // space below is too small.
  useLayoutEffect(() => {
    if (!open) return;
    const button = root.current?.querySelector("button");
    if (!button) return;
    const position = () => {
      // The whole control, so a name inside the pill counts as well.
      const box = button.getBoundingClientRect();
      const pill = root.current!.getBoundingClientRect();
      const below = window.innerHeight - box.bottom - LIST_GAP * 2;
      const above = box.top - LIST_GAP * 2;
      const wanted = Math.min(
        LIST_MAX_HEIGHT,
        list.current?.scrollHeight ?? LIST_MAX_HEIGHT,
      );
      const up = below < wanted && above > below;
      setPlace({
        left: pill.left,
        minWidth: pill.width,
        maxHeight: Math.max(120, Math.min(LIST_MAX_HEIGHT, up ? above : below)),
        ...(up
          ? { bottom: window.innerHeight - box.top + LIST_GAP }
          : { top: box.bottom + LIST_GAP }),
      });
    };
    position();
    window.addEventListener("resize", position);
    window.addEventListener("scroll", position, true);
    return () => {
      window.removeEventListener("resize", position);
      window.removeEventListener("scroll", position, true);
    };
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const item = list.current?.children[active] as HTMLElement | undefined;
    if (typeof item?.scrollIntoView === "function")
      item.scrollIntoView({ block: "nearest" });
  }, [active, open]);

  const findTyped = (key: string) => {
    const now = Date.now();
    const state = typed.current;
    state.text = now - state.at > TYPEAHEAD_RESET_MS ? key : state.text + key;
    state.at = now;
    const query = state.text.toLocaleLowerCase();
    // Repeating one letter cycles through the options that start with it.
    const cycling = Array.from(query).every((letter) => letter === query[0]);
    const start = open ? active : selectedIndex;
    const ordered = options
      .map((option, index) => ({ option, index }))
      .slice(start + 1)
      .concat(
        options.map((option, index) => ({ option, index })).slice(0, start + 1),
      );
    const match = (prefix: string) =>
      ordered.find(({ option }) =>
        option.label.toLocaleLowerCase().startsWith(prefix),
      );
    const found = match(query) ?? (cycling ? match(query[0]) : undefined);
    if (found || state.text === key) return found?.index;
    // No option continues the earlier letters: start a new search.
    state.text = key;
    return match(key.toLocaleLowerCase())?.index;
  };

  const onKeyDown = (event: KeyboardEvent<HTMLButtonElement>) => {
    const last = options.length - 1;
    const { key } = event;
    if (!open) {
      if (["ArrowDown", "ArrowUp", "Enter", " "].includes(key)) {
        event.preventDefault();
        show();
      } else if (key === "Home" || key === "End") {
        event.preventDefault();
        show(key === "Home" ? 0 : last);
      } else if (key.length === 1 && !event.ctrlKey && !event.metaKey) {
        const index = findTyped(key);
        if (index !== undefined) show(index);
      }
      return;
    }
    switch (key) {
      case "ArrowDown":
        event.preventDefault();
        if (event.altKey) commit(active);
        else setActive(Math.min(active + 1, last));
        break;
      case "ArrowUp":
        event.preventDefault();
        if (event.altKey) commit(active);
        else setActive(Math.max(active - 1, 0));
        break;
      case "Home":
        event.preventDefault();
        setActive(0);
        break;
      case "End":
        event.preventDefault();
        setActive(last);
        break;
      case "PageDown":
        event.preventDefault();
        setActive(Math.min(active + 10, last));
        break;
      case "PageUp":
        event.preventDefault();
        setActive(Math.max(active - 10, 0));
        break;
      case "Enter":
      case " ":
        event.preventDefault();
        commit(active);
        break;
      case "Escape":
        event.preventDefault();
        setOpen(false);
        break;
      case "Tab":
        commit(active);
        break;
      default:
        if (key.length === 1 && !event.ctrlKey && !event.metaKey) {
          const index = findTyped(key);
          if (index !== undefined) setActive(index);
        }
    }
  };

  return (
    <div ref={root} className={cx("iz2-dropdown", className)} data-open={open}>
      <span
        id={labelId}
        className={hideLabel ? "sr-only" : "iz2-dropdown__label"}
      >
        {label}
      </span>
      <button
        type="button"
        role="combobox"
        className="iz2-dropdown__button"
        aria-labelledby={labelId}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={listId}
        aria-activedescendant={open ? optionId(active) : undefined}
        disabled={disabled}
        onClick={() => (open ? setOpen(false) : show())}
        onKeyDown={onKeyDown}
        onBlur={() => setOpen(false)}
      >
        <span className="iz2-dropdown__value">
          {options[selectedIndex]?.label}
        </span>
        <ChevronDownIcon aria-hidden="true" className="iz2-dropdown__chevron" />
      </button>
      {createPortal(
        <ul
          ref={list}
          id={listId}
          role="listbox"
          aria-labelledby={labelId}
          className="iz2-dropdown__list"
          hidden={!open}
          tabIndex={-1}
          style={place}
        >
          {options.map((option, index) => (
            <li
              key={option.value}
              id={optionId(index)}
              role="option"
              aria-selected={option.value === value}
              data-active={open && index === active}
              className="iz2-dropdown__option"
              onPointerMove={() => setActive(index)}
              // Keep focus on the button so the blur does not close first.
              onMouseDown={(event) => event.preventDefault()}
              onClick={() => commit(index)}
            >
              <span>{option.label}</span>
              <CheckIcon aria-hidden="true" className="iz2-dropdown__check" />
            </li>
          ))}
        </ul>,
        document.body,
      )}
    </div>
  );
}
