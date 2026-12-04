/**
 * Display helpers for saved names. They only change presentation: the source
 * name is kept unchanged and shown in full as a tooltip.
 */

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

const QUOTES = /["«»“”„'`]/g;

export interface NameParts {
  /** Legal form abbreviation, when the name states one. */
  form: string | null;
  /** The name without the legal form and quotation marks. */
  display: string;
}

/** Separate a stated legal form from a company name and drop quotation marks. */
export function companyNameParts(name: string): NameParts {
  let rest = name.trim().replace(/^[\s"«“„']+/, "");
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
  const display = rest.replace(QUOTES, "").replace(/\s+/g, " ").trim();
  // "ГКП на ПХВ акимата района": the rest is not a name on its own, so the
  // full name stays and no tag is drawn.
  if (form && /^\p{Ll}/u.test(display))
    return {
      form: null,
      display: name.replace(QUOTES, "").replace(/\s+/g, " ").trim(),
    };
  return { form, display: display || name.trim() };
}

/** Two letters for an avatar: initials of the first two words. */
export function monogram(name: string): string {
  const words = name
    .replace(QUOTES, " ")
    .split(/[\s\-–—.,·№()]+/)
    .filter((word) => /[\p{L}\p{N}]/u.test(word));
  const letters = words
    .slice(0, 2)
    .map((word) => [...word].find((char) => /[\p{L}\p{N}]/u.test(char)) ?? "")
    .join("");
  return letters.toLocaleUpperCase() || "·";
}

/** A stable hue for a name, so the same entity keeps its colour. */
export function nameHue(name: string): number {
  let hash = 0;
  for (const char of name) hash = (hash * 31 + char.codePointAt(0)!) >>> 0;
  return hash % 360;
}
