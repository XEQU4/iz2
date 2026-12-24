import { describe, expect, it } from "vitest";
import { commonMessages } from "./common";
import { entityMessages } from "./entities";
import { graphMessages } from "./graph";
import { landingMessages } from "./landing";
import { shellMessages } from "./shell";
import { commonMessagesKk } from "./kk/common";
import { entityMessagesKk } from "./kk/entities";
import { graphMessagesKk } from "./kk/graph";
import { landingMessagesKk } from "./kk/landing";
import { shellMessagesKk } from "./kk/shell";
import { catalogues, setLanguage, translate } from ".";
import { FINDING_LABELS, findingLabel } from "../lib/evidenceLabels";
import { legalFormLabel, METHOD_LABELS } from "../lib/names";

const PAIRS = [
  ["common", commonMessages, commonMessagesKk],
  ["entities", entityMessages, entityMessagesKk],
  ["graph", graphMessages, graphMessagesKk],
  ["shell", shellMessages, shellMessagesKk],
  ["landing", landingMessages, landingMessagesKk],
] as const;

const placeholders = (text: string) =>
  [...text.matchAll(/\{(\w+)\}/g)].map((match) => match[1]).sort();
const edges = (text: string) => [/^\s*/.exec(text)![0], /\s*$/.exec(text)![0]];

/** Keys passed as literals to t()/translate() anywhere in the application. */
function literalKeys(): Map<string, string> {
  const sources = import.meta.glob<string>(
    ["../**/*.{ts,tsx}", "!../**/*.test.{ts,tsx}", "!../i18n/**"],
    { query: "?raw", import: "default", eager: true },
  );
  const keys = new Map<string, string>();
  const call = /\b(?:t|translate)\(\s*"((?:[^"\\]|\\.)*)"/g;
  for (const [file, source] of Object.entries(sources))
    for (const match of source.matchAll(call))
      keys.set(JSON.parse(`"${match[1]}"`) as string, file);
  return keys;
}

/** Shown verbatim in every language: an address example. */
const VERBATIM = new Set(["you@example.com"]);

describe("Kazakh catalogue", () => {
  it.each(PAIRS)(
    "%s has every Russian key, and no other",
    (_, russian, kazakh) => {
      expect(Object.keys(kazakh).sort()).toEqual(Object.keys(russian).sort());
    },
  );
  it.each(PAIRS)(
    "%s keeps placeholders and edge spaces and leaves nothing empty",
    (_, russian, kazakh) => {
      for (const [key, value] of Object.entries(kazakh)) {
        expect(value.trim(), key).not.toBe("");
        expect(placeholders(value), key).toEqual(placeholders(key));
        expect(edges(value), key).toEqual(edges(russian[key]));
      }
    },
  );
  it("keeps the merged catalogues the same size", () => {
    expect(Object.keys(catalogues.kk).sort()).toEqual(
      Object.keys(catalogues.ru).sort(),
    );
  });
  it("uses Kazakh letters rather than only Russian text", () => {
    const kazakh = /[әғқңөұүһіӘҒҚҢӨҰҮҺІ]/;
    const values = Object.values(catalogues.kk);
    expect(values.filter((value) => kazakh.test(value)).length).toBeGreaterThan(
      values.length / 2,
    );
  });
});

describe("Interface literals", () => {
  it("are translated in Russian and Kazakh", () => {
    const keys = literalKeys();
    expect(keys.size).toBeGreaterThan(500);
    const missing = (catalogue: Record<string, string>) =>
      [...keys]
        .filter(([key]) => !VERBATIM.has(key) && !Object.hasOwn(catalogue, key))
        .map(([key, file]) => `${file}: ${key}`);
    expect(missing(catalogues.ru)).toEqual([]);
    expect(missing(catalogues.kk)).toEqual([]);
  });
});

describe("Fixed labels outside the source text", () => {
  it("translates every finding reason and procurement method", () => {
    const keys = [
      ...Object.values(FINDING_LABELS),
      ...Object.values(METHOD_LABELS),
    ];
    for (const language of ["ru", "kk"] as const)
      expect(
        keys.filter((key) => !Object.hasOwn(catalogues[language], key)),
        language,
      ).toEqual([]);
  });
  it("labels a score line by its finding outside English", () => {
    const saved = "Общий руководитель";
    setLanguage("en");
    expect(findingLabel("shared_director", "Shared director (saved)")).toBe(
      "Shared director (saved)",
    );
    setLanguage("ru");
    expect(findingLabel("shared_director", saved)).toBe("Общий руководитель");
    setLanguage("kk");
    expect(findingLabel("shared_director", saved)).toBe("Ортақ басшы");
    for (const code of [
      "shared_owner",
      "shared_address",
      "shared_phone",
      "shared_email",
    ])
      expect(findingLabel(code, saved)).toBe(translate(FINDING_LABELS[code]));
    expect(findingLabel("unknown_code", saved)).toBe(saved);
    setLanguage("en");
  });
  it("shows Kazakh legal-form badges only in Kazakh", () => {
    setLanguage("kk");
    expect([
      legalFormLabel("ТОО"),
      legalFormLabel("ИП"),
      legalFormLabel("АО"),
    ]).toEqual(["ЖШС", "ЖК", "АО"]);
    setLanguage("ru");
    expect(legalFormLabel("ТОО")).toBe("ТОО");
    setLanguage("en");
    expect(legalFormLabel("ИП")).toBe("ИП");
  });
});
