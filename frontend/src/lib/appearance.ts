/**
 * The visitor's palette and theme. It lives in this browser, so
 * it also works for guests. Importing the module applies the saved choice to
 * <html> before React renders; styles/tokens.css holds the colours.
 */
import { useSyncExternalStore } from "react";

export const PALETTES = [
  { id: "lime", name: "Graphite and green" },
  { id: "burgundy", name: "Burgundy and ivory" },
  { id: "racing", name: "Racing green" },
  { id: "oxford", name: "Oxford blue" },
  { id: "gulf", name: "Le Mans" },
  { id: "silver", name: "Silver and red" },
  { id: "mono", name: "Black and white" },
] as const;
export type PaletteId = (typeof PALETTES)[number]["id"];

export const THEMES = ["light", "dark", "system"] as const;
export type ThemeChoice = (typeof THEMES)[number];

export interface Appearance {
  palette: PaletteId;
  theme: ThemeChoice;
  /** The theme in effect once "system" is resolved. */
  resolved: "light" | "dark";
  /** Whether Deepo keeps the visitor company in the menu. */
  deepo: boolean;
}

export const APPEARANCE_STORAGE_KEY = "iz2.appearance.v1";
const DARK_QUERY = "(prefers-color-scheme: dark)";

const isPalette = (value: unknown): value is PaletteId =>
  PALETTES.some((palette) => palette.id === value);
const isTheme = (value: unknown): value is ThemeChoice =>
  THEMES.includes(value as ThemeChoice);

function systemTheme(): "light" | "dark" {
  return typeof window.matchMedia === "function" &&
    window.matchMedia(DARK_QUERY).matches
    ? "dark"
    : "light";
}

function complete(value: Partial<Record<string, unknown>>): Appearance {
  const theme = isTheme(value.theme) ? value.theme : "system";
  return {
    palette: isPalette(value.palette) ? value.palette : "lime",
    theme,
    resolved: theme === "system" ? systemTheme() : theme,
    deepo: value.deepo !== false,
  };
}

function read(): Appearance {
  try {
    const saved: unknown = JSON.parse(
      localStorage.getItem(APPEARANCE_STORAGE_KEY) ?? "{}",
    );
    return complete(saved && typeof saved === "object" ? saved : {});
  } catch {
    return complete({});
  }
}

let current = read();
const listeners = new Set<() => void>();

function publish(next: Appearance) {
  current = next;
  document.documentElement.dataset.palette = next.palette;
  document.documentElement.dataset.theme = next.resolved;
  listeners.forEach((notify) => notify());
}

export function setAppearance(
  change: Partial<Pick<Appearance, "palette" | "theme" | "deepo">>,
) {
  const next = complete({ ...current, ...change });
  try {
    localStorage.setItem(
      APPEARANCE_STORAGE_KEY,
      JSON.stringify({
        palette: next.palette,
        theme: next.theme,
        deepo: next.deepo,
      }),
    );
  } catch {
    /* The choice still applies until the page is closed. */
  }
  publish(next);
}

/** The header button: from the theme on screen to the other one. */
export function toggleTheme() {
  setAppearance({ theme: current.resolved === "dark" ? "light" : "dark" });
}

publish(current);
window.addEventListener("storage", (event) => {
  if (event.key === APPEARANCE_STORAGE_KEY || event.key === null)
    publish(read());
});
if (typeof window.matchMedia === "function")
  window.matchMedia(DARK_QUERY).addEventListener?.("change", () => {
    if (current.theme === "system") publish(complete({ ...current }));
  });

function subscribe(notify: () => void) {
  listeners.add(notify);
  return () => {
    listeners.delete(notify);
  };
}

export function useAppearance(): Appearance {
  return useSyncExternalStore(subscribe, () => current);
}
