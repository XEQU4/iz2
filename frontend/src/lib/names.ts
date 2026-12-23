/**
 * Display helpers for saved names. They only change presentation: the source
 * name is kept unchanged and shown in full as a tooltip.
 */

import { getLanguage } from "../i18n";

/** Long legal-form phrases and their usual abbreviations, longest first. */
const LONG_FORMS: [RegExp, string][] = [
  [
    /^государственное коммунальное предприятие на праве хозяйственного ведения\s+/i,
    "ГКП на ПХВ",
  ],
  [
    /^коммунальное государственное предприятие на праве хозяйственного ведения\s+/i,
    "КГП на ПХВ",
  ],
  [/^коммунальное государственное казенное предприятие\s+/i, "КГКП"],
  [/^коммунальное государственное учреждение\s+/i, "КГУ"],
  [/^республиканское государственное предприятие\s+/i, "РГП"],
  [/^республиканское государственное учреждение\s+/i, "РГУ"],
  [/^государственное учреждение\s+/i, "ГУ"],
  [/^товарищество с ограниченной ответственностью\s+/i, "ТОО"],
  [/^индивидуальный предприниматель\s+/i, "ИП"],
  [/^некоммерческое акционерное общество\s+/i, "НАО"],
  [/^акционерное общество\s+/i, "АО"],
  [/^общественное объединение\s+/i, "ОО"],
  [/^частное учреждение\s+/i, "ЧУ"],
  [/^производственный кооператив\s+/i, "ПК"],
];

/** Abbreviations written as the first word (Cyrillic and Latin spellings). */
const SHORT_FORMS: Record<string, string> = {
  ТОО: "ТОО",
  TOO: "ТОО",
  LLP: "ТОО",
  ИП: "ИП",
  IP: "ИП",
  АО: "АО",
  AO: "АО",
  JSC: "АО",
  НАО: "НАО",
  ГУ: "ГУ",
  КГУ: "КГУ",
  РГУ: "РГУ",
  КГП: "КГП",
  ГКП: "ГКП",
  КГКП: "КГКП",
  ГККП: "ГККП",
  РГП: "РГП",
  РГКП: "РГКП",
  ОО: "ОО",
  ОФ: "ОФ",
  ЧУ: "ЧУ",
  ПК: "ПК",
  ПТ: "ПТ",
  КХ: "КХ",
  ФХ: "ФХ",
};

