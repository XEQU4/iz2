import { describe, expect, it } from "vitest";
import { commonMessages } from "./common";
import { entityMessages } from "./entities";
import { graphMessages } from "./graph";
import { shellMessages } from "./shell";
import { commonMessagesKk } from "./kk/common";
import { entityMessagesKk } from "./kk/entities";
import { graphMessagesKk } from "./kk/graph";
import { shellMessagesKk } from "./kk/shell";
import { catalogues } from ".";

const PAIRS = [
  ["common", commonMessages, commonMessagesKk],
  ["entities", entityMessages, entityMessagesKk],
  ["graph", graphMessages, graphMessagesKk],
  ["shell", shellMessages, shellMessagesKk],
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

/** Shown verbatim in every language: a version label and an address example. */
const VERBATIM = new Set(["V1.0", "you@example.com"]);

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
