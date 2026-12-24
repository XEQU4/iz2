import { useI18n } from "../i18n";
import { useEffect, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { useApi, formatDate, formatMoney } from "../lib/api";
import { cx, formatCompactMoney, formatShortDate } from "../lib/utils";
import {
  companyNameParts,
  METHOD_LABELS,
  procurementMethod,
} from "../lib/names";
import {
  DirectorySkeleton,
  MiniBar,
  SortHeader,
  ViewToggle,
  useHeldData,
  useViewMode,
} from "../components/design/DirectoryKit";
import type { Company, Contract, Paginated } from "../lib/types";
import {
  EntityPagination,
  EntityState,
  FilterActions,
  rowStyle,
  validPage,
} from "./Companies";
import {
  DirectoryPage,
  DirectoryResultsHead,
} from "../components/design/DirectoryPage";
import { Dropdown } from "../components/forms/Dropdown";
import { SearchField } from "../components/forms/SearchField";
import {
  PanelMark,
  RecordPanel,
  useRecordPanel,
} from "../components/design/RecordPanel";
import { contractName, ContractPanel } from "./RecordPanels";

function positiveId(value: string | null): string {
  return value && /^[1-9]\d*$/.test(value) ? value : "";
}
function dateValue(value: string | null): string {
  return value && /^\d{4}-\d{2}-\d{2}$/.test(value) ? value : "";
}

/** The contract total after its latest saved amendment (never a sum of versions). */

export function contractTotal(contract: Contract): string {
  return contract.family_amount ?? contract.amount;
}

/** The registry method column; older records kept it in the title. */
function methodText(contract: Contract): string {
  return contract.procurement_method || contract.title || "";
}

export function Contracts() {
  const { t } = useI18n();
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
  const path = `contracts/?${query}`;
  const { data, loading, error, reload } = useApi<Paginated<Contract>>(path);
  const held = useHeldData(data, path);
  const [view, setView] = useViewMode("contracts");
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
  // A date applies as soon as it is complete: a year typed halfway is not.
  function updateDate(key: "from" | "to", value: string) {
    setDates({ ...dates, [key]: value });
    if (!value || value >= "2000") update(`date_${key}`, value);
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
  const results = held.data?.results ?? [];
  const panel = useRecordPanel(
    results.map((contract) => contract.id),
    path,
  );
  const maxAmount = Math.max(
    0,
    ...results.map((contract) => Number(contractTotal(contract) ?? 0)),
  );
  const firstLoad = loading && !held.data;
  const sort = (value: string) => update("ordering", value);
  return (
    <DirectoryPage
      className="is-contracts"
      title={t("Contracts")}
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
            label={t(
              "Search contracts by subject, contract number or tender ID",
            )}
            value={draft}
            onChange={setDraft}
            onSubmit={(value) => update("search", value.trim())}
            placeholder={t("Subject, contract number or tender ID")}
            buttonLabel={t("Search")}
          />
          <div className="ls-filters">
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
          <div
            className="ls-dates"
            role="group"
            aria-label={t("Contract dates")}
          >
            <label className="dir-date" htmlFor="contract-date-from">
              {t("Contract date from")}
              <input
                id="contract-date-from"
                type="date"
                value={dates.from}
                max={dates.to || undefined}
                onChange={(e) => updateDate("from", e.target.value)}
              />
            </label>
            <label className="dir-date" htmlFor="contract-date-to">
              {t("Contract date to")}
              <input
                id="contract-date-to"
                type="date"
                value={dates.to}
                min={dates.from || undefined}
                onChange={(e) => updateDate("to", e.target.value)}
              />
            </label>
          </div>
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
        count={error ? null : held.data?.count}
        status={
          loading
            ? t("Reading saved records…")
            : filtered && !error
              ? t("Matching your current filters")
              : null
        }
        note={t(
          "One row per contract: the amount is the total after its latest saved amendment, in Kazakhstani tenge. Source coverage may be incomplete.",
        )}
        actions={<ViewToggle value={view} onChange={setView} />}
      />
      <section
        className={view === "list" ? "ls-card" : undefined}
        aria-label={t("Contracts")}
      >
        {firstLoad && <DirectorySkeleton view={view} />}
        <EntityState
          loading={false}
          error={error}
          empty={!!data && !data.results.length}
          onRetry={reload}
          emptyTitle={t("No contracts match these filters")}
          emptyText={t(
            "Try a broader date range or clear the filters. This search only covers saved records.",
          )}
        />
        {!error && !!results.length && !(data && !data.results.length) && (
          <>
            <div
              className="dir-results"
              data-stale={held.stale || undefined}
              aria-busy={loading}
            >
              {view === "list" ? (
                <div
                  className="ls-scroll"
                  tabIndex={0}
                  role="region"
                  aria-label={t("Contracts results")}
                >
                  <table className="ls-table is-contracts" role="table">
                    <thead role="rowgroup">
                      <tr role="row">
                        <th
                          scope="col"
                          role="columnheader"
                          className="dir-col-subject"
                        >
                          {t("Contract")}
                        </th>
                        <th scope="col" role="columnheader">
                          {t("Supplier")}
                        </th>
                        <th
                          scope="col"
                          role="columnheader"
                          className="dir-col-customer"
                        >
                          {t("Customer")}
                        </th>
                        <SortHeader
                          label={t("Date")}
                          field="contract_date"
                          ordering={ordering}
                          onSort={sort}
                          descFirst
                          className="dir-col-date"
                        />
                        <SortHeader
                          label={t("Amount, KZT")}
                          field="amount"
                          ordering={ordering}
                          onSort={sort}
                          descFirst
                          className="dir-col-amount"
                        />
                      </tr>
                    </thead>
                    <tbody role="rowgroup">
                      {results.map((contract, index) => (
                        <tr
                          role="row"
                          key={contract.id}
                          className="dir-row"
                          data-open={panel.id === contract.id || undefined}
                          style={rowStyle(index)}
                        >
                          <td role="cell" data-label={t("Contract")}>
                            <ContractIdentity
                              contract={contract}
                              onOpen={panel.toggle}
                            />
                          </td>
                          <td role="cell" data-label={t("Supplier")}>
                            <Party
                              name={contract.supplier.name}
                              fallback="Unnamed supplier"
                            />
                          </td>
                          <td
                            role="cell"
                            data-label={t("Customer")}
                            className="dir-col-customer"
                          >
                            <Party
                              name={
                                contract.customer?.name ||
                                contract.customer_name
                              }
                              fallback="Customer not recorded"
                            />
                          </td>
                          <td
                            role="cell"
                            data-label={t("Date")}
                            className="dir-date-cell"
                          >
                            <span title={formatDate(contract.contract_date)}>
                              {formatShortDate(contract.contract_date)}
                            </span>
                          </td>
                          <td
                            role="cell"
                            data-label={t("Amount, KZT")}
                            className="entity-money"
                          >
                            {formatMoney(contractTotal(contract), "").trim()}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : (
                <ul className="dir-cards" aria-label={t("Contracts results")}>
                  {results.map((contract, index) => (
                    <li
                      className="dir-card"
                      key={contract.id}
                      style={rowStyle(index)}
                    >
                      <ContractCard
                        contract={contract}
                        max={maxAmount}
                        onOpen={panel.toggle}
                      />
                    </li>
                  ))}
                </ul>
              )}
            </div>
            <EntityPagination
              page={page}
              count={held.data!.count}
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
      <RecordPanel state={panel} label={t("Contract record")}>
        {panel.id !== null && (
          <ContractPanel
            id={panel.id}
            row={results.find((contract) => contract.id === panel.id)}
          />
        )}
      </RecordPanel>
    </DirectoryPage>
  );
}

/** The procurement method, when the record names a known one. */
function MethodTag({ contract }: { contract: Contract }) {
  const { t } = useI18n();
  const text = methodText(contract);
  const method = procurementMethod(text);
  if (!method) return null;
  return (
    <span className="dir-method" title={text}>
      {t(METHOD_LABELS[method])}
    </span>
  );
}

/** "+2 amendments": the amount already includes them. */
function AmendmentTag({ contract }: { contract: Contract }) {
  const { t } = useI18n();
  const count = contract.amendment_count ?? 0;
  if (!count) return null;
  return (
    <span
      className="dir-method dir-amendments"
      title={t("The amount is the total after the latest amendment.")}
    >
      {t(count === 1 ? "+{count} amendment" : "+{count} amendments", {
        count,
      })}
    </span>
  );
}

function ContractNumber({ contract }: { contract: Contract }) {
  const { t } = useI18n();
  return (
    <span
      className={`dir-number${contract.contract_number ? "" : " dir-missing"}`}
      title={contract.contract_number || undefined}
    >
      № {contract.contract_number || t("not recorded")}
    </span>
  );
}

/** A card: the subject, then the sum, the parties and the numbers. */
function ContractCard({
  contract,
  max,
  onOpen,
}: {
  contract: Contract;
  max: number;
  onOpen: (id: number) => void;
}) {
  return (
    <>
      <ContractIdentity contract={contract} onOpen={onOpen} card />
      <div className="dir-card__body">
        <span className="dir-metric dir-amount" data-label="Amount, KZT">
          <strong title={formatMoney(contractTotal(contract))}>
            {formatCompactMoney(contractTotal(contract))} ₸
          </strong>
          <MiniBar value={Number(contractTotal(contract))} max={max} />
        </span>
        <span className="dir-route dir-route--quiet dir-route--stack">
          <Party name={contract.supplier.name} fallback="Unnamed supplier" />
          <Party
            name={contract.customer?.name || contract.customer_name}
            fallback="Customer not recorded"
          />
        </span>
      </div>
      <div className="dir-card__foot">
        <span className="dir-card__meta">
          <span title={formatDate(contract.contract_date)}>
            {formatShortDate(contract.contract_date)}
          </span>
          <ContractNumber contract={contract} />
        </span>
        <PanelMark />
      </div>
    </>
  );
}

/** What the contract is about, how it was bought and its number. */
function ContractIdentity({
  contract,
  onOpen,
  card = false,
}: {
  contract: Contract;
  onOpen: (id: number) => void;
  /** Cards allow two lines and show the number below. */
  card?: boolean;
}) {
  const { t } = useI18n();
  const name = contractName(contract, t);
  return (
    <button
      type="button"
      className="dir-identity dir-contract"
      data-record={contract.id}
      onClick={() => onOpen(contract.id)}
    >
      <span>
        <strong
          className={cx(
            card ? "dir-clamp" : "dir-ellipsis",
            !contract.subject &&
              procurementMethod(contract.title) &&
              "dir-missing",
          )}
          title={contract.subject || contract.title}
        >
          {name}
        </strong>
        <span className="dir-tags">
          <MethodTag contract={contract} />
          <AmendmentTag contract={contract} />
          {!card && <ContractNumber contract={contract} />}
        </span>
      </span>
    </button>
  );
}

/** One party: the cleaned name without its legal form; full name as tooltip. */
function Party({ name, fallback }: { name: string; fallback: string }) {
  const { t } = useI18n();
  return name ? (
    <span className="dir-party" title={name}>
      {companyNameParts(name).display}
    </span>
  ) : (
    <span className="dir-party dir-missing">{t(fallback)}</span>
  );
}
