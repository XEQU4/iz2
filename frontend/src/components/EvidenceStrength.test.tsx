import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
} from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { EvidenceStrengthPanel } from "./EvidenceStrength";
import { setLanguage } from "../i18n";
import type { EvidenceStrength, GraphNode, PairEvidence } from "../lib/types";

const nodes: GraphNode[] = [1, 2, 3].map((id) => ({
  id: `company:${id}`,
  kind: "company",
  name: `Company ${id}`,
  company_id: id,
}));

const pair = (
  a: number,
  b: number,
  strength: PairEvidence["strength"],
  signals: PairEvidence["signals"],
): PairEvidence => ({
  company_ids: [a, b],
  strength,
  signals,
  signal_count: signals.length,
  shared_values: signals.length,
  excluded_values: 0,
});

const strength = (
  pairs: PairEvidence[],
  total = pairs.length,
): EvidenceStrength => ({
  level: "medium",
  counts: {
    strong: pairs.filter((row) => row.strength === "strong").length,
    medium: pairs.filter((row) => row.strength === "medium").length,
    weak: pairs.filter((row) => row.strength === "weak").length,
  },
  total_pairs: total,
  pairs,
  limitation: "",
});

afterEach(() => {
  cleanup();
  act(() => setLanguage("en"));
});

describe("evidence strength panel", () => {
  it("shows plain levels, signal types and the no-violation note", () => {
    render(
      <EvidenceStrengthPanel
        strength={strength([
          pair(2, 3, "strong", ["director"]),
          pair(1, 2, "medium", ["address", "phone"]),
        ])}
        nodes={nodes}
      />,
    );
    expect(
      screen.getByText(
        "Every company is linked to the group through at least medium evidence.",
      ),
    ).toBeTruthy();
    const rows = screen.getAllByRole("listitem");
    expect(rows[0].textContent).toContain("Company 2");
    expect(rows[0].textContent).toContain("Director");
    expect(rows[0].textContent).toContain("Strong evidence");
    expect(rows[1].textContent).toContain("2 different types of evidence");
    expect(rows[1].textContent).toContain("Medium evidence");
    expect(screen.queryByText(/%|0\.\d+/)).toBeNull();
    expect(
      screen.getByText(
        "A link is a reason to review, not evidence of affiliation or a violation.",
      ),
    ).toBeTruthy();
  });

  it("lists the first pairs and expands on request", () => {
    const many = Array.from({ length: 10 }, (_, index) =>
      pair(index + 1, index + 2, "weak", ["email"]),
    );
    render(
      <EvidenceStrengthPanel strength={strength(many, 30)} nodes={nodes} />,
    );
    expect(screen.getAllByRole("listitem")).toHaveLength(8);
    fireEvent.click(screen.getByRole("button", { name: "Show all 10 pairs" }));
    expect(screen.getAllByRole("listitem")).toHaveLength(10);
    expect(
      screen.getByText("The 10 strongest of 30 pairs are listed."),
    ).toBeTruthy();
    expect(screen.getAllByRole("listitem")[3].textContent).toContain(
      "Company #4",
    );
  });

  it("renders in Russian", () => {
    act(() => setLanguage("ru"));
    render(
      <EvidenceStrengthPanel
        strength={strength([pair(1, 2, "weak", ["phone"])])}
        nodes={nodes}
      />,
    );
    expect(screen.getByText("Сила признаков")).toBeTruthy();
    expect(screen.getAllByText("Слабый признак").length).toBeGreaterThan(0);
    expect(screen.getByText("Телефон")).toBeTruthy();
  });
});
