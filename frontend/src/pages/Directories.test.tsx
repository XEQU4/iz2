import {
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { MemoryRouter } from "react-router-dom";
import { Companies } from "./Companies";
import { People } from "./People";
import { Contracts } from "./Contracts";
import type { Company, Contract, Person } from "../lib/types";

const company: Company = {
  id: 17,
  name: "Synthetic <North> Services",
  bin: "000000000017",
  is_supplier: true,
  is_customer: false,
  city: "Synthetic City",
  region: "Synthetic Region",
  legacy_risk_score: 0,
  legacy_score_interpretation: "legacy",
};
const person: Person = {
  id: 23,
  full_name: "Synthetic Jordan Example",
  is_verified: false,
  identity_status: "unverified",
  history_status: "not_integrated",
  role_context: {
    has_current_role: true,
    company_count: 1,
    companies: [{ id: company.id, name: company.name }],
  },
};
const contract: Contract = {
  id: 31,
  contract_number: "SYN-31",
  contract_gos_id: null,
  tender_id: "SYN-TENDER",
  title: "Synthetic procurement record",
  amount: "9007199254740993.37",
  contract_date: "2026-10-01",
  winner: false,
  supplier: company,
  customer: null,
  customer_name: "Synthetic customer",
  customer_bin: "",
  source_url: "https://example.com/synthetic-source",
  source_observation_id: null,
  created_at: "2026-10-07T10:00:00Z",
};
let reads: URL[];
beforeEach(() => {
  reads = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: string, init?: RequestInit) => {
      expect(init?.method ?? "GET").toBe("GET");
      const url = new URL(input, "http://localhost");
      reads.push(url);
      const results = url.pathname.includes("/contracts/")
        ? [contract]
        : url.pathname.includes("/people/")
          ? url.searchParams.get("is_verified") === "true"
            ? []
            : [person]
          : [company];
      return new Response(
        JSON.stringify({
          count: results.length ? 51 : 0,
          results,
          next: null,
          previous: null,
          // The same stub answers for a single contract.
          items: [],
          versions: [],
        }),
        { headers: { "content-type": "application/json" } },
      );
    }),
  );
});
afterEach(() => vi.unstubAllGlobals());

function choose(name: string, option: string) {
  fireEvent.click(screen.getByRole("combobox", { name }));
  fireEvent.click(screen.getByRole("option", { name: option }));
}

