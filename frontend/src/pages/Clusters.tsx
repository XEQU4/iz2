import { useI18n, translate } from "../i18n";
import { useEffect, useState, type PointerEvent } from "react";
import { AnimatePresence, motion } from "motion/react";
import { useSearchParams } from "react-router-dom";
import { TechHeading } from "../components/motion/TechHeading";
import CountUp from "../components/motion/CountUp";
import { GroupMiniGraph } from "../components/design/GroupMiniGraph";
import { SpotlightSurface } from "../components/design/SpotlightSurface";
import { Dropdown } from "../components/forms/Dropdown";
import { SearchField } from "../components/forms/SearchField";
import { useMotionPreferences } from "../components/MotionPreferences";
import { BorderGlowLink } from "../components/design/BorderGlowLink";
import {
  ArrowRightIcon,
  MixerHorizontalIcon,
  Cross2Icon,
  ClockIcon,
  CheckCircledIcon,
  CrossCircledIcon,
  MinusCircledIcon,
  QuestionMarkCircledIcon,
  InfoCircledIcon,
} from "@radix-ui/react-icons";
import { queryPath, useApi } from "../lib/api";
import { clusterCompanyTitle } from "../lib/clusterDirectory";
import type { Cluster, Paginated, ClusterConnectionType } from "../lib/types";
import { formatDate, formatCount } from "../lib/utils";
import { Badge, PageState, Pagination } from "../components/ui";
import "./Clusters.css";

const relationships: Record<ClusterConnectionType, string> = {
  director: "Shared director",
  owner: "Shared owner",
  address: "Shared address",
  phone: "Shared phone",
  email: "Shared email",
  mixed_roles: "Shared person across roles",
};
const coverages = {
  no_checks: "No usable checks",
  partial: "Some with usable checks",
  checked: "All with usable checks",
  not_assessed: "Not assessed",
};
const orderings = {
  "-review_priority": "Highest review priority",
  name: "Saved group name",
  "-created_at": "Newest groups",
  created_at: "Oldest groups",
};

function ConnectionSummary({ cluster }: { cluster: Cluster }) {
  useI18n();
  const directory = cluster.directory;
  const reason = directory?.primary_reason;
  if (!reason) {
    return (
      <p className="group-card-reason">
        {" "}
        {translate("Open the saved graph to inspect its connections.")}{" "}
      </p>
    );
  }
  const count = formatCount(reason.company_count);
  const detail: Record<ClusterConnectionType, string> = {
    director: "{count} company records have shared director connections.",
    owner: "{count} company records have shared owner connections.",
    address: "{count} company records have shared address connections.",
    phone: "{count} company records have shared phone connections.",
    email: "{count} company records have shared email connections.",
    mixed_roles:
      "{count} company records connect through verified people in different roles.",
  };
  return (
    <p className="group-card-reason">
      {translate(detail[reason.type], { count })}
    </p>
  );
}

const RELATIONSHIP_TONE: Record<ClusterConnectionType, string> = {
  director: "director",
  owner: "owner",
  address: "address",
  phone: "phone",
  email: "email",
  mixed_roles: "owner",
};

/** The pointer position for the card's soft spotlight (decorative only). */
function followPointer(event: PointerEvent<HTMLDivElement>) {
  if (event.pointerType === "touch") return;
  const box = event.currentTarget.getBoundingClientRect();
  event.currentTarget.style.setProperty(
    "--gd-spot-x",
    `${event.clientX - box.left}px`,
  );
  event.currentTarget.style.setProperty(
    "--gd-spot-y",
    `${event.clientY - box.top}px`,
  );
}

