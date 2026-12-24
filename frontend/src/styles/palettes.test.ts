import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const read = (path: string) => readFileSync(path, "utf8");
const rules = (css: string) =>
  css.slice(css.indexOf(":root,")).split("/* Whole-page changes")[0].trim();

describe("colours of the pages Django serves", () => {
  it("match the workspace tokens", () => {
    expect(rules(read("../static/css/palettes.css"))).toBe(
      rules(read("src/styles/tokens.css")),
    );
  });
});