describe("directory presentation preserves saved-data actions", () => {
  it("defaults to checked profiles and verified current people with explicit access to pending data", async () => {
    const companies = render(
      <MemoryRouter>
        <Companies />
      </MemoryRouter>,
    );
    await screen.findByRole("region", { name: "Companies results" });
    expect(reads.at(-1)?.searchParams.get("profile_status")).toBe("checked");
    choose("Profile evidence", "Awaiting profile evidence");
    await waitFor(() =>
      expect(reads.at(-1)?.searchParams.get("profile_status")).toBe("pending"),
    );
    companies.unmount();
    render(
      <MemoryRouter>
        <People />
      </MemoryRouter>,
    );
    await screen.findByText("No saved identities match");
    expect(reads.at(-1)?.searchParams.get("is_verified")).toBe("true");
    expect(reads.at(-1)?.searchParams.get("has_current_role")).toBe("true");
    choose("Identity verification filter", "All identities");
    await screen.findByRole("region", { name: "People results" });
    expect(reads.at(-1)?.searchParams.has("is_verified")).toBe(false);
  });
  it("keeps native company links and resets pagination when applying a role or search", async () => {
    render(
      <MemoryRouter initialEntries={["/companies?role=supplier&page=2"]}>
        <Companies />
      </MemoryRouter>,
    );
    const results = await screen.findByRole("region", {
      name: "Companies results",
    });
    expect(within(results).getByRole("table")).toBeInTheDocument();
    expect(
      within(results).getByRole("link", {
        name: /Synthetic <North> Services.*000000000017/,
      }),
    ).toHaveAttribute("href", "/companies/17");
    expect(results.querySelector("north")).toBeNull();
    expect(reads[0].searchParams.get("page")).toBe("2");
    expect(reads[0].searchParams.get("is_supplier")).toBe("true");

    choose("Company role", "Customers");
    await waitFor(() => {
      expect(reads.at(-1)?.searchParams.get("is_customer")).toBe("true");
      expect(reads.at(-1)?.searchParams.get("page")).toBe("1");
    });
    const search = screen.getByRole("searchbox", {
      name: "Search companies by name or BIN",
    });
    fireEvent.change(search, { target: { value: " 000000000017 " } });
    fireEvent.submit(search.closest("form")!);
    await waitFor(() =>
      expect(reads.at(-1)?.searchParams.get("search")).toBe("000000000017"),
    );
  });

  it("keeps identity uncertainty visible and does not invent verified people", async () => {
    render(
      <MemoryRouter initialEntries={["/people?is_verified=false"]}>
        <People />
      </MemoryRouter>,
    );
    const results = await screen.findByRole("region", {
      name: "People results",
    });
    expect(
      within(results).getByText("Unverified identity"),
    ).toBeInTheDocument();
    expect(
      within(results).queryByRole("columnheader", { name: "History coverage" }),
    ).toBeNull();
    expect(
      within(results).getByRole("link", {
        name: /Synthetic Jordan Example/,
      }),
    ).toHaveAttribute("href", "/people/23");
    expect(within(results).getByText(company.name)).toBeInTheDocument();
    expect(reads.at(-1)?.searchParams.get("has_current_role")).toBe("true");
    choose("Role records", "Source history (includes repeats)");
    await waitFor(() =>
      expect(reads.at(-1)?.searchParams.has("has_current_role")).toBe(false),
    );
    expect(screen.getByRole("status")).toHaveTextContent(
      "You are viewing source history",
    );
    expect(screen.getByText("Current role record")).toBeInTheDocument();
    choose("Identity verification filter", "Verified records");
    expect(
      await screen.findByText("No saved identities match"),
    ).toBeInTheDocument();
    expect(screen.queryByRole("region", { name: "People results" })).toBeNull();
  });

  it("preserves exact money, source disclosure and date filters in contract cards", async () => {
    render(
      <MemoryRouter initialEntries={["/contracts"]}>
        <Contracts />
      </MemoryRouter>,
    );
    const results = await screen.findByRole("region", {
      name: "Contracts results",
    });
    const amount = results.querySelector("td[data-label='Amount, KZT']");
    expect(amount?.textContent?.replace(/[\s,]/g, "")).toBe(
      "9007199254740993.37",
    );
    // The rest of the record opens beside the list.
    fireEvent.click(
      within(results).getByRole("button", {
        name: /Synthetic procurement record/,
      }),
    );
    const panel = await screen.findByRole("dialog", {
      name: "Contract record",
    });
    expect(
      within(panel).getByRole("link", { name: "Procurement source" }),
    ).toHaveAttribute("href", "https://example.com/synthetic-source");
    expect(within(panel).getByText("SYN-TENDER")).toBeInTheDocument();
    fireEvent.keyDown(document, { key: "Escape" });
    await waitFor(() =>
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument(),
    );
    fireEvent.change(screen.getByLabelText("Contract date from"), {
      target: { value: "2026-10-01" },
    });
    fireEvent.change(screen.getByLabelText("Contract date to"), {
      target: { value: "2026-10-07" },
    });
    await waitFor(() => {
      expect(reads.at(-1)?.searchParams.get("date_from")).toBe("2026-10-01");
      expect(reads.at(-1)?.searchParams.get("date_to")).toBe("2026-10-07");
      expect(reads.at(-1)?.searchParams.get("page")).toBe("1");
    });
  });

  it("sorts by column, opens a row beside the list with GET reads and switches to cards", async () => {
    const rich: Company = {
      ...company,
      name: 'ТОО "Synthetic Riverside"',
      contracts: {
        supplier_count: 3,
        supplier_total: "1500.00",
        customer_count: 0,
      },
      related_group_count: 2,
      findings: ["register"],
    };
    const plain: Company = {
      ...company,
      id: 18,
      name: "Synthetic Plain",
      bin: "000000000018",
      contracts: {
        supplier_count: 0,
        supplier_total: "0.00",
        customer_count: 0,
      },
      related_group_count: 0,
      findings: [],
    };
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: string, init?: RequestInit) => {
        expect(init?.method ?? "GET").toBe("GET");
        const url = new URL(input, "http://localhost");
        reads.push(url);
        const results = url.pathname.endsWith("/companies/")
          ? [rich, plain]
          : [];
        return new Response(
          JSON.stringify({
            count: results.length,
            results,
            next: null,
            previous: null,
          }),
          { headers: { "content-type": "application/json" } },
        );
      }),
    );
    localStorage.removeItem("iz2-directory-view:companies");
    render(
      <MemoryRouter>
        <Companies />
      </MemoryRouter>,
    );
    const results = await screen.findByRole("region", {
      name: "Companies results",
    });
    // Legal form becomes a tag; the source name stays in the tooltip.
    expect(within(results).getByText("ТОО")).toBeInTheDocument();
    expect(
      within(results).getByTitle('ТОО "Synthetic Riverside"'),
    ).toHaveTextContent("Synthetic Riverside");
    // Only the real finding is flagged; the plain company has none.
    expect(within(results).getAllByText("Unscrupulous register")).toHaveLength(
      1,
    );
    expect(within(results).getByText("No saved contracts")).toBeInTheDocument();
    expect(
      within(results).getByRole("link", { name: "2 relationship groups" }),
    ).toHaveAttribute("href", "/clusters?search=000000000017");

    fireEvent.click(within(results).getByRole("button", { name: "Contracts" }));
    await waitFor(() =>
      expect(reads.at(-1)?.searchParams.get("ordering")).toBe(
        "-contract_total",
      ),
    );
    const header = (
      await screen.findByRole("button", { name: "Contracts" })
    ).closest("th");
    expect(header).toHaveAttribute("aria-sort", "descending");

    const row = await screen.findByRole("link", {
      name: /Synthetic Riverside/,
    });
    // A new tab still gets the page; a plain press opens the panel.
    expect(row).toHaveAttribute("href", "/companies/17");
    fireEvent.click(row);
    const panel = await screen.findByRole("dialog", { name: "Company record" });
    expect(row.closest("tr")).toHaveAttribute("data-open");
    expect(
      within(panel).getByRole("link", { name: "Open the full page" }),
    ).toHaveAttribute("href", "/companies/17");
    expect(
      within(panel).getByRole("button", { name: "Previous record" }),
    ).toBeDisabled();
    await waitFor(() => {
      const paths = reads.map((url) => url.pathname + url.search);
      expect(
        paths.some((path) => path.includes("directorships/?company_id=17")),
      ).toBe(true);
      expect(
        paths.some((path) => path.includes("contracts/?supplier_id=17")),
      ).toBe(true);
      expect(
        paths.some((path) => path.includes("clusters/?company_id=17")),
      ).toBe(true);
    });

    fireEvent.click(within(panel).getByRole("button", { name: "Next record" }));
    expect(
      await screen.findByRole("heading", { name: "Synthetic Plain" }),
    ).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Close panel" }));

    fireEvent.click(screen.getByRole("button", { name: "Cards" }));
    expect(
      await screen.findByRole("list", { name: "Companies results" }),
    ).toBeInTheDocument();
    expect(localStorage.getItem("iz2-directory-view:companies")).toBe("cards");
    localStorage.removeItem("iz2-directory-view:companies");
  });

  it("titles contracts by their parties and shows a person's role and company", async () => {
    const people: Person[] = [
      {
        ...person,
        id: 41,
        full_name: "SYNTHETIC ALPHA PERSON",
        role_context: {
          has_current_role: true,
          company_count: 1,
          related_group_count: 2,
          companies: [
            {
              id: 17,
              name: 'ТОО "Synthetic North"',
              roles: ["director"],
              region: "Synthetic область",
            },
          ],
        },
      },
      {
        ...person,
        id: 42,
        full_name: "Synthetic Beta",
        role_context: {
          has_current_role: true,
          company_count: 3,
          companies: [{ id: 18, name: "Synthetic South", roles: ["owner"] }],
        },
      },
    ];
    const methodContract: Contract = {
      ...contract,
      title: "Запрос ценовых предложений",
      supplier: { ...company, name: 'ТОО "Synthetic North"' },
      customer_name: 'ГУ "Synthetic Office"',
    };
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: string) => {
        const url = new URL(input, "http://localhost");
        const results = url.pathname.includes("/contracts/")
          ? [methodContract]
          : people;
        return new Response(
          JSON.stringify({ count: results.length, results, next: null }),
          { headers: { "content-type": "application/json" } },
        );
      }),
    );
    const view = render(
      <MemoryRouter>
        <Contracts />
      </MemoryRouter>,
    );
    const contracts = await screen.findByRole("region", {
      name: "Contracts results",
    });
    // The saved title names the method, so it becomes a tag.
    expect(within(contracts).getByText("Price quotes")).toHaveAttribute(
      "title",
      "Запрос ценовых предложений",
    );
    expect(
      within(contracts).getByTitle('ТОО "Synthetic North"'),
    ).toHaveTextContent(/^Synthetic North$/);
    expect(
      within(contracts).getByTitle('ГУ "Synthetic Office"'),
    ).toHaveTextContent(/^Synthetic Office$/);
    view.unmount();

    render(
      <MemoryRouter>
        <People />
      </MemoryRouter>,
    );
    const rows = await screen.findByRole("region", { name: "People results" });
    expect(within(rows).getByTitle("SYNTHETIC ALPHA PERSON")).toHaveTextContent(
      "Synthetic Alpha Person",
    );
    expect(
      within(rows).getByText("Director · ТОО Synthetic North"),
    ).toBeInTheDocument();
    expect(
      within(rows).getByText("Founder · Synthetic South"),
    ).toBeInTheDocument();
    // Only the person with several companies carries a count chip.
    expect(within(rows).getAllByText(/companies$/)).toHaveLength(1);
    // Groups and region sit right of the name, only where they exist.
    expect(
      within(rows).getByRole("link", { name: "2 relationship groups" }),
    ).toHaveAttribute("href", "/people/41#related-groups");
    expect(within(rows).getByTitle("Synthetic область")).toHaveTextContent(
      "Synthetic обл.",
    );

    // Cards: the company in full in the body, region with the actions.
    fireEvent.click(screen.getByRole("button", { name: "Cards" }));
    const cards = await screen.findByRole("list", { name: "People results" });
    const first = within(cards).getAllByRole("listitem")[0];
    expect(
      within(first).getByRole("link", { name: "ТОО Synthetic North" }),
    ).toHaveAttribute("href", "/companies/17");
    expect(first.querySelector(".dir-card__foot")).toHaveTextContent(
      "Synthetic обл.",
    );
    localStorage.removeItem("iz2-directory-view:people");
  });
});