function GroupCard({
  cluster,
  directorySearch,
  index,
}: {
  cluster: Cluster;
  directorySearch: string;
  index: number;
}) {
  useI18n();
  const directory = cluster.directory;
  const status = directory?.analysis_status ?? "not_calculated";
  const score = directory?.review_priority ?? null;
  const coverage = directory?.coverage;
  const checked = coverage?.checked;
  const coverageKnown =
    coverage && coverage.status !== "not_assessed" && checked !== null;
  const evidenceDate = cluster.current_snapshot?.as_of;
  // The primary reason is always shown, even when older data omits it from
  // the list of reasons.
  const reasons = [
    ...(directory?.reasons ?? []),
    ...(directory?.primary_reason &&
    !directory.reasons.some(
      (reason) => reason.type === directory.primary_reason?.type,
    )
      ? [directory.primary_reason]
      : []),
  ];
  // The title already names up to two companies; chips add value beyond that.
  const showCompanies =
    !directory?.companies.length || cluster.company_count > 2;
  const kgdState = !coverageKnown
    ? "unknown"
    : coverage.status === "checked"
      ? "checked"
      : checked === 0
        ? "none"
        : "partial";
  const KgdIcon = {
    checked: CheckCircledIcon,
    partial: MinusCircledIcon,
    none: CrossCircledIcon,
    unknown: QuestionMarkCircledIcon,
  }[kgdState];
  return (
    <BorderGlowLink
      className="panel group-directory-card gd-mini-graph-host"
      to={`/clusters/${cluster.uuid}`}
      state={{ directorySearch }}
    >
      <div className="gd-card-body" onPointerMove={followPointer}>
        <span className="gd-card-spot" aria-hidden="true" />
        <div className="group-card-top">
          <span className="gd-card-index" aria-hidden="true">
            {String(index + 1).padStart(2, "0")}
          </span>
          {reasons.length > 0 && (
            <div
              className="group-card-reasons"
              aria-label={translate("Recorded relationship types")}
            >
              {reasons.map((reason) => (
                <span
                  key={reason.type}
                  className={`gd-type tone-${RELATIONSHIP_TONE[reason.type] ?? "other"}`}
                >
                  <i aria-hidden="true" />
                  {translate(relationships[reason.type] ?? reason.label)}
                </span>
              ))}
            </div>
          )}
          {(status === "stale" || !cluster.is_active) && (
            <div className="group-card-state">
              {status === "stale" && (
                <span className="group-card-stale">
                  <ClockIcon aria-hidden="true" />{" "}
                  {translate("Earlier analysis")}{" "}
                </span>
              )}
              {!cluster.is_active && (
                <Badge tone="neutral">{translate("Archived group")}</Badge>
              )}
            </div>
          )}
        </div>
        <div className="gd-card-main">
          <div className="gd-card-copy">
            <div className="group-card-heading">
              <h2>{clusterCompanyTitle(cluster)}</h2>
              {!reasons.length && <ConnectionSummary cluster={cluster} />}
            </div>
            {showCompanies && (
              <div className="group-card-companies">
                <span className="group-card-kicker">
                  {translate("Companies in this graph")}
                </span>
                {directory?.companies.length ? (
                  <ul>
                    {directory.companies.map((company) => (
                      <li key={company.id}>
                        <span
                          aria-hidden="true"
                          className="group-company-dot"
                        />
                        <span>
                          {company.name || `${translate("BIN")} ${company.bin}`}
                        </span>
                      </li>
                    ))}
                    {directory.additional_companies > 0 && (
                      <li className="group-company-more">
                        {translate(
                          directory.additional_companies === 1
                            ? "+ {count} more company"
                            : "+ {count} more companies",
                          {
                            count: formatCount(directory.additional_companies),
                          },
                        )}
                      </li>
                    )}
                  </ul>
                ) : (
                  <p className="group-card-unavailable">
                    {translate(
                      cluster.company_count === 1
                        ? "{count} company · Names available in the saved graph"
                        : "{count} companies · Names available in the saved graph",
                      { count: formatCount(cluster.company_count) },
                    )}
                  </p>
                )}
              </div>
            )}
          </div>
          <GroupMiniGraph
            uuid={cluster.uuid}
            directory={directory}
            companyCount={cluster.company_count}
            hasSnapshot={Boolean(cluster.current_snapshot)}
          />
        </div>
        <div className="group-card-metrics">
          <div className="group-card-priority">
            <span className="group-card-metric-label">
              {translate("Review priority")}
            </span>
            <strong
              className={
                score === null ? "group-card-missing" : "group-card-number"
              }
            >
              {score === null ? (
                translate("Not calculated")
              ) : (
                <>
                  {score}
                  <small>/100</small>
                </>
              )}
            </strong>
            {score !== null && (
              <span className="group-card-priority-track" aria-hidden="true">
                <span
                  style={{ width: `${Math.max(0, Math.min(100, score))}%` }}
                />
              </span>
            )}
            <span className="group-card-metric-note">
              {status === "stale"
                ? translate("No score for this saved graph")
                : score === null
                  ? translate("No score for this graph")
                  : translate("Points for manual review")}
            </span>
          </div>
          <div className="group-card-coverage">
            <span className="group-card-metric-label">
              {translate("KGD arrears checks")}
            </span>
            <span className={`gd-kgd gd-kgd--${kgdState}`}>
              <KgdIcon aria-hidden="true" />
              <strong>
                {coverageKnown
                  ? coverage.status === "checked"
                    ? translate("Usable checks at this date")
                    : checked === 0
                      ? translate("No usable checks at this date")
                      : translate("Some companies lack a usable check")
                  : translate("Not assessed")}
              </strong>
            </span>
            <span className="group-card-metric-note">
              {coverageKnown
                ? translate("Checked companies: {checked} of {total}", {
                    checked: formatCount(checked),
                    total: formatCount(coverage.total),
                  })
                : translate("No saved coverage available")}
            </span>
            {coverageKnown && (
              <span className="group-card-coverage-date">
                {translate("At analysis date · {date}", {
                  date: formatDate(coverage.as_of),
                })}
              </span>
            )}
          </div>
        </div>
        <div className="group-card-footer">
          <div>
            <span>
              {cluster.current_snapshot
                ? translate("Graph v{version}", {
                    version: cluster.current_snapshot.version,
                  })
                : translate("No saved graph")}
            </span>
            <span>
              {evidenceDate
                ? translate("Evidence · {date}", {
                    date: formatDate(evidenceDate),
                  })
                : translate("Evidence date not recorded")}
            </span>
          </div>
          <span className="group-card-open">
            {" "}
            {translate("Explore")} <ArrowRightIcon aria-hidden="true" />
          </span>
        </div>
      </div>
    </BorderGlowLink>
  );
}

