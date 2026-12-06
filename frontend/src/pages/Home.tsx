import {
  ArrowRightIcon,
  Building2Icon,
  FileSignatureIcon,
  FileTextIcon,
  InfoIcon,
  NetworkIcon,
  SearchIcon,
  UsersIcon,
} from "lucide-react";
import { translate as t, useI18n } from "../i18n";
import { Link, useNavigate } from "react-router-dom";
import { useState, type FormEvent } from "react";
import "./Home.css";
import { useApi } from "../lib/api";
import { formatCount, formatDate } from "../lib/utils";
import type { Cluster, Contract, Paginated } from "../lib/types";
import { PageState, Skeleton } from "../components/ui";
import { EvidenceMeter } from "../components/design/EvidenceMeter";
import { BorderGlowLink } from "../components/design/BorderGlowLink";

interface Overview {
  company_count: number;
  checked_company_count: number;
  supplier_count: number;
  customer_count: number;
  contract_count: number;
  people_count: number;
  current_verified_people_count: number;
  verified_people_count: number;
  active_group_count: number;
  snapshot_count: number;
  total_contract_amount: string;
  contract_date_from: string | null;
  contract_date_to: string | null;
  latest_saved_observation_at: string | null;
  legacy_observation_count: number;
  nonlegacy_success_count: number;
  companies_with_kgd_records: number;
}

const STEPS = [
  {
    word: "Sources",
    text: "Public procurement registries and company sources are read on a paced schedule.",
  },
  {
    word: "Saved evidence",
    text: "Each fact is saved with its source, retrieval date and parser version.",
  },
  {
    word: "Relationship groups",
    text: "Shared directors, addresses, phones and emails link companies into versioned groups.",
  },
  {
    word: "Review",
    text: "Rule-based priority and source-linked explanations guide a human check.",
  },
];

function CompanySearch() {
  useI18n();
  const navigate = useNavigate();
  const [value, setValue] = useState("");
  function submit(event: FormEvent) {
    event.preventDefault();
    const query = value.trim();
    navigate(
      "/companies" + (query ? "?search=" + encodeURIComponent(query) : ""),
    );
  }
  return (
    <form className="ov-search" role="search" onSubmit={submit}>
      <label className="sr-only" htmlFor="overview-search">
        {t("Search companies")}
      </label>
      <SearchIcon aria-hidden="true" />
      <input
        id="overview-search"
        value={value}
        onChange={(event) => setValue(event.target.value)}
        maxLength={100}
        placeholder={t("Company name or BIN")}
        autoComplete="off"
      />
      <button className="button button-primary" type="submit">
        {t("Search")}
      </button>
    </form>
  );
}

