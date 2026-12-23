import { render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { MemoryRouter } from "react-router-dom";
import { ReviewCandidates } from "./ReviewCandidates";
import { Contracts, contractTotal } from "./Contracts";
import type { Company, Contract, ReviewCandidate } from "../lib/types";

const company: Company = {
  id: 7,
  name: "Synthetic Supplier",
  bin: "000000000007",
  is_supplier: true,
  is_customer: false,
  city: "",
  region: "",
  legacy_risk_score: 0,
  legacy_score_interpretation: "legacy",
};
const candidate: ReviewCandidate = {
  id: 3,
  contact_type: "phone",
  value: "+7 700 000 0000",
  signal: "weak",
  limitation: "Weak signal",
  companies: [
    {
      id: 7,
      name: "Synthetic Supplier",
      bin: "000000000007",
      region: "",
      city: "г.Семей",
    },
    {
      id: 8,
      name: "Synthetic Partner",
      bin: "000000000008",
      region: "",
      city: "",
    },
  ],
  company_count: 2,
  is_active: true,
  algorithm_version: "evidence-graph-5.0",
  first_seen_at: "2026-12-06T10:00:00Z",
  updated_at: "2026-12-06T10:00:00Z",
};
const contract: Contract = {
  id: 31,
  contract_number: "SYN/00",
  contract_gos_id: 5,
  tender_id: "",
  title: "Synthetic paper supply",
  subject: "Synthetic paper supply",
  procurement_method: "Из одного источника",
  kind: "main",
  details_loaded: true,
  amount: "100.00",
  family_amount: "150.00",
  amendment_count: 2,
  contract_date: "2026-10-01",
  winner: false,
  supplier: company,
  customer: null,
  customer_name: "Synthetic customer",
  customer_bin: "",
  source_url: null,
  source_observation_id: null,
  created_at: "2026-10-07T10:00:00Z",
};
let reads: URL[];
beforeEach(() => {
  reads = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: string) => {
      const url = new URL(input, "http://localhost");
      reads.push(url);
      const results = url.pathname.includes("/review-candidates/")
        ? [candidate]
        : [contract];
      return new Response(
        JSON.stringify({ count: 1, results, next: null, previous: null }),
        { headers: { "content-type": "application/json" } },
      );
    }),
  );
});
afterEach(() => vi.unstubAllGlobals());

describe("review candidates", () => {
  it("lists weak signals without a review priority", async () => {
    render(
      <MemoryRouter>
        <ReviewCandidates />
      </MemoryRouter>,
    );
    const list = await screen.findByRole("list", { name: "Candidate list" });
    expect(within(list).getByText("Weak signal")).toBeTruthy();
    expect(within(list).getByText("Shared phone")).toBeTruthy();
    expect(within(list).getByText("+7 700 000 0000")).toBeTruthy();
    expect(
      within(list).getByRole("link", { name: "Synthetic Supplier" }),
    ).toBeTruthy();
    expect(list.textContent).not.toMatch(/priority/i);
    expect(reads[0].pathname).toBe("/api/v1/review-candidates/");
    expect(reads[0].searchParams.get("active")).toBe("true");
  });
});

describe("contract families", () => {
  it("shows the subject and the total after amendments", async () => {
    expect(contractTotal(contract)).toBe("150.00");
    expect(contractTotal({ ...contract, family_amount: undefined })).toBe(
      "100.00",
    );
    render(
      <MemoryRouter>
        <Contracts />
      </MemoryRouter>,
    );
    const results = await screen.findByRole("region", {
      name: "Contracts results",
    });
    expect(within(results).getByText("Synthetic paper supply")).toBeTruthy();
    expect(within(results).getByText("+2 amendments")).toBeTruthy();
    expect(within(results).getByText("Single source")).toBeTruthy();
    expect(results.textContent).toContain("150");
  });
});
