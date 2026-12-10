import { formatLocale, getLanguage, translate as t } from "../i18n";

export const BUSINESS_TIME_ZONE = "Asia/Qyzylorda";

/** Format the API's decimal string without floating-point conversion. */
export function formatMoney(
  value: string | null | undefined,
  currency = "KZT",
): string {
  if (value == null || !/^-?\d+(?:\.\d+)?$/.test(value))
    return t("Not available");
  const negative = value.startsWith("-");
  const [rawInteger, fraction = ""] = (negative ? value.slice(1) : value).split(
    ".",
  );
  const integer = rawInteger.replace(/^0+(?=\d)/, "");
  // Russian and Kazakh group with a no-break space and use a decimal comma.
  const commaDecimal = getLanguage() !== "en";
  const groups = integer.replace(
    /\B(?=(\d{3})+(?!\d))/g,
    commaDecimal ? "\u00a0" : ",",
  );
  const decimals = fraction.padEnd(2, "0");
  const sign = negative && /[1-9]/.test(integer + fraction) ? "-" : "";
  return `${sign}${groups}${commaDecimal ? "," : "."}${decimals} ${currency}`;
}

/**
 * Saved text keeps raw amounts ("27536457.00 тенге"); show them as money is
 * shown elsewhere. Only the display changes; the saved text is untouched.
 */
export function formatTextAmounts(text: string): string {
  return text.replace(
    /(?<![\d.,])(-?\d+(?:\.\d{1,2})?)\s*(?:тенге|тг\.?|KZT|₸|tenge)(?![\p{L}])/giu,
    (match, amount: string) =>
      /^-?\d+(?:\.\d+)?$/.test(amount) ? formatMoney(amount) : match,
  );
}

export function formatDate(value: string | null | undefined): string {
  if (!value) return t("Not recorded");
  const date = new Date(value.length === 10 ? value + "T00:00:00Z" : value);
  if (
    !Number.isFinite(date.getTime()) ||
    (value.length === 10 && date.toISOString().slice(0, 10) !== value)
  )
    return t("Not recorded");
  // A source calendar date is not an instant and must never shift day.
  return formatDayMonthYear(
    date,
    value.length === 10 ? "UTC" : BUSINESS_TIME_ZONE,
  );
}

/** CLDR abbreviated month names for Kazakh (format context). */
const KAZAKH_MONTHS = [
  "қаң.",
  "ақп.",
  "нау.",
  "сәу.",
  "мам.",
  "мау.",
  "шіл.",
  "там.",
  "қыр.",
  "қаз.",
  "қар.",
  "жел.",
];

/**
 * "09 Dec 2026", "09 дек. 2026 г.", "2026 ж. 09 жел.". Browsers' ICU data often
 * lacks Kazakh (Chromium prints "2026 M12 09"), so the Kazakh form follows the
 * CLDR pattern here, from numeric parts every browser formats.
 */
export function formatDayMonthYear(
  date: Date,
  timeZone: string,
  withTime = false,
): string {
  if (getLanguage() !== "kk")
    return new Intl.DateTimeFormat(formatLocale(), {
      day: "2-digit",
      month: "short",
      year: "numeric",
      ...(withTime ? { hour: "2-digit", minute: "2-digit" } : {}),
      timeZone,
    }).format(date);
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat("en-GB", {
      day: "2-digit",
      month: "numeric",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23",
      timeZone,
    })
      .formatToParts(date)
      .map((part) => [part.type, part.value]),
  );
  const day = `${parts.year} ж. ${parts.day} ${KAZAKH_MONTHS[Number(parts.month) - 1]}`;
  return withTime ? `${day}, ${parts.hour}:${parts.minute}` : day;
}

/** "04.12.2026": the compact numeric form for dense lists. */
export function formatShortDate(value: string | null | undefined): string {
  if (!value || value.length !== 10) return formatDate(value);
  const date = new Date(value + "T00:00:00Z");
  if (
    !Number.isFinite(date.getTime()) ||
    date.toISOString().slice(0, 10) !== value
  )
    return t("Not recorded");
  return new Intl.DateTimeFormat(formatLocale(), {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    timeZone: "UTC",
  }).format(date);
}

export function formatDateTime(value: string | null | undefined): string {
  if (!value) return t("Not recorded");
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) return t("Not recorded");
  return formatDayMonthYear(date, BUSINESS_TIME_ZONE, true);
}

/** Only explicit HTTP(S) references are navigable; source values are never HTML. */
export function safeHttpUrl(value: string | null | undefined): string | null {
  if (
    !value ||
    !/^https?:\/\//i.test(value) ||
    /[\s\\\u0000-\u001f\u007f]/.test(value)
  )
    return null;
  try {
    const url = new URL(value);
    if (
      !["http:", "https:"].includes(url.protocol) ||
      !url.hostname ||
      url.username ||
      url.password
    )
      return null;
    return url.href;
  } catch {
    return null;
  }
}

export function formatCount(value: number | null | undefined): string {
  return value == null || !Number.isFinite(value)
    ? "—"
    : new Intl.NumberFormat(formatLocale()).format(value);
}

/** A short amount for lists ("10.3 bn"); the exact value belongs in a tooltip. */
export function formatCompactMoney(value: string | null | undefined): string {
  if (value == null || !/^-?\d+(?:\.\d+)?$/.test(value)) return "—";
  const compact = new Intl.NumberFormat(formatLocale(), {
    notation: "compact",
    maximumFractionDigits: 1,
  }).format(Number(value));
  // Kazakh shares млн/млрд/трлн with Russian; thousands are "мың".
  return getLanguage() === "kk" ? compact.replace("тыс.", "мың") : compact;
}

export function cx(...values: (string | false | null | undefined)[]): string {
  return values.filter(Boolean).join(" ");
}

/** A missing saved record is final; retrying the same request cannot help (AUD-020). */
export function isNotFoundError(error: unknown): boolean {
  return (
    error instanceof Error &&
    error.name === "ApiError" &&
    (error as Error & { status?: unknown }).status === 404
  );
}

/**
 * True when the element was focused from the keyboard (it matches
 * :focus-visible). Pointer clicks return false, so focus decorations stay
 * keyboard-only. Environments without the selector count as keyboard focus.
 */
export function isKeyboardFocus(element: Element | null): boolean {
  if (!element) return false;
  try {
    return element.matches(":focus-visible");
  } catch {
    return true;
  }
}