export default function Home() {
  useI18n();
  const overview = useApi<Overview>("overview/");
  const groups = useApi<Paginated<Cluster>>(
    "clusters/?page_size=3&ordering=-review_priority",
  );
  const contracts = useApi<Paginated<Contract>>(
    "contracts/?page_size=4&ordering=-contract_date",
  );
  const data = overview.data;
  const stats = [
    {
      label: "Companies",
      value: data?.checked_company_count,
      detail: "Source-checked profiles",
      path: "/companies",
      icon: Building2Icon,
    },
    {
      label: "Saved contracts",
      value: data?.contract_count,
      detail: "Procurement records",
      path: "/contracts",
      icon: FileSignatureIcon,
    },
    {
      label: "Relationship groups",
      value: data?.active_group_count,
      detail: "Active groups with saved evidence",
      path: "/clusters",
      icon: NetworkIcon,
    },
    {
      label: "People",
      value: data?.current_verified_people_count,
      detail: "Verified identities with current roles",
      path: "/people",
      icon: UsersIcon,
    },
  ];
  return (
    <div className="overview-page ov">
      <header className="ov-intro">
        <h1>{t("Relationships in Kazakhstan public procurement")}</h1>
        <p>
          {t(
            "Find a company, or open a relationship group to see how companies are linked and which saved evidence supports each link.",
          )}
        </p>
        <div className="ov-intro-actions">
          <CompanySearch />
          <Link className="button button-secondary" to="/clusters">
            <NetworkIcon aria-hidden="true" />
            {t("Relationship groups")}
          </Link>
        </div>
      </header>

      <section className="ov-section" aria-label={t("Directory totals")}>
        {overview.error ? (
          <PageState error={overview.error} onRetry={overview.reload} />
        ) : (
          <div className="ov-total-row">
            {stats.map(({ label, value, detail, path, icon: Icon }) => (
              <BorderGlowLink className="ov-total" to={path} key={label}>
                <span className="ov-total-label">
                  <Icon aria-hidden="true" />
                  {t(label)}
                </span>
                <strong className="ov-total-number">
                  {value === undefined ? (
                    <Skeleton style={{ width: 72, height: 30 }} />
                  ) : (
                    formatCount(value)
                  )}
                </strong>
                <span className="ov-total-detail">{t(detail)}</span>
              </BorderGlowLink>
            ))}
          </div>
        )}
      </section>

      <section className="ov-section" aria-labelledby="groups-title">
        <div className="ov-section-head">
          <h2 id="groups-title">{t("Groups to review first")}</h2>
          <Link className="ov-link" to="/clusters">
            {t("All groups")} <ArrowRightIcon aria-hidden="true" />
          </Link>
        </div>
        {groups.loading || groups.error || !groups.data?.count ? (
          <PageState
            loading={groups.loading}
            error={groups.error}
            onRetry={groups.reload}
            empty={!groups.loading && !groups.data?.count}
            emptyTitle={t("No saved relationship groups")}
            emptyMessage={t(
              "Groups appear here when evidence has been collected and explicitly analysed.",
            )}
          />
        ) : (
          <ol className="ov-group-row">
            {groups.data.results.map((group) => (
              <li key={group.uuid}>
                <BorderGlowLink
                  className="ov-group"
                  to={"/clusters/" + group.uuid}
                >
                  <h3 className="ov-group-name">{group.name}</h3>
                  <span className="ov-group-count">
                    {t("{count} companies", { count: group.company_count })}
                  </span>
                  <span className="ov-group-priority">
                    <span>{t("Review priority")}</span>
                    <strong>
                      {group.review_priority === null
                        ? t("Unassessed")
                        : group.review_priority + " / 100"}
                    </strong>
                  </span>
                  <span className="ov-group-bar" aria-hidden="true">
                    <span
                      style={{ width: (group.review_priority ?? 0) + "%" }}
                    />
                  </span>
                </BorderGlowLink>
              </li>
            ))}
          </ol>
        )}
        <p className="ov-note">
          <InfoIcon aria-hidden="true" />
          {t("Connections guide review. They do not establish wrongdoing.")}
        </p>
      </section>

      <div className="ov-columns">
        <section className="ov-panel" aria-labelledby="coverage-title">
          <h2 id="coverage-title">{t("Evidence coverage")}</h2>
          <EvidenceMeter
            label={t("Saved identity records")}
            value={data?.verified_people_count ?? null}
            total={data?.people_count ?? null}
            description={t(
              "Verified records out of all saved identity records, including earlier and unverified entries. The People directory shows verified identities with current roles by default.",
            )}
          />
          <dl className="ov-facts">
            <div>
              <dt>{t("KGD company records")}</dt>
              <dd>
                {data ? formatCount(data.companies_with_kgd_records) : "—"}
              </dd>
              <dd className="ov-fact-note">
                {t(
                  "Saved attempts; successful and failed checks remain separate.",
                )}
              </dd>
            </div>
            <div>
              <dt>{t("Saved contract dates")}</dt>
              <dd>
                {data?.contract_date_from && data.contract_date_to
                  ? formatDate(data.contract_date_from) +
                    " – " +
                    formatDate(data.contract_date_to)
                  : "—"}
              </dd>
            </div>
            <div>
              <dt>{t("Legacy observations")}</dt>
              <dd>{data ? formatCount(data.legacy_observation_count) : "—"}</dd>
              <dd className="ov-fact-note">
                {t("Historical records awaiting source verification")}
              </dd>
            </div>
          </dl>
          <p className="ov-saved">
            {data?.latest_saved_observation_at
              ? t("Last saved {date}", {
                  date: formatDate(data.latest_saved_observation_at),
                })
              : t("No saved observation date")}
          </p>
        </section>

        <section className="ov-panel" aria-labelledby="contracts-title">
          <div className="ov-section-head">
            <h2 id="contracts-title">{t("Latest contracts")}</h2>
            <Link className="ov-link" to="/contracts">
              {t("All contracts")} <ArrowRightIcon aria-hidden="true" />
            </Link>
          </div>
          {contracts.loading || contracts.error || !contracts.data?.count ? (
            <PageState
              loading={contracts.loading}
              error={contracts.error}
              onRetry={contracts.reload}
              empty={!contracts.loading && !contracts.data?.count}
              emptyTitle={t("No contracts saved")}
            />
          ) : (
            <ul className="ov-contracts">
              {contracts.data.results.map((contract) => (
                <li className="ov-contract" key={contract.id}>
                  <FileTextIcon
                    className="ov-contract-icon"
                    aria-hidden="true"
                  />
                  <div className="ov-contract-main">
                    <Link
                      className="ov-contract-supplier"
                      to={"/companies/" + contract.supplier.id}
                    >
                      {contract.supplier.name}
                    </Link>
                    <span className="ov-contract-number">
                      {contract.contract_number}
                    </span>
                    <span className="ov-contract-customer">
                      <span className="sr-only">{t("Customer")}: </span>
                      {contract.customer_name ||
                        contract.customer?.name ||
                        t("Not recorded")}
                    </span>
                  </div>
                  <span className="ov-contract-date">
                    <span className="sr-only">{t("Contract date")}: </span>
                    {formatDate(contract.contract_date)}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>

      <section className="ov-section ov-how" aria-labelledby="how-title">
        <h2 id="how-title">{t("How it works")}</h2>
        <ol className="ov-steps">
          {STEPS.map((step, i) => (
            <li key={step.word}>
              <span className="ov-step-index">{i + 1}</span>
              <strong>{t(step.word)}</strong>
              <span>{t(step.text)}</span>
            </li>
          ))}
        </ol>
      </section>
    </div>
  );
}
