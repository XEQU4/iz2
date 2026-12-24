import { useEffect, useId, useRef, useState, type KeyboardEvent } from "react";
import { CheckIcon, ChevronDownIcon } from "lucide-react";
import {
  FLAGS,
  LANGUAGE_NAMES,
  LANGUAGES,
  setLanguage,
  useI18n,
  type Language,
} from "../../i18n";
import { withTransition } from "../../lib/transition";
import "./controls.css";

const CODES: Record<Language, string> = { en: "EN", ru: "RU", kk: "KZ" };

/** The flag and code of the current language; the menu names all of them. */
export function LanguageMenu() {
  const { language } = useI18n();
  const id = useId();
  const root = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const items = useRef<(HTMLButtonElement | null)[]>([]);
  const [open, setOpen] = useState(false);
  const current = LANGUAGES.indexOf(language);
  const [lit, setLit] = useState(current);

  useEffect(() => {
    if (!open) return;
    items.current[current]?.focus();
    const outside = (event: PointerEvent) => {
      if (!root.current?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener("pointerdown", outside);
    return () => document.removeEventListener("pointerdown", outside);
    // Focus moves once, when the menu opens.
  }, [open]);

  function close() {
    setOpen(false);
    trigger.current?.focus();
  }
  function onKeyDown(event: KeyboardEvent) {
    if (!open) {
      if (event.key !== "ArrowDown") return;
      event.preventDefault();
      setLit(current);
      return setOpen(true);
    }
    const last = LANGUAGES.length - 1;
    const next = {
      ArrowDown: lit === last ? 0 : lit + 1,
      ArrowUp: lit === 0 ? last : lit - 1,
      Home: 0,
      End: last,
    }[event.key];
    if (next !== undefined) {
      event.preventDefault();
      items.current[next]?.focus();
    } else if (event.key === "Escape") {
      event.stopPropagation();
      close();
    } else if (event.key === "Tab") setOpen(false);
  }
  return (
    <div className="language-menu" ref={root} onKeyDown={onKeyDown}>
      <button
        ref={trigger}
        type="button"
        className="language-trigger"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? id : undefined}
        aria-label={`Language · Язык · Тіл: ${LANGUAGE_NAMES[language]}`}
        onClick={() => {
          setLit(current);
          setOpen(!open);
        }}
      >
        <span className="language-round">{FLAGS[language]}</span>
        <span>{CODES[language]}</span>
        <ChevronDownIcon aria-hidden="true" />
      </button>
      {open && (
        <div
          id={id}
          className="language-list"
          role="menu"
          aria-label="Language · Язык · Тіл"
        >
          <span
            className="language-lit"
            aria-hidden="true"
            style={{ transform: `translateY(${lit * 100}%)` }}
          />
          {LANGUAGES.map((code, i) => (
            <button
              key={code}
              ref={(node) => {
                items.current[i] = node;
              }}
              type="button"
              role="menuitemradio"
              aria-checked={code === language}
              tabIndex={-1}
              lang={code}
              style={{ animationDelay: 40 + i * 45 + "ms" }}
              onFocus={() => setLit(i)}
              onPointerEnter={() => setLit(i)}
              onClick={() => {
                close();
                if (code !== language) withTransition(() => setLanguage(code));
              }}
            >
              <span className="language-round">{FLAGS[code]}</span>
              <span>{LANGUAGE_NAMES[code]}</span>
              <CheckIcon aria-hidden="true" />
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
