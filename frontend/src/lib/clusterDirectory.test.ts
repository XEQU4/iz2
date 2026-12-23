import { afterEach, describe, expect, it } from "vitest";
import { clusterCompanyTitle } from "./clusterDirectory";
import { setLanguage } from "../i18n";
import type { Cluster } from "./types";

function group(names: string[], companyCount: number, extra = 0): Cluster {
  return {
    uuid: "g",
    name: "Stored name",
    is_active: true,
    review_priority: null,
    company_count: companyCount,
    current_snapshot: null,
    created_at: "2026-10-07T00:00:00Z",
    updated_at: "2026-10-07T00:00:00Z",
    directory: {
      title: "Shared address · 2 companies",
      companies: names.map((name, index) => ({
        id: index + 1,
        name,
        bin: String(index + 1).padStart(12, "0"),
      })),
      additional_companies: extra,
      reasons: [],
      primary_reason: null,
      analysis_status: "ready",
      analysis_as_of: null,
      review_priority: null,
      coverage: {
        status: "not_assessed",
        checked: null,
        total: 0,
        as_of: null,
      },
    },
  };
}

afterEach(() => setLanguage("en"));

describe("clusterCompanyTitle", () => {
  it("joins two company names with a plus", () => {
    expect(clusterCompanyTitle(group(["KEY", "ИП ALIK-7"], 2))).toBe(
      "KEY + ИП ALIK-7",
    );
  });

  it("names the first company and counts the rest from three on", () => {
    expect(clusterCompanyTitle(group(["KEY", "B", "C"], 3))).toBe(
      "KEY and 2 more",
    );
    expect(clusterCompanyTitle(group(["KEY", "B", "C"], 5, 2))).toBe(
      "KEY and 4 more",
    );
    setLanguage("ru");
    expect(clusterCompanyTitle(group(["KEY", "B", "C"], 3))).toBe(
      "KEY и ещё 2",
    );
  });

  it("uses the BIN for an unnamed company and falls back without names", () => {
    expect(clusterCompanyTitle(group(["", "B"], 2))).toBe(
      "BIN 000000000001 + B",
    );
    expect(clusterCompanyTitle(group([], 2))).toBe(
      "Shared address · 2 companies",
    );
  });
});
