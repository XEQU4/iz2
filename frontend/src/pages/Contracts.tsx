import { ArrowRightIcon } from "lucide-react";
import { useI18n } from "../i18n";
import { useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { useApi, formatDate, formatMoney } from "../lib/api";
import { cx, formatCompactMoney, formatShortDate } from "../lib/utils";
import { cleanName, companyNameParts, procurementMethod } from "../lib/names";
import {
  DirectorySkeleton,
  MiniBar,
  Monogram,
  SortHeader,
  ViewToggle,
  useHeldData,
  useViewMode,
} from "../components/design/DirectoryKit";
import { BorderGlow } from "../components/design/BorderGlow";
import type {
  Company,
  Contract,
  ContractDetail,
  Paginated,
} from "../lib/types";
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

/** The contract total after its latest saved amendment (never a sum of versions). */
/** The title's accent word in each interface language. */
const ACCENT = {
  "en-US": "trail",
  "ru-RU": "история",
  "kk-KZ": "тарихы",
} as const;

export function contractTotal(contract: Contract): string {
  return contract.family_amount ?? contract.amount;
}

/** The registry method column; older records kept it in the title. */
function methodText(contract: Contract): string {
  return contract.procurement_method || contract.title || "";
}

export function Contracts() {
  const { t, locale } = useI18n();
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
  const results = held.data?.results ?? [];
  const maxAmount = Math.max(
    0,
    ...results.map((contract) => Number(contractTotal(contract) ?? 0)),
  );
  const firstLoad = loading && !held.data;
  const sort = (value: string) => update("ordering", value);
  return (
    <DirectoryPage
      rootRef={decoration.ref}
      decorative={decoration.active}
      className="entity-page directory-page contracts-directory-page"
      kicker={t("Procurement records")}
      title={t("Every contract leaves a trail.")}
      accent={ACCENT[locale]}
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
        className={
          view === "list" ? "panel entity-directory" : "dir-cards-panel"
        }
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
                          {t("Supplier → customer")}
                        </th>
                        <SortHeader
                          label={t("Date")}
                          field="contract_date"
                          ordering={ordering}
                          onSort={sort}
                          descFirst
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
                          style={rowStyle(index)}
                        >
                          <td
                            role="cell"
                            data-label={t("Supplier → customer")}
                            className="entity-contract-title"
                          >
                            <ContractIdentity contract={contract} />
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
                            <span className="dir-metric dir-amount">
                              <span>
                                {formatMoney(
                                  contractTotal(contract),
                                  "",
                                ).trim()}
                              </span>
                              <MiniBar
                                value={Number(contractTotal(contract))}
                                max={maxAmount}
                              />
                            </span>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : (
                <ul className="dir-cards" aria-label={t("Contracts results")}>
                  {results.map((contract, index) => (
                    <BorderGlow
                      as="li"
                      className="dir-card"
                      key={contract.id}
                      style={rowStyle(index)}
                    >
                      <ContractCard contract={contract} max={maxAmount} />
                    </BorderGlow>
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
    </DirectoryPage>
  );
}

const METHOD_LABELS = {
  single_source: "Single source",
  price_quotes: "Price quotes",
  e_shop: "E-shop",
  tender: "Tender",
  auction: "Auction",
  education_order: "Education order",
  social_order: "Social order",
  housing: "Housing purchase",
} as const;

/**
 * Supplier → customer as the heading; the saved title becomes a method tag
 * when it names a procurement method, or stays as the subject otherwise.
 */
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

/** A card: parties on top, amount and method in the body, date below. */
function ContractCard({ contract, max }: { contract: Contract; max: number }) {
  return (
    <>
      <ContractIdentity contract={contract} card />
      <div className="dir-card__body">
        <span className="dir-metric dir-amount" data-label="Amount, KZT">
          <strong title={formatMoney(contractTotal(contract))}>
            {formatCompactMoney(contractTotal(contract))} ₸
          </strong>
          <MiniBar value={Number(contractTotal(contract))} max={max} />
        </span>
        <span className="dir-card__chips">
          <MethodTag contract={contract} />
          <AmendmentTag contract={contract} />
        </span>
      </div>
      <div className="dir-card__foot dir-card__foot--wrap">
        <span className="dir-card__meta">
          <span title={formatDate(contract.contract_date)}>
            {formatShortDate(contract.contract_date)}
          </span>
          <ContractNumber contract={contract} />
        </span>
        <ContractDetails contract={contract} />
      </div>
    </>
  );
}

function ContractIdentity({
  contract,
  card = false,
}: {
  contract: Contract;
  /** Cards stack the parties on two lines and show the meta below. */
  card?: boolean;
}) {
  const { t } = useI18n();
  const text = contract.subject || contract.title || "";
  const subject =
    text && (contract.subject || !procurementMethod(text))
      ? cleanName(text)
      : null;
  const supplier = cleanName(contract.supplier.name || "");
  return (
    <div className="dir-identity dir-contract">
      <Monogram
        name={companyNameParts(supplier).display || "·"}
        organisation={supplier}
      />
      <span>
        {subject && (
          <strong className="dir-ellipsis" title={text}>
            {subject}
          </strong>
        )}
        <span
          className={cx(
            "dir-route",
            subject && "dir-route--quiet",
            card && "dir-route--stack",
          )}
        >
          <Party
            name={contract.supplier.name}
            id={contract.supplier.id}
            fallback="Unnamed supplier"
          />
          <ArrowRightIcon className="dir-route__arrow" aria-label={t("to")} />
          <Party
            name={contract.customer?.name || contract.customer_name}
            id={contract.customer?.id}
            fallback="Customer not recorded"
          />
        </span>
        {!card && (
          <span className="dir-tags">
            <MethodTag contract={contract} />
            <AmendmentTag contract={contract} />
            <ContractNumber contract={contract} />
            <ContractDetails contract={contract} />
          </span>
        )}
      </span>
    </div>
  );
}

/** One party: the cleaned name without its legal form; full name as tooltip. */
function Party({
  name,
  id,
  fallback,
}: {
  name: string;
  id?: number | null;
  fallback: string;
}) {
  const { t } = useI18n();
  if (!name)
    return <span className="dir-party dir-missing">{t(fallback)}</span>;
  const label = companyNameParts(name).display;
  return id ? (
    <Link className="dir-party" title={name} to={`/companies/${id}`}>
      {label}
    </Link>
  ) : (
    <span className="dir-party" title={name}>
      {label}
    </span>
  );
}

function ContractDetails({ contract }: { contract: Contract }) {
  const { t } = useI18n();
  const [open, setOpen] = useState(false);
  return (
    <details onToggle={(e) => setOpen(e.currentTarget.open)}>
      <summary>{t("Record details")}</summary>
      {!contract.details_loaded && (
        <p className="dir-missing">
          {t(
            "The subject has not been read from the contract card yet; the list shows the procurement method.",
          )}
        </p>
      )}
      {open && <ContractHistory id={contract.id} />}
      <p>
        {t("Tender ID:")}{" "}
        <span className="entity-mono">
          {contract.tender_id || t("not recorded")}
        </span>
        <br />
        {t("Winner flag:")} {contract.winner ? t("Yes") : t("No")}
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
  );
}

/** Versions of the contract (main contract and amendments) and its subject lines. */
function ContractHistory({ id }: { id: number }) {
  const { t } = useI18n();
  const { data, loading, error } = useApi<ContractDetail>(`contracts/${id}/`);
  if (loading && !data) return <p>{t("Reading saved records…")}</p>;
  if (error || !data) return null;
  const items = data.items.slice(0, 20);
  return (
    <>
      {data.versions.length > 1 && (
        <div className="contract-history">
          <strong>{t("Contract history")}</strong>
          <ol>
            {data.versions.map((version) => (
              <li key={version.id}>
                <span>
                  {t(
                    version.kind === "amendment"
                      ? "Amendment {number}"
                      : "Main contract {number}",
                    { number: version.contract_number },
                  )}
                </span>{" "}
                <span title={formatDate(version.contract_date)}>
                  {formatShortDate(version.contract_date)}
                </span>{" "}
                <span className="entity-money">
                  {formatMoney(version.amount)}
                </span>
                {version.is_current_version && (
                  <span className="dir-method">{t("current total")}</span>
                )}
              </li>
            ))}
          </ol>
          <p className="dir-missing">
            {t(
              "Each amendment states the full contract amount after it; amounts are not added up.",
            )}
          </p>
        </div>
      )}
      {!!items.length && (
        <div className="contract-items">
          <strong>{t("Subject lines")}</strong>
          <ul>
            {items.map((item) => (
              <li key={item.position}>
                {item.name}
                {item.quantity && (
                  <>
                    {" "}
                    · {Number(item.quantity).toLocaleString()} {item.unit}
                  </>
                )}
                {item.amount && <> · {formatMoney(item.amount)}</>}
              </li>
            ))}
          </ul>
          {data.items.length > items.length && (
            <p className="dir-missing">
              {t("and {count} more lines", {
                count: data.items.length - items.length,
              })}
            </p>
          )}
        </div>
      )}
    </>
  );
}