export function Clusters() {
  useI18n();
  const { enabled } = useMotionPreferences();
  // Cards rise in turn as they scroll into view, where the browser can tell.
  const reveal = enabled && typeof IntersectionObserver !== "undefined";
  const [params, setParams] = useSearchParams();
  const search = params.get("search") ?? "";
  const [draft, setDraft] = useState(search);
  const rawPage = Number(params.get("page"));
  const page = Number.isInteger(rawPage) && rawPage > 0 ? rawPage : 1;
  const ordering = params.get("ordering") ?? "-review_priority";
  const active = params.get("active") ?? "true";
  const minimum = params.get("minimum_review_priority") ?? "";
  const relationship = params.get("relationship") ?? "";
  const coverage = params.get("coverage") ?? "";
  const records = useApi<Paginated<Cluster>>(
    queryPath("clusters/", {
      page,
      page_size: 12,
      search: search.trim(),
      ordering,
      active,
      minimum_review_priority: minimum,
      relationship,
      coverage,
    }),
  );
  useEffect(() => {
    setDraft(search);
  }, [search]);
  const update = (values: Record<string, string | number>) => {
    const next = new URLSearchParams(params);
    Object.entries(values).forEach(([key, value]) =>
      value === "" || (value === 1 && key === "page")
        ? next.delete(key)
        : next.set(key, String(value)),
    );
    setParams(next);
  };
  const reset = () => {
    setDraft("");
    setParams(new URLSearchParams());
  };
  const filters = [
    ...(search
      ? [
          {
            key: "search",
            label: translate("Search: {query}", { query: search }),
            reset: "",
          },
        ]
      : []),
    ...(relationship
      ? [
          {
            key: "relationship",
            label: translate(
              relationships[relationship as ClusterConnectionType] ??
                relationship,
            ),
            reset: "",
          },
        ]
      : []),
    ...(coverage
      ? [
          {
            key: "coverage",
            label: translate("KGD: {coverage}", {
              coverage: translate(
                coverages[coverage as keyof typeof coverages] ?? coverage,
              ),
            }),
            reset: "",
          },
        ]
      : []),
    ...(minimum
      ? [
          {
            key: "minimum_review_priority",
            label: translate("Priority: {minimum}+", { minimum }),
            reset: "",
          },
        ]
      : []),
    ...(active !== "true"
      ? [
          {
            key: "active",
            label: translate("Archived groups"),
            reset: "",
          },
        ]
      : []),
    ...(ordering !== "-review_priority"
      ? [
          {
            key: "ordering",
            label: translate("Sort: {ordering}", {
              ordering: translate(
                orderings[ordering as keyof typeof orderings] ?? ordering,
              ),
            }),
            reset: "",
          },
        ]
      : []),
  ];
  const hasFilters = filters.length > 0;
  const empty =
    !records.loading && !records.error && records.data?.results.length === 0;
  return (
    <div className="clusters-page group-directory">
      <header className="gd-head">
        <p className="gd-kicker">
          <span className="gd-kicker-line" aria-hidden="true" />
          {translate("Relationship intelligence")}
        </p>
        <TechHeading
          as="h1"
          className="gd-display"
          text={translate("Follow the connection.")}
          accent={translate("connection")}
          enabled={enabled}
        />
        <p className="gd-lede">
          {translate(
            "See why companies are grouped, what deserves a closer look and which checks are still missing.",
          )}
        </p>
      </header>
      <section
        className="gd-section gd-section--tools"
        aria-labelledby="gd-filters-label"
      >
        <div className="gd-label" id="gd-filters-label">
          <span className="gd-index">01</span>
          {translate("Search and filters")}
        </div>
        <SpotlightSurface
          className="panel group-directory-tools"
          aria-label={translate("Filter relationship groups")}
          role="region"
        >
          <SearchField
            id="group-directory-search"
            className="group-directory-search"
            label={translate("Search groups by company, BIN or connection")}
            value={draft}
            onChange={setDraft}
            onSubmit={(value) => {
              setDraft(value.trim());
              update({ search: value.trim(), page: 1 });
            }}
            placeholder={translate("Company name, BIN or connection")}
            buttonLabel={translate("Search")}
          />
          <div className="group-directory-filters">
            <Dropdown
              label={translate("Connection")}
              value={relationship}
              onChange={(value) => update({ relationship: value, page: 1 })}
              options={[
                { value: "", label: translate("Any connection") },
                ...Object.entries(relationships).map(([value, label]) => ({
                  value,
                  label: translate(label),
                })),
              ]}
            />
            <Dropdown
              label={translate("Saved KGD coverage")}
              value={coverage}
              onChange={(value) => update({ coverage: value, page: 1 })}
              options={[
                { value: "", label: translate("Any coverage") },
                ...Object.entries(coverages).map(([value, label]) => ({
                  value,
                  label: translate(label),
                })),
              ]}
            />
            <Dropdown
              label={translate("Minimum priority")}
              value={minimum}
              onChange={(value) =>
                update({ minimum_review_priority: value, page: 1 })
              }
              options={[
                { value: "", label: translate("Any priority") },
                ...[5, 10, 25, 50, 75].map((value) => ({
                  value: String(value),
                  label: translate("{count}+ points", { count: value }),
                })),
              ]}
            />
            <Dropdown
              label={translate("Group state")}
              value={active}
              onChange={(value) => update({ active: value, page: 1 })}
              options={[
                { value: "true", label: translate("Active") },
                { value: "false", label: translate("Archived") },
              ]}
            />
            <Dropdown
              label={translate("Sort by")}
              value={ordering}
              onChange={(value) => update({ ordering: value, page: 1 })}
              options={Object.entries(orderings).map(([value, label]) => ({
                value,
                label: translate(label),
              }))}
            />
          </div>
          <AnimatePresence initial={false}>
            {hasFilters && (
              <motion.div
                key="applied"
                className="group-directory-active"
                aria-label={translate("Applied filters")}
                initial={enabled ? { opacity: 0, height: 0 } : false}
                animate={{ opacity: 1, height: "auto" }}
                exit={enabled ? { opacity: 0, height: 0 } : undefined}
                transition={{ duration: 0.25, ease: [0.22, 1, 0.36, 1] }}
              >
                <MixerHorizontalIcon aria-hidden="true" />
                <AnimatePresence initial={false} mode="popLayout">
                  {filters.map((filter) => (
                    <motion.button
                      layout={enabled}
                      type="button"
                      className="group-filter-chip"
                      key={filter.key}
                      aria-label={translate("Remove {filter}", {
                        filter: filter.label,
                      })}
                      onClick={() =>
                        update({ [filter.key]: filter.reset, page: 1 })
                      }
                      initial={enabled ? { opacity: 0, scale: 0.9 } : false}
                      animate={{ opacity: 1, scale: 1 }}
                      exit={enabled ? { opacity: 0, scale: 0.9 } : undefined}
                      transition={{ duration: 0.18 }}
                    >
                      {filter.label}
                      <Cross2Icon aria-hidden="true" />
                    </motion.button>
                  ))}
                </AnimatePresence>
                <button
                  type="button"
                  className="group-filter-reset"
                  onClick={reset}
                >
                  {translate("Reset filters")}
                </button>
              </motion.div>
            )}
          </AnimatePresence>
        </SpotlightSurface>
      </section>
      <section className="gd-section" aria-labelledby="gd-results-label">
        <div className="gd-label" id="gd-results-label">
          <span className="gd-index">02</span>
          {translate("Group list")}
        </div>
        <div className="group-directory-results-head">
          <div aria-live="polite" role="status">
            <h2>
              {translate("Relationship groups")}{" "}
              {records.data && !records.error && (
                <span>
                  <CountUp value={records.data.count} />
                </span>
              )}
            </h2>
            <p>
              {records.loading
                ? translate("Reading saved groups…")
                : records.error
                  ? translate("Saved results unavailable")
                  : hasFilters
                    ? translate("Matching your current filters")
                    : translate("Saved connections, ordered for review")}
            </p>
          </div>
          <span className="group-directory-evidence-note">
            <InfoCircledIcon aria-hidden="true" />{" "}
            {translate(
              "Shared contacts alone do not establish common control.",
            )}{" "}
          </span>
        </div>
        <PageState
          loading={records.loading && !records.data}
          error={records.error}
          onRetry={records.reload}
          empty={empty}
          emptyTitle={
            hasFilters
              ? translate("No groups match these filters")
              : active === "true"
                ? translate("No active relationship groups saved")
                : translate("No relationship groups saved")
          }
          emptyMessage={
            hasFilters ? (
              <>
                <p>
                  {translate(
                    "Try another company or broaden the connection and coverage filters.",
                  )}
                </p>
                <button
                  type="button"
                  className="button button-secondary"
                  onClick={reset}
                >
                  {translate("Reset filters")}
                </button>
              </>
            ) : (
              translate(
                "Groups appear here after an authorised analysis saves a company connection.",
              )
            )
          }
        />
        {records.error?.status === 404 && page > 1 && (
          <button
            type="button"
            className="button button-secondary"
            onClick={() => update({ page: 1 })}
          >
            {translate("Return to first page")}
          </button>
        )}
        {records.data && !records.error && !empty && (
          <section
            aria-label={translate("Relationship group results")}
            aria-busy={records.loading}
          >
            <div className="group-directory-grid">
              {records.data.results.map((cluster, index) => (
                <motion.div
                  key={cluster.uuid}
                  className="gd-grid-item"
                  {...(reveal
                    ? {
                        initial: { opacity: 0, y: 22 },
                        whileInView: { opacity: 1, y: 0 },
                        viewport: { once: true, amount: 0.12 },
                        transition: {
                          duration: 0.6,
                          delay: Math.min(index, 6) * 0.07,
                          ease: [0.22, 1, 0.36, 1] as const,
                        },
                      }
                    : { initial: false })}
                >
                  <GroupCard
                    cluster={cluster}
                    directorySearch={params.toString()}
                    index={(page - 1) * 12 + index}
                  />
                </motion.div>
              ))}
            </div>
            <Pagination
              page={page}
              total={records.data.count}
              pageSize={12}
              onPage={(value) => update({ page: value })}
            />
          </section>
        )}
        <p className="group-directory-note">
          {translate(
            "Review priority is a rule-based index for manual review, not a probability of wrongdoing. KGD coverage describes usable arrears checks at the saved analysis date; it does not cover every source or confirm the absence of debt.",
          )}
        </p>
      </section>
    </div>
  );
}
