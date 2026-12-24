import { useMemo, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import {
  ArrowRightIcon,
  InfoIcon,
  SearchIcon,
  ShieldCheckIcon,
} from "lucide-react";
import { translate as t, useI18n } from "../i18n";
import { Segmented } from "../components/controls/Segmented";
import { Deepo } from "../components/deepo/Deepo";
import {
  PanelMark,
  RecordPanel,
  useRecordPanel,
} from "../components/design/RecordPanel";
import { EvidenceMeter } from "../components/design/EvidenceMeter";
import { LiveGraph } from "../components/livegraph/LiveGraph";
import { mapScene } from "../components/livegraph/mapScene";
import type { NodeKind } from "../components/livegraph/engine";
import CountUp from "../components/motion/CountUp";
import { useSession } from "../components/Session";
import { useCommandSearch } from "../components/shell/Shell";
import { PageState, Skeleton } from "../components/ui";
import { useApi } from "../lib/api";
import { clusterCompanyTitle } from "../lib/clusterDirectory";
import { cleanName, companyNameParts, monogram } from "../lib/names";
import type {
  Cluster,
  ClusterConnectionType,
  Contract,
  Paginated,
} from "../lib/types";
import {
  formatCompactMoney,
  formatCount,
  formatDate,
  formatMoney,
} from "../lib/utils";
import { MonthBars, type ContractMonth } from "./home/MonthBars";
import { ContractPanel } from "./RecordPanels";
import "./home/home.css";

interface Overview {
  company_count: number;
  checked_company_count: number;
  contract_count: number;
  people_count: number;
  current_verified_people_count: number;
  verified_people_count: number;
  active_group_count: number;
  contract_date_from: string | null;
  contract_date_to: string | null;
  latest_saved_observation_at: string | null;
  legacy_observation_count: number;
  companies_with_kgd_records: number;
}

/** More groups than this turn the map into dust; the rest stay in the list. */
const MAP_GROUPS = 24;
const FIRST_GROUPS = 5;
const EVIDENCE: Record<ClusterConnectionType, NodeKind> = {
  director: "person",
  owner: "person",
  mixed_roles: "person",
  address: "address",
  phone: "phone",
  email: "email",
};

function evidenceOf(group: Cluster): NodeKind[] {
  const { primary_reason: first, reasons = [] } = group.directory ?? {};
  const kinds = [first, ...reasons].flatMap((reason) =>
    reason ? [EVIDENCE[reason.type]] : [],
  );
  const known = [...new Set(kinds)];
  return known.length ? known.slice(0, 3) : ["address"];
}

function GroupsMap({ groups, total }: { groups: Cluster[]; total: number }) {
  const { language } = useI18n();
  const navigate = useNavigate();
  const scene = useMemo(() => {
    const shown = groups.slice(0, MAP_GROUPS);
    return mapScene(
      shown.map((group) => {
        const first = group.directory?.companies[0]?.name;
        const name = first ? companyNameParts(first).display : group.name;
        const more = group.company_count - 1;
        const evidence = evidenceOf(group);
        return {
          id: group.uuid,
          name: more > 1 ? `${name} +${more}` : name,
          detail:
            group.review_priority === null
              ? name
              : t("{name}, {score} of 100", {
                  name,
                  score: group.review_priority,
                }),
          companies: group.company_count,
          evidence,
          strong: evidence[0] === "person",
          priority: group.review_priority ?? 0,
        };
      }),
      shown.map(({ uuid }) => uuid).join(),
    );
    // The captions follow the interface language.
  }, [groups, language]);
  return (
    <>
      <div className="home-map">
        <LiveGraph
          scene={scene}
          label={t("Map of relationship groups: companies and what links them")}
          onPick={(pick) => pick && navigate("/clusters/" + pick.group)}
        />
      </div>
      {total > MAP_GROUPS && (
        <p className="home-more">
          {t("{shown} of {total} groups are on the map", {
            shown: MAP_GROUPS,
            total: formatCount(total),
          })}
        </p>
      )}
    </>
  );
}

function FirstGroups({ groups }: { groups: Cluster[] }) {
  return (
    <ol className="home-first">
      {groups.slice(0, FIRST_GROUPS).map((group) => {
        const first = group.directory?.companies[0]?.name;
        // Almost every name starts with the same legal form; it says little here.
        const short = first && companyNameParts(first).display;
        const others = group.company_count - 1;
        const name = !short
          ? clusterCompanyTitle(group)
          : others > 0
            ? t("{name} and {count} more", {
                name: short,
                count: formatCount(others),
              })
            : short;
        return (
          <li key={group.uuid}>
            <Link to={"/clusters/" + group.uuid}>
              <span className="home-initials" aria-hidden="true">
                {monogram(short || name)}
              </span>
              <span className="home-first-name">
                <strong>{name}</strong>
                <span>
                  {(group.directory?.reasons ?? [])
                    .slice(0, 2)
                    .map(({ label }) => t(label))
                    .join(", ") || t("Relationship group")}
                </span>
              </span>
              <span className="home-score">
                {group.review_priority === null ? (
                  t("Unassessed")
                ) : (
                  <>
                    <strong>{group.review_priority}</strong> / 100
                  </>
                )}
              </span>
            </Link>
          </li>
        );
      })}
    </ol>
  );
}

function LatestContracts() {
  const contracts = useApi<Paginated<Contract>>(
    "contracts/?page_size=5&ordering=-contract_date",
  );
  const { data, loading, error, reload } = contracts;
  const rows = data?.results ?? [];
  const panel = useRecordPanel(
    rows.map((contract) => contract.id),
    "",
  );
  return (
    <section className="home-card" aria-labelledby="home-contracts">
      <header>
        <h2 id="home-contracts">{t("Latest contracts")}</h2>
        <Link to="/contracts" className="home-link">
          {t("All contracts")} <ArrowRightIcon aria-hidden="true" />
        </Link>
      </header>
      {!data?.count ? (
        <PageState
          loading={loading}
          error={error}
          onRetry={reload}
          empty={!loading}
          emptyTitle={t("No contracts saved")}
        />
      ) : (
        <ul className="home-contracts">
          {rows.map((contract) => (
            <li
              key={contract.id}
              data-open={panel.id === contract.id || undefined}
            >
              <button
                type="button"
                data-record={contract.id}
                onClick={() => panel.toggle(contract.id)}
              >
                <span className="home-contract-who">
                  <strong>{cleanName(contract.supplier.name)}</strong>
                  <span>
                    {contract.customer_name ||
                      contract.customer?.name ||
                      t("Customer not recorded")}
                  </span>
                </span>
                <span className="home-contract-number">
                  {contract.contract_number}
                </span>
                <span title={formatMoney(contract.amount)}>
                  {formatCompactMoney(contract.amount)} ₸
                </span>
                <time dateTime={contract.contract_date ?? undefined}>
                  {formatDate(contract.contract_date)}
                </time>
                <PanelMark />
              </button>
            </li>
          ))}
        </ul>
      )}
      <RecordPanel state={panel} label={t("Contract record")}>
        {panel.id !== null && (
          <ContractPanel
            id={panel.id}
            row={rows.find((contract) => contract.id === panel.id)}
          />
        )}
      </RecordPanel>
    </section>
  );
}

function Coverage({ data }: { data: Overview | null }) {
  const facts = [
    {
      name: t("KGD company records"),
      value: data ? formatCount(data.companies_with_kgd_records) : "—",
      note: t("Saved attempts; successful and failed checks remain separate."),
    },
    {
      name: t("Saved contract dates"),
      value:
        data?.contract_date_from && data.contract_date_to
          ? formatDate(data.contract_date_from) +
            " – " +
            formatDate(data.contract_date_to)
          : "—",
      note: t("The earliest and latest contract date among saved contracts."),
    },
    {
      name: t("Legacy observations"),
      value: data ? formatCount(data.legacy_observation_count) : "—",
      note: t("Historical records awaiting source verification"),
    },
  ];
  return (
    <div className="home-coverage">
      <section className="home-card" aria-labelledby="home-coverage">
        <header>
          <div>
            <h2 id="home-coverage">{t("Evidence coverage")}</h2>
            <p>
              {t(
                "A clear view of what is recorded and what still needs checking.",
              )}
            </p>
          </div>
        </header>
        <div className="home-meters">
          <EvidenceMeter
            label={t("Source-checked profiles")}
            value={data?.checked_company_count ?? null}
            total={data?.company_count ?? null}
            description={t(
              "Companies whose name and BIN a source has confirmed, out of all saved companies.",
            )}
          />
          <EvidenceMeter
            label={t("Saved identity records")}
            value={data?.verified_people_count ?? null}
            total={data?.people_count ?? null}
            description={t(
              "Verified records out of all saved identity records, including earlier and unverified entries. The People directory shows verified identities with current roles by default.",
            )}
          />
        </div>
      </section>
      <section className="home-card" aria-labelledby="home-facts">
        <header>
          <h2 id="home-facts">{t("What is saved")}</h2>
        </header>
        <dl className="home-facts">
          {facts.map(({ name, value, note }) => (
            <div key={name}>
              <dt>{name}</dt>
              <dd>{value}</dd>
              <dd>{note}</dd>
            </div>
          ))}
        </dl>
        <p className="home-saved">
          <ShieldCheckIcon aria-hidden="true" />
          {data?.latest_saved_observation_at
            ? t("Last saved {date}", {
                date: formatDate(data.latest_saved_observation_at),
              })
            : t("No saved observation date")}
        </p>
      </section>
    </div>
  );
}

/** The first page after signing in: totals, the map of groups, what to open. */
export default function Home() {
  useI18n();
  const search = useCommandSearch();
  const signedIn = useSession().user.role !== "anonymous";
  const [tab, setTab] = useState<"summary" | "coverage">("summary");
  const [chart, setChart] = useState<"map" | "months">("map");
  const overview = useApi<Overview>(signedIn ? "overview/" : null);
  const groups = useApi<Paginated<Cluster>>(
    signedIn
      ? `clusters/?page_size=${MAP_GROUPS}&ordering=-review_priority`
      : null,
  );
  const months = useApi<{ results: ContractMonth[] }>(
    signedIn && chart === "months" ? "overview/contract-months/" : null,
  );
  const { data } = overview;
  const totals = [
    {
      name: "Companies",
      value: data?.checked_company_count,
      detail: "Source-checked profiles",
      to: "/companies",
    },
    {
      name: "Contracts",
      value: data?.contract_count,
      detail: "Amendments do not count again",
      to: "/contracts",
    },
    {
      name: "Relationship groups",
      value: data?.active_group_count,
      detail: "With a graph and an explanation",
      to: "/clusters",
    },
    {
      name: "People",
      value: data?.current_verified_people_count,
      detail: "Verified identities with current roles",
      to: "/people",
    },
  ];
  const list = groups.data?.results ?? [];
  const groupsState = (
    <PageState
      loading={groups.loading}
      error={groups.error}
      onRetry={groups.reload}
      empty={!groups.loading}
      emptyTitle={t("No saved relationship groups")}
      emptyMessage={t(
        "Groups appear here when evidence has been collected and explicitly analysed.",
      )}
    />
  );
  return (
    <div className="ui home">
      <div className="home-top">
        <h1>{t("Overview")}</h1>
        <button type="button" className="ui-button" onClick={search}>
          <SearchIcon aria-hidden="true" />
          {t("Check a company")}
        </button>
      </div>
      <Segmented
        label={t("Overview")}
        value={tab}
        onChange={setTab}
        options={[
          { value: "summary", label: t("Summary") },
          { value: "coverage", label: t("Data coverage") },
        ]}
      />
      {tab === "coverage" ? (
        overview.error ? (
          <PageState error={overview.error} onRetry={overview.reload} />
        ) : (
          <Coverage data={data} />
        )
      ) : (
        <div className="home-summary">
          <section aria-label={t("Directory totals")}>
            {overview.error ? (
              <PageState error={overview.error} onRetry={overview.reload} />
            ) : (
              <div className="home-totals">
                {totals.map(({ name, value, detail, to }) => (
                  <Link key={name} to={to}>
                    <span className="home-total-name">
                      {t(name)}
                      <ArrowRightIcon aria-hidden="true" />
                    </span>
                    <strong>
                      {value === undefined ? (
                        <Skeleton style={{ width: 96, height: 40 }} />
                      ) : (
                        <CountUp value={value} />
                      )}
                    </strong>
                    <span>{t(detail)}</span>
                  </Link>
                ))}
              </div>
            )}
          </section>
          <div className="home-split">
            <section className="home-card" aria-labelledby="home-chart">
              <header>
                <div>
                  <h2 id="home-chart">
                    {chart === "map"
                      ? t("Map of links")
                      : t("Contracts by month")}
                  </h2>
                  <p>
                    {chart === "map"
                      ? t("Click a group to open it")
                      : t("The last twelve months with saved contracts")}
                  </p>
                </div>
                <Segmented
                  label={t("Chart")}
                  value={chart}
                  onChange={setChart}
                  options={[
                    { value: "map", label: t("Map") },
                    { value: "months", label: t("By month") },
                  ]}
                />
              </header>
              {chart === "months" ? (
                months.data?.results.length ? (
                  <MonthBars months={months.data.results} />
                ) : (
                  <PageState
                    loading={months.loading}
                    error={months.error}
                    onRetry={months.reload}
                    empty={!months.loading}
                    emptyTitle={t("No contracts saved")}
                  />
                )
              ) : list.length ? (
                <GroupsMap groups={list} total={groups.data!.count} />
              ) : (
                groupsState
              )}
            </section>
            <section className="home-card" aria-labelledby="home-first">
              <header>
                <div>
                  <h2 id="home-first">{t("Where to start")}</h2>
                  <p>{t("Groups with the highest priority")}</p>
                </div>
              </header>
              {list.length ? <FirstGroups groups={list} /> : groupsState}
              <footer>
                <p>
                  <InfoIcon aria-hidden="true" />
                  {t(
                    "Connections guide review. They do not establish wrongdoing.",
                  )}
                </p>
                <Link to="/clusters" className="home-link">
                  {t("All groups")} <ArrowRightIcon aria-hidden="true" />
                </Link>
              </footer>
            </section>
          </div>
          {signedIn && <LatestContracts />}
        </div>
      )}
      {data && !data.company_count && (
        <div className="home-empty">
          <span>
            <Deepo act="search" />
          </span>
          <p>
            {t("Nothing is saved yet. Companies appear after a collection.")}
          </p>
        </div>
      )}
    </div>
  );
}
