import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { MemoryRouter, Routes, Route } from "react-router-dom";
import { CompanyDetail, RoleSection } from "./CompanyDetail";
import { PersonDetail } from "./PersonDetail";
import type { RegisterCheck, StatusListCheck } from "../lib/types";
import { setLanguage } from "../i18n";

// A signed-in reader: data pages are only for accounts.
vi.mock("../components/Session", () => ({
  useSession: () => ({
    session: {},
    user: { role: "reader", username: "reader" },
    capabilities: { can_start_jobs: false },
  }),
}));

let reads: URL[];
const company = {
  id: 17,
  name: "Synthetic Example",
  bin: "000000000017",
  is_supplier: true,
  is_customer: true,
  address: "Synthetic address",
  phone: "123",
  created_at: "2026-10-01",
  updated_at: "2026-10-09",
  field_evidence: [
    {
      field: "name",
      source: "adata",
      status: "source_backed",
      observed_at: "2026-10-08",
      url: "https://example.test/record",
    },
    {
      field: "address",
      source: "legacy",
      status: "legacy",
      observed_at: null,
      url: null,
    },
  ],
  kgd_checks: [
    {
      source: "kgd_taxpayer",
      status: "success",
      source_url: "https://example.test/kgd",
      latest_observed_at: "2026-10-08",
      last_successful: {
        taxpayer_name: "Synthetic Example",
        taxpayer_type: "UL",
        stale: false,
        observed_at: "2026-10-08",
      },
    },
    {
      source: "kgd_tax_debt",
      status: "not_checked",
      source_url: "https://example.test/kgd",
      latest_observed_at: null,
      last_successful: null,
    },
  ],
};
const director = {
  id: 24,
  full_name: "Synthetic Director",
  identity_status: "identifier_verified",
  is_verified: true,
  same_name_count: 0,
  pending_match_count: 0,
  companies: [
    {
      id: 31,
      name: "Synthetic First",
      bin: "000000000201",
      region: "",
      roles: ["director"],
      is_current: true,
      supplier_contract_count: 3,
      start_date: "2019-05-01",
      end_date: null,
      observed_since: "2025-03-01",
      observed_since_basis: "source_record",
      observed_last: "2026-12-01",
      observed_ended: false,
    },
    {
      id: 32,
      name: "Synthetic Second",
      bin: "000000000202",
      region: "",
      roles: ["director"],
      is_current: true,
      supplier_contract_count: 1,
      start_date: null,
      end_date: null,
    },
  ],
  company_count: 2,
  related_suppliers: [
    {
      id: 33,
      name: "Synthetic Neighbour",
      bin: "000000000203",
      groups: [
        { uuid: "00000000-0000-4000-8000-000000000001", level: "medium" },
      ],
      strength: "medium",
      signals: ["address", "phone"],
      via_company_id: 31,
    },
  ],
  related_supplier_count: 1,
  shared_customers: [
    {
      id: 40,
      name: "Synthetic Buyer",
      bin: "000000000901",
      supplier_count: 2,
      contracts: 2,
      amount: "150.00",
    },
  ],
  shared_customer_count: 1,
};
beforeEach(() => {
  // Another test file may leave Russian selected in this worker.
  act(() => setLanguage("en"));
  reads = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: string, init?: RequestInit) => {
      expect(init?.method ?? "GET").toBe("GET");
      const url = new URL(input, "http://localhost");
      reads.push(url);
      const data = url.pathname.endsWith("/companies/17/")
        ? company
        : url.pathname.endsWith("/people/24/")
          ? director
          : url.pathname.endsWith("/people/23/")
            ? {
                id: 23,
                full_name: "Synthetic Namesake",
                identity_status: "unverified",
                same_name_count: 2,
                pending_match_count: 1,
              }
            : { count: 0, results: [], next: null, previous: null };
      return new Response(JSON.stringify(data), {
        headers: { "content-type": "application/json" },
      });
    }),
  );
});
afterEach(() => vi.unstubAllGlobals());
it("keeps saved ownership readable and does not hide source failures as empty data", async () => {
  vi.stubGlobal(
    "fetch",
    vi.fn(
      async () =>
        new Response(
          JSON.stringify({
            count: 1,
            results: [
              {
                id: 1,
                company,
                person: { id: 23, full_name: "Synthetic recorded owner" },
                observed_name: "Synthetic recorded owner",
                is_current: true,
                identity_verified: false,
                source_reference: null,
                share_percent: "25.00",
              },
            ],
            next: null,
            previous: null,
          }),
          { headers: { "content-type": "application/json" } },
        ),
    ),
  );
  const mounted = render(
    <MemoryRouter>
      <RoleSection kind="ownerships" companyId="17" />
    </MemoryRouter>,
  );
  expect(
    await screen.findByRole("link", { name: "Synthetic recorded owner" }),
  ).toBeInTheDocument();
  expect(screen.getByText("25.00%")).toBeInTheDocument();
  mounted.unmount();
  vi.stubGlobal(
    "fetch",
    vi.fn(
      async () =>
        new Response("{}", {
          status: 503,
          headers: { "content-type": "application/json" },
        }),
    ),
  );
  render(
    <MemoryRouter>
      <RoleSection kind="ownerships" companyId="17" />
    </MemoryRouter>,
  );
  expect(
    await screen.findByRole("button", { name: "Try again" }),
  ).toBeInTheDocument();
  expect(
    screen.getByRole("region", { name: "Ownership records" }),
  ).toBeInTheDocument();
});
function open(path: string) {
  render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path="/companies/:id" element={<CompanyDetail />} />
        <Route path="/people/:id" element={<PersonDetail />} />
      </Routes>
    </MemoryRouter>,
  );
}
it("separates registration from unchecked debt and shows field provenance", async () => {
  open("/companies/17");
  expect(
    await screen.findByRole("heading", { name: "Synthetic Example" }),
  ).toBeInTheDocument();
  expect(screen.getByText("Legacy record · not rechecked")).toBeInTheDocument();
  expect(screen.getByRole("link", { name: "Adata" })).toHaveAttribute(
    "href",
    "https://example.test/record",
  );
  // Checks are one row of chips; grey says unknown, never clean.
  const registration = screen.getByRole("button", {
    name: /KGD registration\s*Record found/,
  });
  expect(registration).toHaveAttribute("data-tone", "success");
  expect(registration).toHaveAccessibleDescription(
    /This check does not establish the absence of debt/,
  );
  const debt = screen.getByRole("button", {
    name: /Tax arrears\s*Not checked/,
  });
  expect(debt).toHaveAttribute("data-tone", "neutral");
  expect(debt).toHaveAccessibleDescription(/unknown, not clean/);
  expect(screen.queryByText(/Current arrears remain unknown/)).toBeNull();
  fireEvent.click(debt);
  expect(debt).toHaveAttribute("aria-expanded", "true");
  expect(
    await screen.findByText(/Current arrears remain unknown/),
  ).toBeInTheDocument();
  expect(screen.queryByText("KZT")).toBeNull();
  expect(screen.queryByText("Company size")).toBeNull();
  expect(screen.getByText("Synthetic address")).toBeInTheDocument();
  await waitFor(() =>
    expect(
      reads.some(
        (url) =>
          url.pathname.endsWith("/directorships/") &&
          url.searchParams.get("company_id") === "17" &&
          url.searchParams.get("is_current") === "true",
      ),
    ).toBe(true),
  );
  await waitFor(() =>
    expect(
      reads.some(
        (url) =>
          url.searchParams.get("company_id") === "17" &&
          url.pathname.endsWith("/clusters/"),
      ),
    ).toBe(true),
  );
  await waitFor(() =>
    expect(
      screen.queryByRole("region", { name: "Ownership records" }),
    ).toBeNull(),
  );
  expect(
    screen.getByRole("button", { name: "What the current sources cover" }),
  ).toBeInTheDocument();
});
it("switches contract role and role history without starting jobs", async () => {
  open("/companies/17?directors_page=3&owners_page=2");
  await screen.findByRole("heading", { name: "Synthetic Example" });
  fireEvent.click(screen.getByRole("combobox", { name: "Company acts as" }));
  fireEvent.click(screen.getByRole("option", { name: "Customer" }));
  await waitFor(() =>
    expect(
      reads.some(
        (url) =>
          url.pathname.endsWith("/contracts/") &&
          url.searchParams.get("customer_id") === "17",
      ),
    ).toBe(true),
  );
  fireEvent.click(screen.getAllByRole("combobox", { name: "Show roles" })[0]);
  fireEvent.click(screen.getByRole("option", { name: "Earlier records" }));
  await waitFor(() =>
    expect(
      reads.some(
        (url) =>
          url.pathname.endsWith("/directorships/") &&
          url.searchParams.get("is_current") === "false" &&
          url.searchParams.get("page") === "1",
      ),
    ).toBe(true),
  );
});
it("explains separate identities and links search without merging names", async () => {
  open("/people/23");
  await screen.findByRole("heading", { name: "Synthetic Namesake" });
  expect(screen.getByText("Identity not verified")).toBeInTheDocument();
  expect(
    screen.getByText(/^Identity remains unverified\./),
  ).toBeInTheDocument();
  expect(screen.queryByText(/Saved identity #/)).not.toBeVisible();
  expect(screen.queryByRole("link", { name: "Ownership" })).toBeNull();
  expect(screen.queryByText("Verified history not integrated")).toBeNull();
  expect(
    screen.getByRole("button", { name: "What is not covered" }),
  ).toBeInTheDocument();
  expect(
    screen.getByText(/Counts are records, not a count of distinct people/),
  ).toBeInTheDocument();
  expect(
    screen.getByRole("link", { name: "Compare name search results" }),
  ).toHaveAttribute(
    "href",
    "/people?roles=all&is_verified=all&search=Synthetic%20Namesake",
  );
  await waitFor(() =>
    expect(
      reads.some(
        (url) =>
          url.searchParams.get("person_id") === "23" &&
          url.pathname.endsWith("/clusters/"),
      ),
    ).toBe(true),
  );
  expect(
    await screen.findByText(/No saved group includes this identity/),
  ).toBeInTheDocument();
});
it("shows role dates, group neighbours and shared customers for a verified identity", async () => {
  open("/people/24");
  await screen.findByRole("heading", { name: "Synthetic Director" });
  expect(screen.getByText("since 01 May 2019")).toBeInTheDocument();
  expect(
    screen.getByText("Observed since 01 Mar 2025 to 01 Dec 2026"),
  ).toBeInTheDocument();
  expect(
    screen.getByText("collection dates, start from the registry card"),
  ).toBeInTheDocument();
  const related = screen.getByRole("region", { name: "Related suppliers" });
  expect(within(related).getByText("Medium evidence")).toBeInTheDocument();
  expect(within(related).getByText("Address · Phone")).toBeInTheDocument();
  expect(within(related).getByText(/with Synthetic First/)).toBeInTheDocument();
  expect(
    within(related).getByRole("link", { name: /Synthetic Neighbour/ }),
  ).toHaveAttribute("href", "/companies/33");
  const shared = screen.getByRole("region", { name: "Shared customers" });
  expect(
    within(shared).getByRole("link", { name: "Synthetic Buyer" }),
  ).toHaveAttribute("href", "/companies/40");
  expect(within(shared).getByText(/BIN 000000000901/)).toBeInTheDocument();
});

it("folds empty relationship sections into one line and shows a single observation date", async () => {
  const lonely = {
    ...director,
    id: 25,
    full_name: "Synthetic Lone Director",
    companies: [
      {
        ...director.companies[0],
        observed_since: "2026-12-01",
        observed_last: "2026-12-01",
      },
    ],
    company_count: 1,
    related_suppliers: [],
    related_supplier_count: 0,
    shared_customers: [],
    shared_customer_count: 0,
    related_group_count: 0,
  };
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: string) => {
      const url = new URL(input, "http://localhost");
      const data = url.pathname.endsWith("/people/25/")
        ? lonely
        : { count: 0, results: [], next: null, previous: null };
      return new Response(JSON.stringify(data), {
        headers: { "content-type": "application/json" },
      });
    }),
  );
  open("/people/25");
  await screen.findByRole("heading", { name: "Synthetic Lone Director" });
  expect(screen.getByText("Observed 01 Dec 2026")).toBeInTheDocument();
  expect(screen.queryByText(/Observed since 01 Dec 2026 to/)).toBeNull();
  expect(
    screen.getByText("No related suppliers, shared customers or groups."),
  ).toBeInTheDocument();
  expect(
    screen.queryByRole("region", { name: "Related suppliers" }),
  ).toBeNull();
  expect(screen.queryByRole("region", { name: "Shared customers" })).toBeNull();
});