/** Every quotation mark that appears in saved names. */
const QUOTES = /["«»“”„‟‘’‚'`]/g;

/** Quotation marks, including ",," typed in place of „ (display only). */
function stripQuotes(name: string): string {
  return name
    .replace(QUOTES, "")
    .replace(/,{2,}/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

/** A name without quotation marks or doubled spaces (display only). */
export function cleanName(name: string): string {
  const clean = stripQuotes(name);
  return clean || name.trim();
}

export interface NameParts {
  /** Legal form abbreviation, when the name states one. */
  form: string | null;
  /** The name without the legal form and quotation marks. */
  display: string;
}

/** Separate a stated legal form from a company name and drop quotation marks. */
export function companyNameParts(name: string): NameParts {
  let rest = name.trim().replace(/^[\s"«“„‘'`]+/, "");
  let form: string | null = null;
  for (const [pattern, short] of LONG_FORMS) {
    if (pattern.test(rest)) {
      form = short;
      rest = rest.replace(pattern, "");
      break;
    }
  }
  if (!form) {
    const match = rest.match(
      /^([A-Za-zА-Яа-яЁё]{2,5})(?:\s+на\s+ПХВ)?[\s"«“]+/,
    );
    const word = match?.[1];
    if (word && SHORT_FORMS[word] && word === word.toUpperCase()) {
      form =
        SHORT_FORMS[word] + (/\sна\s+ПХВ/i.test(match[0]) ? " на ПХВ" : "");
      rest = rest.slice(match[0].length);
    }
  }
  const display = stripQuotes(rest);
  // "ГКП на ПХВ акимата района": the rest is not a name on its own, so the
  // full name stays and no tag is drawn.
  if (form && /^\p{Ll}/u.test(display))
    return {
      form: null,
      display: stripQuotes(name),
    };
  return { form, display: display || name.trim() };
}

/** Kazakh abbreviations of legal forms, as the procurement portal writes them. */
const KAZAKH_FORMS: Record<string, string> = { ТОО: "ЖШС", ИП: "ЖК" };

/** The legal-form badge in the interface language; the saved name is unchanged. */
export function legalFormLabel(form: string): string {
  return (getLanguage() === "kk" && KAZAKH_FORMS[form]) || form;
}

/** Two letters for an avatar: the first letter of the first two words. */
export function monogram(name: string): string {
  const words = name
    .replace(QUOTES, " ")
    .replace(/,{2,}/g, " ")
    .split(/\s+/)
    .map((word) => [...word].find((char) => /\p{L}/u.test(char)))
    .filter(Boolean);
  return words.slice(0, 2).join("").toLocaleUpperCase() || "·";
}

/**
 * Person names saved in capitals read as "Абайқызы Жанар". Display only: the
 * saved name stays in the tooltip and search uses it unchanged.
 */
export function titleCase(name: string): string {
  if (name !== name.toLocaleUpperCase()) return name;
  return name
    .toLocaleLowerCase("ru")
    .replace(
      /(^|[\s\-‐'’])(\p{L})/gu,
      (_, gap: string, letter: string) => gap + letter.toLocaleUpperCase("ru"),
    );
}

/** "Акмолинская область" → "Акмолинская обл." */
export function shortRegion(region: string): string {
  return region
    .replace(/\s+область$/i, " обл.")
    .replace(/^область\s+/i, "обл. ");
}

export type ProcurementMethod =
  | "single_source"
  | "price_quotes"
  | "e_shop"
  | "tender"
  | "auction"
  | "education_order"
  | "social_order"
  | "housing";

/** English message keys for recognised procurement methods (translated by the caller). */
export const METHOD_LABELS: Record<ProcurementMethod, string> = {
  single_source: "Single source",
  price_quotes: "Price quotes",
  e_shop: "E-shop",
  tender: "Tender",
  auction: "Auction",
  education_order: "Education order",
  social_order: "Social order",
  housing: "Housing purchase",
};

/** Saved contract titles that name a procurement method rather than a subject. */
export function procurementMethod(title: string): ProcurementMethod | null {
  const text = title.trim().toLocaleLowerCase("ru");
  if (text.startsWith("из одного источника")) return "single_source";
  if (text.startsWith("запрос ценовых предложений")) return "price_quotes";
  if (text.startsWith("электронный магазин")) return "e_shop";
  if (/^(открытый )?конкурс|^тендер/.test(text)) return "tender";
  if (text.startsWith("аукцион")) return "auction";
  if (text.includes("образовательного заказа")) return "education_order";
  if (text.includes("социальному заказу")) return "social_order";
  if (text.startsWith("закупка жилища")) return "housing";
  return null;
}

export type OrganisationKind = "business" | "state" | "education" | "health";

/** State bodies and state enterprises (by stated legal form). */
const STATE_FORMS = new Set([
  "ГУ",
  "КГУ",
  "РГУ",
  "КГП",
  "ГКП",
  "КГКП",
  "ГККП",
  "РГП",
  "РГКП",
]);

/** Commercial and private legal forms. */
const BUSINESS_FORMS = new Set([
  "ТОО",
  "ИП",
  "АО",
  "НАО",
  "ОО",
  "ОФ",
  "ЧУ",
  "ПК",
  "ПТ",
  "КХ",
  "ФХ",
]);

const EDUCATION =
  /школ|гимнази|лице[йя]|колледж|детск\S* сад|ясл|университет|институт|академи|образовани|мектеп|балабақша/i;
const HEALTH =
  /больниц|поликлиник|медицин|здоров|госпитал|диспансер|амбулатор|фельдшер|санатори|скорой|перинатал|роддом|аурухана/i;
const STATE_NAMES =
  /^(аппарат |отдел |управлени|департамент|министерств|комитет |аким|маслихат)/i;

/**
 * A coarse kind of organisation for the directory avatar icon, from the stated
 * legal form and plain words in the name. Display only; null when neither the
 * form nor the name says enough, so the avatar falls back to initials.
 */
export function organisationKind(name: string): OrganisationKind | null {
  const text = name.trim().replace(QUOTES, "");
  if (!text) return null;
  if (EDUCATION.test(text)) return "education";
  if (HEALTH.test(text)) return "health";
  let form: string | null = null;
  for (const [pattern, short] of LONG_FORMS)
    if (pattern.test(text)) {
      form = short.split(" ")[0];
      break;
    }
  if (!form) {
    const word = text.match(/^([A-Za-zА-Яа-яЁё]{2,5})(?=\s|$)/)?.[1];
    if (word && word === word.toUpperCase() && SHORT_FORMS[word])
      form = SHORT_FORMS[word];
  }
  if (form && STATE_FORMS.has(form)) return "state";
  if (STATE_NAMES.test(text)) return "state";
  if (form && BUSINESS_FORMS.has(form)) return "business";
  return null;
}
