import { useI18n } from "../i18n";
import { useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { FileTextIcon } from "@radix-ui/react-icons";
import { useApi, formatDate, formatMoney } from "../lib/api";
import type { Company, Contract, Paginated } from "../lib/types";
import {
  EntityPagination,
  EntityState,
  FilterActions,
  rowStyle,
  validPage,
} from "./Companies";
import {
  Clamp,
  DirectoryPage,
  DirectoryResultsHead,
} from "../components/design/DirectoryPage";
import { Dropdown } from "../components/forms/Dropdown";
import { SearchField } from "../components/forms/SearchField";
import { ExternalSource } from "./CompanyDetail";
import { useDecorationActive } from "../components/motion/useDecorationActive";
import "./entities.css";
import "./directory.css";

function positiveId(value: string | null): string {
  return value && /^[1-9]\d*$/.test(value) ? value : "";
}
function dateValue(value: string | null): string {
  return value && /^\d{4}-\d{2}-\d{2}$/.test(value) ? value : "";
}

export function Contracts() {
  const { t } = useI18n();
  const decoration = useDecorationActive<HTMLDivElement>();
  const [params, setParams] = useSearchParams();
  const page = validPage(params.get("page"));
  const search = (params.get("search") || "").slice(0, 100);
  const supplierId = positiveId(params.get("supplier_id"));
  const customerId = positiveId(params.get("customer_id"));
  const from = dateValue(params.get("date_from"));
  const to = dateValue(params.get("date_to"));
  const winner = ["true", "false"].includes(params.get("winner") || "")
    ? params.get("winner")!
    : "";
  const ordering = [
    "-contract_date",
    "contract_date",
    "-amount",
    "amount",
    "contract_number",
    "-contract_number",
  ].includes(params.get("ordering") || "")
    ? params.get("ordering")!
    : "-contract_date";
  const [draft, setDraft] = useState(search);
  const [dates, setDates] = useState({ from, to });
  useEffect(() => setDraft(search), [search]);
  useEffect(() => setDates({ from, to }), [from, to]);
  const query = new URLSearchParams({
    page: String(page),
    page_size: "25",
    ordering,
  });
  if (search) query.set("search", search);
  if (supplierId) query.set("supplier_id", supplierId);
  if (customerId) query.set("customer_id", customerId);
  if (from) query.set("date_from", from);
  if (to) query.set("date_to", to);
  if (winner) query.set("winner", winner);
  const { data, loading, error, reload } = useApi<Paginated<Contract>>(
    `contracts/?${query}`,
  );
  const supplier = useApi<Company>(
    supplierId ? `companies/${supplierId}/` : null,
  ).data;
  const customer = useApi<Company>(
    customerId ? `companies/${customerId}/` : null,
  ).data;
  function update(key: string, value: string) {
    const next = new URLSearchParams(params);
    value ? next.set(key, value) : next.delete(key);
    next.delete("page");
    setParams(next);
  }
  function updateDates() {
    const next = new URLSearchParams(params);
    dates.from ? next.set("date_from", dates.from) : next.delete("date_from");
    dates.to ? next.set("date_to", dates.to) : next.delete("date_to");
    next.delete("page");
    setParams(next);
  }
  const filtered = !!(
    search ||
    supplierId ||
    customerId ||
    from ||
    to ||
    winner
  );
  function drop(...keys: string[]) {
    const next = new URLSearchParams(params);
    keys.forEach((key) => next.delete(key));
    next.delete("page");
    setParams(next);
  }
  const chips = [
    ...(supplierId
      ? [
          {
            key: "supplier",
            label: (
              <>
                {t("Supplier:")}{" "}
                {supplier?.name || t("Company #{id}", { id: supplierId })}
              </>
            ),
            onRemove: () => drop("supplier_id"),
          },
        ]
      : []),
    ...(customerId
      ? [
          {
            key: "customer",
            label: (
              <>
                {t("Customer:")}{" "}
                {customer?.name || t("Company #{id}", { id: customerId })}
              </>
            ),
            onRemove: () => drop("customer_id"),
          },
        ]
      : []),
  ];
  const results = data?.results ?? [];
  return (
    <DirectoryPage
      rootRef={decoration.ref}
      decorative={decoration.active}
      className="entity-page directory-page contracts-directory-page"
      kicker={t("Procurement records")}
      title={t("Every contract leaves a trail.")}
      accent={t("leaves a trail")}
      lede={t(
        "Explore saved procurement records, their counterparties, amounts, and sources.",
      )}
      toolsTitle={t("Search and filters")}
      toolsLabel={t("Filter contracts")}
      resultsTitle={t("Contract list")}
      footnote={t(
        "Contract value is a recorded procurement amount. It does not establish damage, independent bidding, or coordinated conduct.",
      )}
      tools={
        <>
          <SearchField
            id="contract-search"
            label={t("Search contracts by title, contract number or tender ID")}
            value={draft}
            onChange={setDraft}
            onSubmit={(value) => update("search", value.trim())}
            placeholder={t("Title, contract number or tender ID")}
            buttonLabel={t("Search")}
          />
          <div className="dir-filters">
            <Dropdown
              label={t("Contract ordering")}
              value={ordering}
              onChange={(value) => update("ordering", value)}
              options={[
                { value: "-contract_date", label: t("Newest first") },
                { value: "contract_date", label: t("Oldest first") },
                { value: "-amount", label: t("Highest amount") },
                { value: "amount", label: t("Lowest amount") },
                { value: "contract_number", label: t("Contract number A–Z") },
              ]}
            />
            <Dropdown
              label={t("Winner flag")}
              value={winner}
              onChange={(value) => update("winner", value)}
              options={[
                { value: "", label: t("All winner flags") },
                { value: "true", label: t("Flagged as winner") },
                { value: "false", label: t("Not flagged as winner") },
              ]}
            />
          </div>
          <form
            className="dir-filters dir-dates"
            onSubmit={(e) => {
              e.preventDefault();
              updateDates();
            }}
          >
            <label className="dir-date" htmlFor="contract-date-from">
              {t("Contract date from")}
              <input
                id="contract-date-from"
                type="date"
                value={dates.from}
                max={dates.to || undefined}
                onChange={(e) => setDates({ ...dates, from: e.target.value })}
              />
            </label>
            <label className="dir-date" htmlFor="contract-date-to">
              {t("Contract date to")}
              <input
                id="contract-date-to"
                type="date"
                value={dates.to}
                min={dates.from || undefined}
                onChange={(e) => setDates({ ...dates, to: e.target.value })}
              />
            </label>
            <button className="dir-apply" type="submit">
              {t("Apply dates")}
            </button>
          </form>
          {filtered && (
            <FilterActions
              chips={chips}
              onReset={() => {
                setDraft("");
                setDates({ from: "", to: "" });
                setParams({});
              }}
            />
          )}
        </>
      }
    >
      <DirectoryResultsHead
        title={t("Contracts")}
        count={error ? null : data?.count}
        status={
          loading
            ? t("Reading saved records…")
            : filtered && !error
              ? t("Matching your current filters")
              : null
        }
        note={t(
          "Exact saved amounts in Kazakhstani tenge. Source coverage may be incomplete.",
        )}
      />
      <section className="panel entity-directory" aria-label={t("Contracts")}>
        <EntityState
          loading={loading}
          error={error}
          empty={!!data && !data.results.length}
          onRetry={reload}
          emptyTitle={t("No contracts match these filters")}
          emptyText={t(
            "Try a broader date range or clear the filters. This search only covers saved records.",
          )}
        />
        {!loading && !error && !!results.length && (
          <>
            <div
              className="table-scroll directory-results"
              tabIndex={0}
              role="region"
              aria-label={t("Contracts results")}
            >
              <table
                className="data-table entity-table entity-contract-table"
                role="table"
              >
                <thead role="rowgroup">
                  <tr role="row">
                    <th scope="col" role="columnheader">
                      {t("Contract / source")}
                    </th>
                    <th scope="col" role="columnheader">
                      {t("Supplier / customer")}
                    </th>
                    <th scope="col" role="columnheader">
                      {t("Date")}
                    </th>
                    <th scope="col" role="columnheader">
                      {t("Amount, KZT")}
                    </th>
                  </tr>
                </thead>
                <tbody role="rowgroup">
                  {results.map((contract, index) => (
                    <tr
                      role="row"
                      key={contract.id}
                      className="dir-row"
                      style={rowStyle(index)}
                    >
                      <td
                        role="cell"
                        data-label={t("Contract / source")}
                        className="entity-contract-title"
                      >
                        <div className="directory-contract-identity">
                          <span
                            className="entity-company-symbol"
                            aria-hidden="true"
                          >
                            <FileTextIcon />
                          </span>
                          <div className="directory-identity">
                            <Clamp
                              as="strong"
                              text={contract.title || t("Untitled contract")}
                            />
                            <span
                              className={`entity-subline dir-mono${contract.contract_number ? "" : " dir-missing"}`}
                            >
                              № {contract.contract_number || t("not recorded")}
                            </span>
                          </div>
                        </div>
                        <details>
                          <summary>{t("Record details")}</summary>
                          <p>
                            {t("Tender ID:")}{" "}
                            <span className="entity-mono">
                              {contract.tender_id || t("not recorded")}
                            </span>
                            <br />
                            {t("Winner flag:")}{" "}
                            {contract.winner ? t("Yes") : t("No")}
                            <br />
                            {contract.source_observation_id
                              ? t("Saved observation #{id}", {
                                  id: contract.source_observation_id,
                                })
                              : t("No linked source observation")}
                          </p>
                          <ExternalSource url={contract.source_url}>
                            {t("Procurement source")}
                          </ExternalSource>
                        </details>
                      </td>
                      <td role="cell" data-label={t("Supplier / customer")}>
                        <span className="directory-party-label">
                          {t("Supplier")}
                        </span>
                        <Link
                          className="entity-inline-link dir-clamp"
                          title={contract.supplier.name || undefined}
                          to={`/companies/${contract.supplier.id}`}
                        >
                          {contract.supplier.name || t("Unnamed supplier")}
                        </Link>
                        <span className="entity-subline">{t("Customer")}</span>
                        {contract.customer ? (
                          <Link
                            className="entity-inline-link dir-clamp"
                            title={contract.customer.name || undefined}
                            to={`/companies/${contract.customer.id}`}
                          >
                            {contract.customer.name}
                          </Link>
                        ) : contract.customer_name ? (
                          <Clamp text={contract.customer_name} />
                        ) : (
                          <span className="dir-missing">
                            {t("Not recorded")}
                          </span>
                        )}
                      </td>
                      <td
                        role="cell"
                        data-label={t("Date")}
                        className="directory-date"
                      >
                        {formatDate(contract.contract_date)}
                      </td>
                      <td
                        role="cell"
                        data-label={t("Amount, KZT")}
                        className="entity-money"
                      >
                        {formatMoney(contract.amount, "").trim()}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <EntityPagination
              page={page}
              count={data!.count}
              pageSize={25}
              onPage={(p) => {
                const next = new URLSearchParams(params);
                next.set("page", String(p));
                setParams(next);
              }}
            />
          </>
        )}
      </section>
    </DirectoryPage>
  );
}