it("names a contract by its subject and keeps the method on a second line", async () => {
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: string) => {
      const url = new URL(input, "http://localhost");
      const empty = { count: 0, results: [], next: null, previous: null };
      const data = url.pathname.endsWith("/companies/17/")
        ? company
        : url.pathname.endsWith("/contracts/")
          ? {
              ...empty,
              count: 2,
              results: [
                {
                  id: 1,
                  contract_number: "S-1/00",
                  title: "Synthetic single-source method",
                  subject: "",
                  procurement_method: "Synthetic single-source method",
                  amount: "10.00",
                },
                {
                  id: 2,
                  contract_number: "S-2/00",
                  title: "Synthetic tender method",
                  subject: "Synthetic paper supply",
                  procurement_method: "Synthetic tender method",
                  amount: "20.00",
                },
              ],
            }
          : empty;
      return new Response(JSON.stringify(data), {
        headers: { "content-type": "application/json" },
      });
    }),
  );
  open("/companies/17");
  expect(await screen.findByText("Synthetic paper supply")).toBeInTheDocument();
  expect(screen.getByText("Subject not loaded yet")).toBeInTheDocument();
  expect(screen.getAllByText("Synthetic single-source method")[0]).toHaveClass(
    "entity-subline",
  );
});

// Two full company pages with role-name queries: about 1-2 s alone, but past
// the 5 s default when the whole suite runs in parallel on a loaded machine.
it("shows dated register entries and keeps a failed search unknown", async () => {
  const listed: typeof company & { register_check: RegisterCheck } = {
    ...company,
    register_check: {
      status: "listed",
      checked_on: "2026-12-03",
      latest_attempt_status: "success",
      source_url: "https://old.goszakup.gov.kz/ru/registry/rnu",
      entries: [
        {
          customer_name: "Synthetic customer",
          decision_number: "D-1",
          decision_date: "2026-01-10",
          included_at: "2026-01-15",
        },
      ],
    },
  };
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: string) => {
      const url = new URL(input, "http://localhost");
      const data = url.pathname.endsWith("/companies/17/")
        ? listed
        : { count: 0, results: [], next: null, previous: null };
      return new Response(JSON.stringify(data), {
        headers: { "content-type": "application/json" },
      });
    }),
  );
  open("/companies/17");
  const register = await screen.findByRole("button", {
    name: /RNU register\s*Listed/,
  });
  expect(register).toHaveAttribute("data-tone", "danger");
  fireEvent.click(register);
  expect(await screen.findByText("Listed in the register")).toBeInTheDocument();
  expect(screen.getByText(/Synthetic customer/)).toBeInTheDocument();
  expect(screen.getByText(/D-1/)).toBeInTheDocument();
  expect(
    screen.getByRole("link", { name: /Goszakup register/ }),
  ).toHaveAttribute("href", "https://old.goszakup.gov.kz/ru/registry/rnu");
  cleanup();
  listed.register_check = {
    ...listed.register_check,
    status: "unavailable",
    checked_on: null,
    latest_attempt_status: "unavailable",
    entries: [],
  };
  open("/companies/17");
  const unknown = await screen.findByRole("button", {
    name: /RNU register\s*Source unavailable/,
  });
  expect(unknown).toHaveAttribute("data-tone", "neutral");
  fireEvent.click(unknown);
  expect(
    await screen.findByText(/not confirmed absent from the register/),
  ).toBeInTheDocument();
  expect(screen.queryByText("Not listed at the check")).toBeNull();
}, 15_000);
it("shows KGD list categories and keeps a failed list search unknown", async () => {
  const listed: typeof company & { status_list_check: StatusListCheck } = {
    ...company,
    status_list_check: {
      status: "listed",
      checked_on: "2026-12-04",
      latest_attempt_status: "success",
      source_url:
        "https://portal.kgd.gov.kz/en/pages/api-services/unreliable-taxpayers",
      entries: [
        {
          category: "false_enterprise",
          report_date: "2026-03-01",
          act_number: "A-7",
          act_date: "2026-02-20",
        },
      ],
    },
  };
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: string) => {
      const url = new URL(input, "http://localhost");
      const data = url.pathname.endsWith("/companies/17/")
        ? listed
        : { count: 0, results: [], next: null, previous: null };
      return new Response(JSON.stringify(data), {
        headers: { "content-type": "application/json" },
      });
    }),
  );
  open("/companies/17");
  const lists = await screen.findByRole("button", {
    name: /KGD lists\s*Listed/,
  });
  expect(lists).toHaveAttribute("data-tone", "danger");
  fireEvent.click(lists);
  expect(await screen.findByText("On a KGD list")).toBeInTheDocument();
  expect(screen.getByText("False enterprise")).toBeInTheDocument();
  expect(screen.getByText(/A-7/)).toBeInTheDocument();
  cleanup();
  listed.status_list_check = {
    ...listed.status_list_check,
    status: "unavailable",
    checked_on: null,
    latest_attempt_status: "unavailable",
    entries: [],
  };
  open("/companies/17");
  fireEvent.click(
    await screen.findByRole("button", {
      name: /KGD lists\s*Source unavailable/,
    }),
  );
  expect(
    await screen.findByText(/not confirmed absent from these lists/),
  ).toBeInTheDocument();
  expect(screen.queryByText("On a KGD list")).toBeNull();
}, 15_000);
