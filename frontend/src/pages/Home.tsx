import {
  ArrowRightIcon,
  ArrowUpRightIcon,
  Building2Icon,
  FileSignatureIcon,
  FileTextIcon,
  InfoIcon,
  NetworkIcon,
  UsersIcon,
} from "lucide-react";
import { translate as t, useI18n } from "../i18n";
import { Link } from "react-router-dom";
import { useEffect, useRef, useState } from "react";
import { motion, useScroll, useSpring } from "motion/react";
import "./Home.css";
import { useApi } from "../lib/api";
import { useSession } from "../components/Session";
import { formatCount, formatDate } from "../lib/utils";
import type { Cluster, Contract, Paginated } from "../lib/types";
import { PageState, Skeleton } from "../components/ui";
import { useMotionPreferences } from "../components/MotionPreferences";
import { EvidenceMeter } from "../components/design/EvidenceMeter";
import { HeroNetwork } from "../components/design/HeroNetwork";
import { BorderGlow } from "../components/design/BorderGlow";
import { BorderGlowLink } from "../components/design/BorderGlowLink";
import { AuroraAtmosphere } from "../components/effects/AuroraAtmosphere";
import { BorderBeam } from "../components/effects/BorderBeam";
import { TechHeading } from "../components/motion/TechHeading";
import { SectionReveal as Reveal } from "../components/motion/SectionReveal";
import CountUp from "../components/motion/CountUp";
import { HERO_SLOT, useHeroStart } from "../components/motion/heroStart";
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
/**
 * Whether an element is within a screen of the viewport. Until then the steps'
 * progress line is not measured, so loading the page never forces a layout
 * for a section far below the fold.
 */
function useNearViewport(target: React.RefObject<HTMLElement | null>) {
  const [near, setNear] = useState(
    () => typeof IntersectionObserver === "undefined",
  );
  useEffect(() => {
    const node = target.current;
    if (near || !node) return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) setNear(true);
      },
      { rootMargin: "100% 0px 100% 0px" },
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, [near, target]);
  return near;
}
/** A thin line on the left that fills as the steps scroll through the viewport. */
function StepsFill({
  target,
  enabled,
}: {
  target: React.RefObject<HTMLElement | null>;
  enabled: boolean;
}) {
  const { scrollYProgress } = useScroll({
    target,
    offset: ["start 75%", "end 45%"],
  });
  const smooth = useSpring(scrollYProgress, {
    stiffness: 140,
    damping: 26,
    restDelta: 0.001,
  });
  return (
    <motion.span
      className="ov-steps-fill"
      style={{ scaleY: enabled ? smooth : scrollYProgress }}
    />
  );
}
/** 03: the path from a source to a review, as four large steps. */
function HowItWorks({ enabled }: { enabled: boolean }) {
  useI18n();
  const [active, setActive] = useState(0);
  const items = useRef<(HTMLLIElement | null)[]>([]);
  const list = useRef<HTMLOListElement>(null);
  const near = useNearViewport(list);
  const heading = t("Four steps from source to {accent}.").replace(
    "{accent}",
    t("review"),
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
          <TechHeading
            as="h2"
            id="how-title"
            className="ov-heading"
            text={heading}
            accent={t("review")}
            enabled={enabled}
          />
        </Reveal>
        <BorderGlow className="ov-card ov-steps-card">
          <span className="ov-steps-track" aria-hidden="true">
            {near ? (
              <StepsFill target={list} enabled={enabled} />
            ) : (
              // Still empty: the steps have not reached the viewport yet.
              <span
                className="ov-steps-fill"
                style={{ transform: "scaleY(0)" }}
              />
            )}
          </span>
          <ol className="ov-steps" ref={list}>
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
        </BorderGlow>
      </div>
    </section>
  );
}
/**
 * A small decorative graph beside a group's priority: a hub (the shared
 * evidence), one node per company (up to seven) and a faint leaf on each
 * company. On hover the spokes stretch, the graph turns slightly and pulses run
 * along the spokes. It repeats the company count shown in text, so it is
 * hidden from assistive technology.
 */
