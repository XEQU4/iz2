import {
  useCallback,
  useEffect,
  useSyncExternalStore,
  type ReactNode,
} from "react";
import { commonMessages } from "./common";
import { entityMessages } from "./entities";
import { graphMessages } from "./graph";
import { shellMessages } from "./shell";
import { commonMessagesKk } from "./kk/common";
import { entityMessagesKk } from "./kk/entities";
import { graphMessagesKk } from "./kk/graph";
import { shellMessagesKk } from "./kk/shell";

export type Language = "en" | "ru" | "kk";
export type MessageValues = Record<string, string | number>;
export const LANGUAGE_STORAGE_KEY = "iz2-language";
/** Interface languages in switch order. English messages are the catalogue keys. */
export const LANGUAGES: readonly Language[] = ["en", "ru", "kk"];
/** Russian and Kazakh catalogues, keyed by the English message. */
export const catalogues: Record<
  Exclude<Language, "en">,
  Record<string, string>
> = {
  ru: {
    ...commonMessages,
    ...entityMessages,
    ...graphMessages,
    ...shellMessages,
  },
  kk: {
    ...commonMessagesKk,
    ...entityMessagesKk,
    ...graphMessagesKk,
    ...shellMessagesKk,
  },
};
const LOCALES = { en: "en-US", ru: "ru-RU", kk: "kk-KZ" } as const;
/** Intl locale for dates and numbers; English keeps day-month order (en-GB). */
/**
 * The Intl locale for numbers and dates. Kazakh writes numbers like Russian (a
 * no-break space between thousands, a decimal comma), and many browsers ship no
 * Kazakh ICU data, so Kazakh numbers use the Russian rules; Kazakh dates are
 * built in lib/utils.
 */
export function formatLocale(selected: Language = language): string {
  return { en: "en-GB", ru: "ru-RU", kk: "ru-RU" }[selected];
}
const listeners = new Set<() => void>();
const has = (object: object, key: string) =>
  Object.prototype.hasOwnProperty.call(object, key);
export const isLanguage = (value: unknown): value is Language =>
  value === "en" || value === "ru" || value === "kk";

function readPreference(): Language {
  try {
    const stored = localStorage.getItem(LANGUAGE_STORAGE_KEY);
    return isLanguage(stored) ? stored : "en";
  } catch {
    return "en";
  }
}
let language: Language = readPreference();
export function getLanguage(): Language {
  return language;
}
/** The language the visitor picked with the switch, or undefined if never picked. */
export function chosenLanguage(): Language | undefined {
  try {
    const stored = localStorage.getItem(LANGUAGE_STORAGE_KEY);
    return isLanguage(stored) ? stored : undefined;
  } catch {
    return undefined;
  }
}
export function setLanguage(next: Language): void {
  if (!isLanguage(next)) return;
  try {
    localStorage.setItem(LANGUAGE_STORAGE_KEY, next);
  } catch {
    /* The in-memory preference remains usable. */
  }
  if (next === language) return;
  language = next;
  listeners.forEach((notify) => notify());
}
function storageChanged(event: StorageEvent): void {
  if (event.key !== LANGUAGE_STORAGE_KEY && event.key !== null) return;
  const next = readPreference();
  if (next === language) return;
  language = next;
  listeners.forEach((notify) => notify());
}
function subscribe(notify: () => void): () => void {
  if (listeners.size === 0) window.addEventListener("storage", storageChanged);
  listeners.add(notify);
  return () => {
    listeners.delete(notify);
    if (listeners.size === 0)
      window.removeEventListener("storage", storageChanged);
  };
}

/** Whether the interface catalogue has this message (and so translated renderings). */
export function isKnownMessage(message: string): boolean {
  return has(catalogues.ru, message);
}

/** Translate application messages only. Source values and saved prose remain original. */
export function translate(
  message: string,
  values?: MessageValues,
  selected: Language = language,
): string {
  const pattern =
    selected !== "en" && has(catalogues[selected], message)
      ? catalogues[selected][message]
      : message;
  return pattern.replace(/\{(\w+)\}/g, (placeholder, key: string) =>
    values && Object.prototype.hasOwnProperty.call(values, key)
      ? String(values[key])
      : placeholder,
  );
}
export function useI18n() {
  const selected = useSyncExternalStore(
    subscribe,
    getLanguage,
    () => "en" as Language,
  );
  const t = useCallback(
    (message: string, values?: MessageValues) =>
      translate(message, values, selected),
    [selected],
  );
  return {
    language: selected,
    locale: LOCALES[selected],
    t,
    setLanguage,
  };
}

export function LanguageProvider({ children }: { children: ReactNode }) {
  const { language: selected } = useI18n();
  useEffect(() => {
    document.documentElement.lang = selected;
  }, [selected]);
  return children;
}

const LANGUAGE_NAMES: Record<Language, string> = {
  en: "English",
  ru: "Русский",
  kk: "Қазақша",
};
const FLAGS: Record<Language, ReactNode> = {
  en: (
    <svg viewBox="0 0 60 40" focusable="false">
      <path fill="#334261" d="M0 0h60v40H0z" />
      <path stroke="#f4f3ef" strokeWidth="9" d="m0 0 60 40m0-40L0 40" />
      <path stroke="#b7535a" strokeWidth="3" d="m0 0 60 40m0-40L0 40" />
      <path stroke="#f4f3ef" strokeWidth="13" d="M30 0v40M0 20h60" />
      <path stroke="#b7535a" strokeWidth="7" d="M30 0v40M0 20h60" />
    </svg>
  ),
  ru: (
    <svg viewBox="0 0 60 40" focusable="false">
      <path fill="#f4f3ef" d="M0 0h60v14H0z" />
      <path fill="#51699c" d="M0 14h60v13H0z" />
      <path fill="#b7535a" d="M0 27h60v13H0z" />
    </svg>
  ),
  // Sky-blue field, sun with rays, steppe eagle as an arc and the hoist ornament
  // as a stripe: simplified to read at 20 px in the same muted palette.
  kk: (
    <svg viewBox="0 0 60 40" focusable="false">
      <path fill="#4a9cb0" d="M0 0h60v40H0z" />
      <path fill="#d6b04e" d="M4 3h3.5v34H4z" />
      <circle cx="33" cy="16" r="6" fill="#d6b04e" />
      <circle
        cx="33"
        cy="16"
        r="9.5"
        fill="none"
        stroke="#d6b04e"
        strokeWidth="2"
        strokeDasharray="2.2 1.8"
      />
      <path
        fill="none"
        stroke="#d6b04e"
        strokeWidth="2.4"
        strokeLinecap="round"
        d="M22 29q11 6 22 0"
      />
    </svg>
  ),
};

/** EN / RU / KZ: one button per language, the current one pressed. */
export function LanguageSwitch() {
  const { language: selected } = useI18n();
  return (
    <div
      className="language-switch"
      role="group"
      aria-label="Language · Язык · Тіл"
      data-language={selected}
    >
      {LANGUAGES.map((code) => (
        <button
          key={code}
          type="button"
          className={`language-flag${selected === code ? " active" : ""}`}
          aria-pressed={selected === code}
          aria-label={LANGUAGE_NAMES[code]}
          title={`${LANGUAGE_NAMES[code]} (${code === "kk" ? "KZ" : code.toUpperCase()})`}
          lang={code}
          onClick={() => setLanguage(code)}
        >
          {FLAGS[code]}
        </button>
      ))}
    </div>
  );
}
