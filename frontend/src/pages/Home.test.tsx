import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { MemoryRouter } from "react-router-dom";
import Home from "./Home";
import { setLanguage } from "../i18n";

// A signed-in reader: data pages are only for accounts.
vi.mock("../components/Session", () => ({
  useSession: () => ({
    session: {},
    user: { role: "reader", username: "reader" },
    capabilities: { can_start_jobs: false },
  }),
}));

const fixtures = vi.hoisted(() => ({
  groups: [] as object[],
}));

vi.mock("../components/MotionPreferences", () => ({
  useMotionPreferences: () => ({ enabled: false, reduced: true }),
}));
vi.mock("../lib/api", () => ({
  useApi: (path: string | null) => ({
    data:
      path === null
        ? null
        : path === "overview/contract-months/"
          ? {
              results: [
                { month: "2026-11-01", count: 4, amount: "1500000.00" },
                { month: "2026-12-01", count: 9, amount: "700000.00" },
              ],
            }
          : path === "overview/"
            ? {
                company_count: 813,
                checked_company_count: 257,
                people_count: 1476,
                current_verified_people_count: 73,
                verified_people_count: 106,
                contract_count: 525,
                active_group_count: 14,
                companies_with_kgd_records: 202,
                legacy_observation_count: 1661,
                latest_saved_observation_at: null,
              }
            : path.startsWith("clusters/")
              ? { count: fixtures.groups.length, results: fixtures.groups }
              : { count: 0, results: [] },
    loading: false,
    error: null,
    reload: vi.fn(),
  }),
}));

beforeEach(() => {
  vi.stubGlobal(
    "IntersectionObserver",
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    },
  );
});
afterEach(() => {
  act(() => setLanguage("en"));
  fixtures.groups = [];
  vi.unstubAllGlobals();
});
const open = () =>
  render(
    <MemoryRouter>
      <Home />
    </MemoryRouter>,
  );

describe("overview", () => {
  it("lists the first groups by their companies, reasons and priority", () => {
    fixtures.groups = [3, 1].map((extra, i) => ({
      uuid: `group-${i}`,
      name: `Saved title ${i}`,
      company_count: extra + 1,
      review_priority: i ? null : 34,
      directory: {
        companies: [
          { id: 1, name: "ТОО «Синтетика»", bin: "000000000001" },
          { id: 2, name: "ТОО «Пример»", bin: "000000000002" },
        ],
        additional_companies: extra - 1,
        reasons: [
          { type: "director", label: "Shared director", company_count: 2 },
        ],
        primary_reason: null,
      },
    }));
    act(() => setLanguage("ru"));
    open();
    const list = screen.getByRole("region", { name: "С чего начать" });
    const links = within(list).getAllByRole("link");
    expect(links[0]).toHaveAttribute("href", "/clusters/group-0");
    expect(links[0]).toHaveTextContent("Синтетика и ещё 3");
    expect(links[0]).toHaveTextContent("Общий руководитель");
    expect(links[0]).toHaveTextContent("34 / 100");
    // A missing assessment is never shown as a zero.
    expect(links[1]).toHaveTextContent("Не оценён");
    expect(
      screen.getByRole("img", { name: /Карта групп связей/ }),
    ).toBeInTheDocument();
  });

  it("links scoped counts to default lists and separately labels raw identity coverage", () => {
    open();
    const totals = screen.getByRole("region", { name: "Directory totals" });
    const company = within(totals).getByRole("link", { name: /Companies/ });
    const person = within(totals).getByRole("link", { name: /People/ });
    expect(company).toHaveAttribute("href", "/companies");
    expect(company).toHaveTextContent("257");
    expect(company).not.toHaveTextContent("813");
    expect(person).toHaveAttribute("href", "/people");
    expect(person).toHaveTextContent("73");
    expect(person).not.toHaveTextContent("1,476");
    expect(person).toHaveTextContent("Verified identities with current roles");
    fireEvent.click(screen.getByRole("button", { name: "Data coverage" }));
    const coverage = screen.getByRole("meter", {
      name: "Saved identity records",
    });
    expect(coverage).toHaveAttribute("aria-valuenow", "106");
    expect(coverage).toHaveAttribute("aria-valuemax", "1476");
    expect(
      screen.getByText(/including earlier and unverified entries/),
    ).toBeVisible();
  });

  it("shows contracts by month with the exact count and amount of each", () => {
    open();
    fireEvent.click(screen.getByRole("button", { name: "By month" }));
    const chart = screen.getByRole("region", { name: "Contracts by month" });
    const [november, december] = within(chart).getAllByRole("listitem");
    expect(november).toHaveTextContent(
      "November 2026: Contracts 4, 1,500,000.00 KZT",
    );
    const height = (item: HTMLElement) =>
      parseFloat(item.querySelector<HTMLElement>(".bars-bar")!.style.height);
    expect(height(december)).toBeGreaterThan(height(november));
    fireEvent.click(within(chart).getByRole("button", { name: "Amount, ₸" }));
    expect(height(december)).toBeLessThan(height(november));
  });
});