function MiniGraph({ count, seed }: { count: number; seed: number }) {
  const nodes = Math.max(2, Math.min(count, 7));
  // Companies fan out around the hub; two or three form a V rather than a line.
  const step = Math.min((Math.PI * 2) / nodes, 1.7);
  const first = -Math.PI / 2 - (step * (nodes - 1)) / 2 + seed * 0.5;
  const spokes = Array.from({ length: nodes }, (_, i) => {
    const angle = first + i * step;
    const reach = 14 + ((i * 7 + seed * 3) % 4);
    const x = 40 + Math.cos(angle) * reach * 1.55;
    const y = 22 + Math.sin(angle) * reach * 0.95;
    const leaves = [angle - 0.75, angle + 0.75].map((leaf, j) => ({
      x: x + Math.cos(leaf) * (9 + j * 2),
      y: y + Math.sin(leaf) * (6 + j),
    }));
    return { x, y, leaves };
  });
  return (
    <svg
      className="ov-mini-graph"
      viewBox="0 0 80 40"
      aria-hidden="true"
      focusable="false"
    >
      <g className="ov-mini-spin">
        {spokes.map((node, i) => (
          <g
            className="ov-mini-spoke"
            key={i}
            style={{ transitionDelay: i * 30 + "ms" }}
          >
            {node.leaves.map((leaf, j) => (
              <g key={j}>
                <line
                  className="ov-mini-leaf-link"
                  x1={node.x}
                  y1={node.y}
                  x2={leaf.x}
                  y2={leaf.y}
                />
                <circle
                  className="ov-mini-leaf"
                  cx={leaf.x}
                  cy={leaf.y}
                  r="1.3"
                />
              </g>
            ))}
            <line x1="40" y1="22" x2={node.x} y2={node.y} />
            <line
              className="ov-mini-flow"
              x1="40"
              y1="22"
              x2={node.x}
              y2={node.y}
              pathLength={1}
            />
            <circle cx={node.x} cy={node.y} r="2.4" />
          </g>
        ))}
      </g>
      <circle className="ov-mini-hub" cx="40" cy="22" r="3.4" />
    </svg>
  );
}
/** Fade-and-rise on entry; static when motion is off or reduced. */
export default function Home() {
  const { language } = useI18n();
  // Saved records need an account: guests see the introduction only.
  const signedIn = useSession().user.role !== "anonymous";
  const overview = useApi<Overview>(signedIn ? "overview/" : null);
  const groups = useApi<Paginated<Cluster>>(
    signedIn ? "clusters/?page_size=3&ordering=-review_priority" : null,
  );
  const contracts = useApi<Paginated<Contract>>(
    signedIn ? "contracts/?page_size=4&ordering=-contract_date" : null,
  );
  const { enabled } = useMotionPreferences();
  // Phones: the letter effect, the sphere and the counts start one by one
  // after the first paint; the sphere stays still on weak devices until idle.
  const headingStart = useHeroStart(HERO_SLOT.heading);
  const sphereStart = useHeroStart(HERO_SLOT.sphere, { stillOnWeak: true });
  const countStart = useHeroStart(HERO_SLOT.count);
  const data = overview.data;
  const today = new Intl.DateTimeFormat(language === "ru" ? "ru-RU" : "en-GB", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    timeZone: "Asia/Qyzylorda",
  }).format(new Date());
  // The accent word's position follows each language's word order.
  const groupsHeading = t("Groups that deserve a {accent}.").replace(
    "{accent}",
    t("closer look"),
  );
  const recordsHeading = t("What is saved, and what is {accent}.").replace(
    "{accent}",
    t("not yet"),
  );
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
      detail: "Saved evidence networks",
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
      <section className="ov-section ov-hero" aria-labelledby="hero-title">
        <Reveal enabled={enabled} className="ov-label ov-hero-label">
          <span className="ov-index">01</span>
          <span>{t("Overview")}</span>
          <span className="ov-date">{today}</span>
        </Reveal>
        <motion.div
          className="ov-hero-panel"
          initial={enabled ? { opacity: 0, y: 18, scale: 0.985 } : false}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          transition={{ duration: 0.9, ease: [0.22, 1, 0.36, 1] }}
        >
          <AuroraAtmosphere enabled={enabled} />
          <div className="ov-hero-grid" aria-hidden="true" />
          <BorderBeam enabled={enabled} />
          <div className="ov-hero-copy">
            <Reveal enabled={enabled} delay={0.1}>
              <p className="ov-kicker">
                <span className="ov-kicker-line" aria-hidden="true" />
                {t("YOUR PROCUREMENT INTELLIGENCE WORKSPACE")}
              </p>
            </Reveal>
            <TechHeading
              as="h1"
              id="hero-title"
              className="ov-display"
              text={[t("See the connections."), t("Find the context.")]}
              accent={t("context")}
              enabled={enabled}
              start={headingStart}
            />
            <Reveal enabled={enabled} delay={0.35}>
              <p className="ov-lede">
                {t(
                  "Explore the companies, people and records behind Kazakhstan’s public procurement.",
                )}
              </p>
            </Reveal>
            <Reveal enabled={enabled} delay={0.45} className="ov-actions">
              <Link className="ov-cta" to="/clusters">
                {t("Explore relationships")}{" "}
                <ArrowRightIcon aria-hidden="true" />
              </Link>
              <Link className="ov-link" to="/companies">
                {t("Find a company")} <ArrowUpRightIcon aria-hidden="true" />
              </Link>
            </Reveal>
          </div>
          <div className="ov-hero-visual" aria-hidden="true">
            <HeroNetwork enabled={enabled} start={sphereStart} />
          </div>
        </motion.div>
      </section>
      {signedIn && (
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
                  <BorderGlowLink className="ov-total ov-card" to={path}>
                    <span className="ov-total-top">
                      {path === "/clusters" ? (
                        <GroupGlyph size={24} />
                      ) : (
                        <Icon aria-hidden="true" />
                      )}
                      <ArrowUpRightIcon
                        className="ov-total-arrow"
                        aria-hidden="true"
                      />
                    </span>
                    <strong className="ov-total-number">
                      {value === undefined ? (
                        <Skeleton style={{ width: 96, height: 48 }} />
                      ) : (
                        <CountUp
                          value={value}
                          duration={1.6}
                          start={countStart}
                        />
                      )}
                    </strong>
                    <span className="ov-total-label">{t(label)}</span>
                    <span className="ov-total-detail">{t(detail)}</span>
                  </BorderGlowLink>
                </Reveal>
              ))}
            </div>
          )}
        </section>
      )}
      <HowItWorks enabled={enabled} />
      {signedIn && (
        <section
          className="ov-section ov-groups"
          aria-labelledby="groups-title"
        >
          <div className="ov-label">
            <span className="ov-index">04</span>
            <span>{t("Relationship groups")}</span>
          </div>
          <div>
            <div className="ov-head">
              <Reveal enabled={enabled}>
                <TechHeading
                  as="h2"
                  id="groups-title"
                  className="ov-heading"
                  text={groupsHeading}
                  accent={t("closer look")}
                  enabled={enabled}
                />
              </Reveal>
              <Link className="ov-link" to="/clusters">
                {t("View all")} <ArrowRightIcon aria-hidden="true" />
              </Link>
            </div>
            {groups.loading || groups.error || !groups.data?.count ? (
              <div className="ov-state">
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
              </div>
            ) : (
              <ol className="ov-group-row">
                {groups.data.results.map((group, i) => (
                  <li key={group.uuid}>
                    <Reveal enabled={enabled} delay={0.08 * i}>
                      <BorderGlowLink
                        className="ov-group ov-card"
                        to={"/clusters/" + group.uuid}
                      >
                        <span className="ov-group-top">
                          <span className="ov-group-index">0{i + 1}</span>
                          <span className="ov-group-count">
                            <GroupGlyph size={14} />
                            {t("{count} companies", {
                              count: group.company_count,
                            })}
                          </span>
                        </span>
                        <h3 className="ov-group-name">{group.name}</h3>
                        <span className="ov-group-bottom">
                          <span className="ov-group-priority">
                            <span>{t("Review priority")}</span>
                            <strong>
                              {group.review_priority === null
                                ? t("Unassessed")
                                : group.review_priority + " / 100"}
                            </strong>
                          </span>
                          <MiniGraph count={group.company_count} seed={i} />
                          <ArrowUpRightIcon
                            className="ov-group-arrow"
                            aria-hidden="true"
                          />
                        </span>
                        <span className="ov-group-bar" aria-hidden="true">
                          <span
                            style={{
                              width: (group.review_priority ?? 0) + "%",
                            }}
                          />
                        </span>
                      </BorderGlowLink>
                    </Reveal>
                  </li>
                ))}
              </ol>
            )}
            <p className="ov-note">
              <InfoIcon aria-hidden="true" />
              {t("Connections guide review. They do not establish wrongdoing.")}
            </p>
          </div>
        </section>
      )}
      {signedIn && (
        <section
          className="ov-section ov-records"
          aria-labelledby="records-title"
        >
          <div className="ov-label">
            <span className="ov-index">05</span>
            <span>{t("Coverage and contracts")}</span>
          </div>
          <div>
            <Reveal enabled={enabled}>
              <TechHeading
                as="h2"
                id="records-title"
                className="ov-heading"
                text={recordsHeading}
                accent={t("not yet")}
                enabled={enabled}
              />
            </Reveal>
            <div className="ov-columns">
              <Reveal enabled={enabled}>
                <BorderGlow className="ov-column ov-card">
                  <h3 className="ov-subheading">{t("Evidence coverage")}</h3>
                  <p className="ov-column-lede">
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
                  <dl className="ov-facts">
                    <div>
                      <dt>{t("KGD company records")}</dt>
                      <dd>
                        {data
                          ? formatCount(data.companies_with_kgd_records)
                          : "—"}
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
                      <dd className="ov-fact-note">
                        {t(
                          "The earliest and latest contract date among saved contracts.",
                        )}
                      </dd>
                    </div>
                    <div>
                      <dt>{t("Legacy observations")}</dt>
                      <dd>
                        {data
                          ? formatCount(data.legacy_observation_count)
                          : "—"}
                      </dd>
                      <dd className="ov-fact-note">
                        {t("Historical records awaiting source verification")}
                      </dd>
                    </div>
                  </dl>
                  <p className="ov-saved">
                    <span className="ov-pulse" aria-hidden="true" />
                    {data?.latest_saved_observation_at
                      ? t("Last saved {date}", {
                          date: formatDate(data.latest_saved_observation_at),
                        })
                      : t("No saved observation date")}
                  </p>
                </BorderGlow>
              </Reveal>
              <Reveal enabled={enabled} delay={0.1}>
                <BorderGlow className="ov-column ov-card">
                  <div className="ov-column-head">
                    <h3 className="ov-subheading">
                      {t("Latest contract dates")}
                    </h3>
                    <Link className="ov-link" to="/contracts">
                      {t("All contracts")} <ArrowRightIcon aria-hidden="true" />
                    </Link>
                  </div>
                  {contracts.loading ||
                  contracts.error ||
                  !contracts.data?.count ? (
                    <div className="ov-state">
                      <PageState
                        loading={contracts.loading}
                        error={contracts.error}
                        onRetry={contracts.reload}
                        empty={!contracts.loading && !contracts.data?.count}
                        emptyTitle={t("No contracts saved")}
                      />
                    </div>
                  ) : (
                    <ul
                      className="ov-contracts"
                      aria-label={t("Latest contracts")}
                    >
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
                              <span className="ov-visually-hidden">
                                {t("Customer")}:{" "}
                              </span>
                              {contract.customer_name ||
                                contract.customer?.name ||
                                t("Not recorded")}
                            </span>
                          </div>
                          <span className="ov-contract-date">
                            <span className="ov-visually-hidden">
                              {t("Contract date")}:{" "}
                            </span>
                            {formatDate(contract.contract_date)}
                          </span>
                        </li>
                      ))}
                    </ul>
                  )}
                </BorderGlow>
              </Reveal>
            </div>
          </div>
        </section>
      )}
    </div>
  );
}
