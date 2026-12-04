import { translate as t, useI18n } from "../i18n";
import { Link } from "react-router-dom";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { motion } from "motion/react";
import {
  ArrowRightIcon,
  ArrowTopRightIcon,
  CubeIcon,
  FileTextIcon,
  LayersIcon,
  PersonIcon,
  CheckCircledIcon,
  InfoCircledIcon,
} from "@radix-ui/react-icons";
import "./Home.css";
import { useApi } from "../lib/api";
import { formatCount, formatDate } from "../lib/utils";
import type { Cluster, Contract, Paginated } from "../lib/types";
import { Badge, PageState, Skeleton } from "../components/ui";
import { useMotionPreferences } from "../components/MotionPreferences";
import { NetworkField } from "../components/design/NetworkField";
import { BorderGlowLink } from "../components/design/BorderGlowLink";
import { EvidenceMeter } from "../components/design/EvidenceMeter";
import CountUp from "../components/motion/CountUp";
import GroupGlyph from "../components/motion/GroupGlyph";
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
    text: "Rule-based priority and source-linked explanations guide a human check. A connection is not proof of wrongdoing.",
  },
];
/** 03: the path from a source to a review, as four large steps. */
function HowItWorks({ enabled }: { enabled: boolean }) {
  useI18n();
  const [active, setActive] = useState(0);
  const items = useRef<(HTMLLIElement | null)[]>([]);
  const [before, after = ""] = t("Four steps from source to {accent}.").split(
    "{accent}",
  );
  useEffect(() => {
    // The step crossing the middle of the viewport is the active one.
    if (typeof IntersectionObserver === "undefined") return;
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries)
          if (entry.isIntersecting)
            setActive(Number((entry.target as HTMLElement).dataset.step));
      },
      { rootMargin: "-45% 0px -45% 0px" },
    );
    items.current.forEach((item) => item && observer.observe(item));
    return () => observer.disconnect();
  }, []);
  return (
    <section className="ov-section ov-how" aria-labelledby="how-title">
      <div className="ov-label">
        <span className="ov-index">03</span>
        <span>{t("How it works")}</span>
      </div>
      <div>
        <Reveal enabled={enabled}>
          <h2 id="how-title" className="ov-heading">
            {before}
            <em className="ov-accent-word">{t("review")}</em>
            {after}
          </h2>
        </Reveal>
        <ol className="ov-steps">
          {STEPS.map((step, i) => (
            <li
              key={step.word}
              ref={(node) => {
                items.current[i] = node;
              }}
              data-step={i}
              className={"ov-step" + (i === active ? " is-active" : "")}
              onMouseEnter={() => setActive(i)}
            >
              <span className="ov-step-index">0{i + 1}</span>
              <span className="ov-step-word">{t(step.word)}</span>
              <span className="ov-step-text">{t(step.text)}</span>
            </li>
          ))}
        </ol>
      </div>
    </section>
  );
}
/** Fade-and-rise on entry; static when motion is off or reduced. */
function Reveal({
  enabled,
  delay = 0,
  className,
  children,
}: {
  enabled: boolean;
  delay?: number;
  className?: string;
  children: ReactNode;
}) {
  return (
    <motion.div
      className={className}
      initial={enabled ? { opacity: 0, y: 16 } : false}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, amount: 0.2 }}
      transition={{ duration: 0.6, delay, ease: [0.22, 1, 0.36, 1] }}
    >
      {children}
    </motion.div>
  );
}
function GroupMotif({ count }: { count: number }) {
  useI18n();
  return (
    <div className="group-motif" aria-hidden="true">
      <span className="motif-core">
        <GroupGlyph size={20} />
      </span>
      {Array.from({ length: Math.min(count, 5) }, (_, i) => (
        <span className={"motif-node motif-node-" + i} key={i}>
          <CubeIcon />
        </span>
      ))}
      <i />
      <b />
    </div>
  );
}
export default function Home() {
  const { language } = useI18n();
  const overview = useApi<Overview>("overview/");
  const groups = useApi<Paginated<Cluster>>(
    "clusters/?page_size=3&ordering=-review_priority",
  );
  const contracts = useApi<Paginated<Contract>>(
    "contracts/?page_size=4&ordering=-contract_date",
  );
  const { enabled } = useMotionPreferences();
  const data = overview.data;
  const today = new Intl.DateTimeFormat(language === "ru" ? "ru-RU" : "en-GB", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    timeZone: "Asia/Qyzylorda",
  }).format(new Date());
  // One accent word; its position follows each language's word order.
  const [accentBefore, accentAfter = ""] =
    t("Find the {accent}.").split("{accent}");
  const stats = [
    {
      label: "Companies",
      value: data?.checked_company_count,
      detail: "Source-checked profiles",
      path: "/companies",
      icon: CubeIcon,
    },
    {
      label: "Saved contracts",
      value: data?.contract_count,
      detail: "Procurement records",
      path: "/contracts",
      icon: FileTextIcon,
    },
    {
      label: "Relationship groups",
      value: data?.active_group_count,
      detail: "Saved evidence networks",
      path: "/clusters",
      icon: LayersIcon,
    },
    {
      label: "People",
      value: data?.current_verified_people_count,
      detail: "Verified identities with current roles",
      path: "/people",
      icon: PersonIcon,
    },
  ];
  return (
    <div className="overview-page ov">
      <section className="ov-section ov-hero" aria-labelledby="hero-title">
        <div className="ov-hero-light" aria-hidden="true" />
        <div className="ov-hero-visual">
          <NetworkField />
        </div>
        <Reveal enabled={enabled} className="ov-label ov-hero-label">
          <span className="ov-index">01</span>
          <span>{t("Overview")}</span>
          <span className="ov-date">{today}</span>
        </Reveal>
        <div className="ov-hero-copy">
          <Reveal enabled={enabled} delay={0.05}>
            <p className="ov-kicker">
              {t("YOUR PROCUREMENT INTELLIGENCE WORKSPACE")}
            </p>
          </Reveal>
          <Reveal enabled={enabled} delay={0.12}>
            <h1 id="hero-title" className="ov-display">
              <span className="ov-display-line ov-display-light">
                {t("See the connections.")}
              </span>
              <span className="ov-display-line ov-display-strong">
                {accentBefore}
                <em className="ov-accent-word">{t("context")}</em>
                {accentAfter}
              </span>
            </h1>
          </Reveal>
          <Reveal enabled={enabled} delay={0.22}>
            <p className="ov-lede">
              {t(
                "Explore the companies, people and records behind Kazakhstan’s public procurement.",
              )}
            </p>
          </Reveal>
          <Reveal enabled={enabled} delay={0.3} className="ov-actions">
            <Link className="ov-cta" to="/clusters">
              {t("Explore relationships")} <ArrowRightIcon aria-hidden="true" />
            </Link>
            <Link className="ov-link" to="/companies">
              {t("Find a company")} <ArrowTopRightIcon aria-hidden="true" />
            </Link>
          </Reveal>
        </div>
      </section>
      <section
        className="ov-section ov-totals"
        aria-label={t("Directory totals")}
      >
        <div className="ov-label">
          <span className="ov-index">02</span>
          <span>{t("Directory totals")}</span>
        </div>
        {overview.error ? (
          <div className="ov-state">
            <PageState error={overview.error} onRetry={overview.reload} />
          </div>
        ) : (
          <div className="ov-total-row">
            {stats.map(({ label, value, detail, path, icon: Icon }, i) => (
              <Reveal enabled={enabled} delay={0.06 * i} key={label}>
                <Link className="ov-total" to={path}>
                  <span className="ov-total-top">
                    {path === "/clusters" ? (
                      <GroupGlyph size={18} />
                    ) : (
                      <Icon aria-hidden="true" />
                    )}
                    <ArrowTopRightIcon
                      className="ov-total-arrow"
                      aria-hidden="true"
                    />
                  </span>
                  <strong className="ov-total-number">
                    {value === undefined ? (
                      <Skeleton style={{ width: 96, height: 48 }} />
                    ) : (
                      <CountUp value={value} />
                    )}
                  </strong>
                  <span className="ov-total-label">{t(label)}</span>
                  <span className="ov-total-detail">{t(detail)}</span>
                </Link>
              </Reveal>
            ))}
          </div>
        )}
      </section>
      <HowItWorks enabled={enabled} />
      <div className="ov-legacy">
        <div className="overview-body">
          <section className="groups-section">
            <div className="section-head">
              <div>
                <span className="eyebrow">{t("THE BIGGER PICTURE")}</span>
                <h2>{t("Relationship groups")}</h2>
              </div>
              <Link className="text-link" to="/clusters">
                {t("View all")} <ArrowRightIcon aria-hidden="true" />
              </Link>
            </div>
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
            {groups.data?.results.length ? (
              <div className="home-group-grid">
                {groups.data.results.map((group, i) => (
                  <BorderGlowLink
                    to={"/clusters/" + group.uuid}
                    className={"home-group-card panel group-tone-" + i}
                    key={group.uuid}
                  >
                    <div className="group-card-head">
                      <span className="mono">
                        {t("NETWORK / 0")}
                        {i + 1}
                      </span>
                      <Badge tone="blue">
                        {t("{count} companies", { count: group.company_count })}
                      </Badge>
                    </div>
                    <GroupMotif count={group.company_count} />
                    <h3>{group.name}</h3>
                    <div className="group-card-bottom">
                      <span>
                        <span className="muted">{t("Review priority")}</span>
                        <strong>
                          {group.review_priority === null
                            ? t("Unassessed")
                            : group.review_priority + " / 100"}
                        </strong>
                      </span>
                      <span className="group-open">
                        <ArrowTopRightIcon aria-hidden="true" />
                      </span>
                    </div>
                  </BorderGlowLink>
                ))}
              </div>
            ) : null}
            <div className="section-note">
              <InfoCircledIcon aria-hidden="true" />
              {t("Connections guide review. They do not establish wrongdoing.")}
            </div>
          </section>
          <section
            className="coverage-card panel"
            aria-labelledby="coverage-title"
          >
            <div className="coverage-top">
              <span className="stat-icon">
                <CheckCircledIcon aria-hidden="true" />
              </span>
              <Badge>{t("Saved dataset")}</Badge>
            </div>
            <h2 id="coverage-title">{t("Evidence coverage")}</h2>
            <p className="muted">
              {t(
                "A clear view of what is recorded and what still needs checking.",
              )}
            </p>
            <EvidenceMeter
              label={t("Saved identity records")}
              value={data?.verified_people_count ?? null}
              total={data?.people_count ?? null}
              description={t(
                "Verified records out of all saved identity records, including earlier and unverified entries. The People directory shows verified identities with current roles by default.",
              )}
            />
            <div className="coverage-item">
              <div>
                <span>{t("KGD company records")}</span>
                <strong>
                  {data ? formatCount(data.companies_with_kgd_records) : "—"}
                </strong>
              </div>
              <small>
                {t(
                  "Saved attempts; successful and failed checks remain separate.",
                )}
              </small>
            </div>
            <div className="coverage-item">
              <div>
                <span>{t("Legacy observations")}</span>
                <strong>
                  {data ? formatCount(data.legacy_observation_count) : "—"}
                </strong>
              </div>
              <small>
                {t("Historical records awaiting source verification")}
              </small>
            </div>
            <div className="coverage-footer">
              <span className="orbit-dot" />{" "}
              {data?.latest_saved_observation_at
                ? t("Last saved {date}", {
                    date: formatDate(data.latest_saved_observation_at),
                  })
                : t("No saved observation date")}
            </div>
          </section>
        </div>
        <section className="recent-records panel">
          <div className="section-head">
            <div>
              <span className="eyebrow">{t("FROM THE SAVED REGISTRY")}</span>
              <h2>{t("Latest contract dates")}</h2>
            </div>
            <Link className="text-link" to="/contracts">
              {t("All contracts")} <ArrowRightIcon aria-hidden="true" />
            </Link>
          </div>
          <PageState
            loading={contracts.loading}
            error={contracts.error}
            onRetry={contracts.reload}
            empty={!contracts.loading && !contracts.data?.count}
            emptyTitle={t("No contracts saved")}
          />
          {contracts.data?.results.length ? (
            <div
              className="table-scroll home-contract-desktop"
              tabIndex={0}
              role="region"
              aria-label={t("Latest contracts")}
            >
              <table className="data-table home-contract-table">
                <thead>
                  <tr>
                    <th>{t("Contract / supplier")}</th>
                    <th>{t("Customer")}</th>
                    <th>{t("Date")}</th>
                    <th aria-label={t("Open company")} />
                  </tr>
                </thead>
                <tbody>
                  {contracts.data.results.map((contract) => (
                    <tr key={contract.id}>
                      <td>
                        <Link to={"/companies/" + contract.supplier.id}>
                          <span className="record-icon">
                            <FileTextIcon aria-hidden="true" />
                          </span>
                          <span>
                            <strong>{contract.supplier.name}</strong>
                            <small className="mono">
                              {contract.contract_number}
                            </small>
                          </span>
                        </Link>
                      </td>
                      <td>
                        {contract.customer_name ||
                          contract.customer?.name ||
                          t("Not recorded")}
                      </td>
                      <td className="nowrap mono">
                        {formatDate(contract.contract_date)}
                      </td>
                      <td>
                        <Link
                          className="icon-button"
                          aria-label={t("Open {name}", {
                            name: contract.supplier.name,
                          })}
                          to={"/companies/" + contract.supplier.id}
                        >
                          <ArrowTopRightIcon />
                        </Link>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : null}
          {contracts.data?.results.length ? (
            <div
              className="home-contract-mobile"
              aria-label={t("Latest contracts")}
            >
              {contracts.data.results.map((contract) => (
                <article className="mobile-contract" key={contract.id}>
                  <div className="mobile-contract-supplier">
                    <span className="record-icon">
                      <FileTextIcon aria-hidden="true" />
                    </span>
                    <div>
                      <Link to={"/companies/" + contract.supplier.id}>
                        {contract.supplier.name}
                      </Link>
                      <small className="mono">{contract.contract_number}</small>
                    </div>
                  </div>
                  <dl>
                    <div>
                      <dt>{t("Customer")}</dt>
                      <dd>
                        {contract.customer_name ||
                          contract.customer?.name ||
                          t("Not recorded")}
                      </dd>
                    </div>
                    <div>
                      <dt>{t("Contract date")}</dt>
                      <dd>{formatDate(contract.contract_date)}</dd>
                    </div>
                  </dl>
                  <Link
                    className="mobile-contract-open"
                    to={"/companies/" + contract.supplier.id}
                  >
                    {t("Open supplier")}{" "}
                    <ArrowTopRightIcon aria-hidden="true" />
                  </Link>
                </article>
              ))}
            </div>
          ) : null}
        </section>
      </div>
    </div>
  );
}
