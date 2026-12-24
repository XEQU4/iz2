import {
  ArrowRightIcon,
  CircleCheckIcon,
  CircleHelpIcon,
  CircleIcon,
  CircleMinusIcon,
  ClockIcon,
  InfoIcon,
  SlidersHorizontalIcon,
  XIcon,
} from "lucide-react";
import { useI18n, translate } from "../i18n";
import { useEffect, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { Link, useSearchParams } from "react-router-dom";
import { GroupMiniGraph } from "../components/design/GroupMiniGraph";
import { Dropdown } from "../components/forms/Dropdown";
import { Popover } from "../components/controls/Popover";
import { SearchField } from "../components/forms/SearchField";
import { DirectoryPage } from "../components/design/DirectoryPage";
import { useMotionPreferences } from "../components/MotionPreferences";
import { useSession } from "../components/Session";
import { queryPath, useApi } from "../lib/api";
import { clusterCompanyTitle } from "../lib/clusterDirectory";
import { LEVEL_LABELS } from "../lib/evidenceLabels";
import type { Cluster, Paginated, ClusterConnectionType } from "../lib/types";
import { formatCount, formatDate } from "../lib/utils";
import { PageState, Pagination } from "../components/ui";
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

function GroupCard({
  cluster,
  directorySearch,
}: {
  cluster: Cluster;
  directorySearch: string;
}) {
  useI18n();
  const directory = cluster.directory;
  const status = directory?.analysis_status ?? "not_calculated";
  const score = directory?.review_priority ?? null;
  const coverage = directory?.coverage;
  const checked = coverage?.checked;
  const coverageKnown =
    coverage && coverage.status !== "not_assessed" && checked !== null;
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
  const title = clusterCompanyTitle(cluster);
  const kgdState = !coverageKnown
    ? "unknown"
    : coverage.status === "checked"
      ? "checked"
      : checked === 0
        ? "none"
        : "partial";
  const KgdIcon = {
    checked: CircleCheckIcon,
    partial: CircleMinusIcon,
    none: CircleIcon,
    unknown: CircleHelpIcon,
  }[kgdState];
  return (
    <Link
      className="group-card gd-mini-graph-host"
      to={`/clusters/${cluster.uuid}`}
      state={{ directorySearch }}
    >
      <div className="group-card-graph">
        <GroupMiniGraph
          uuid={cluster.uuid}
          directory={directory}
          companyCount={cluster.company_count}
          hasSnapshot={Boolean(cluster.current_snapshot)}
        />
        {(status === "stale" || !cluster.is_active) && (
          <div className="group-card-state">
            {status === "stale" && (
              <span>
                <ClockIcon aria-hidden="true" /> {translate("Earlier analysis")}
              </span>
            )}
            {!cluster.is_active && <span>{translate("Archived group")}</span>}
          </div>
        )}
      </div>
      <div className="group-card-heading">
        <h2 title={title}>{title}</h2>
        {directory?.strength?.level && (
          <p
            className="group-card-strength"
            data-strength={directory.strength.level}
          >
            {translate(LEVEL_LABELS[directory.strength.level])}
          </p>
        )}
        {reasons.length > 0 ? (
          <p
            className="group-card-reasons"
            aria-label={translate("Recorded relationship types")}
          >
            {reasons.map((reason) => (
              <span key={reason.type}>
                {translate(relationships[reason.type] ?? reason.label)}
              </span>
            ))}
          </p>
        ) : (
          <ConnectionSummary cluster={cluster} />
        )}
      </div>
      <div className="group-card-foot">
        <span className="group-card-priority">
          {score === null ? (
            <strong className="is-missing">
              {translate("Not calculated")}
            </strong>
          ) : (
            <strong>
              {score}
              <small>/100</small>
            </strong>
          )}
          <small>{translate("Priority")}</small>
        </span>
        <span
          className="group-card-kgd"
          data-state={kgdState}
          title={
            coverageKnown
              ? translate("At analysis date · {date}", {
                  date: formatDate(coverage.as_of),
                })
              : undefined
          }
        >
          <KgdIcon aria-hidden="true" />
          {coverageKnown
            ? translate("KGD checked: {checked} of {total}", {
                checked: formatCount(checked),
                total: formatCount(coverage.total),
              })
            : translate("KGD not checked")}
        </span>
        <ArrowRightIcon className="group-card-open" aria-hidden="true" />
      </div>
    </Link>
  );
}

export function Clusters() {
  useI18n();
  const { user } = useSession();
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
    <DirectoryPage
      className="is-groups"
      title={translate("Relationship groups")}
      lede={
        <>
          {translate(
            "See why companies are grouped, what deserves a closer look and which checks are still missing.",
          )}{" "}
          {user.role === "staff" && (
            <Link to="/clusters/candidates">
              {translate("Candidates for review (weak signals)")}
            </Link>
          )}
        </>
      }
      toolsTitle={translate("Search and filters")}
      toolsLabel={translate("Filter relationship groups")}
      resultsTitle={translate("Group list")}
      tools={
        <>
          <SearchField
            id="group-directory-search"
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
          <div className="ls-filters">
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
              label={translate("Sort by")}
              value={ordering}
              onChange={(value) => update({ ordering: value, page: 1 })}
              options={Object.entries(orderings).map(([value, label]) => ({
                value,
                label: translate(label),
              }))}
            />
            <Popover
              label={
                <>
                  <SlidersHorizontalIcon aria-hidden="true" />
                  {translate("More filters")}
                </>
              }
            >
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
                label={translate("Group state")}
                value={active}
                onChange={(value) => update({ active: value, page: 1 })}
                options={[
                  { value: "true", label: translate("Active") },
                  { value: "false", label: translate("Archived") },
                ]}
              />
            </Popover>
          </div>
          <AnimatePresence initial={false}>
            {hasFilters && (
              <motion.div
                key="applied"
                className="dir-filter-actions"
                aria-label={translate("Applied filters")}
                initial={enabled ? { opacity: 0, height: 0 } : false}
                animate={{ opacity: 1, height: "auto" }}
                exit={enabled ? { opacity: 0, height: 0 } : undefined}
                transition={{ duration: 0.25, ease: [0.22, 1, 0.36, 1] }}
              >
                <AnimatePresence initial={false} mode="popLayout">
                  {filters.map((filter) => (
                    <motion.button
                      layout={enabled}
                      type="button"
                      className="dir-chip"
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
                      <XIcon aria-hidden="true" />
                    </motion.button>
                  ))}
                </AnimatePresence>
                <button type="button" className="dir-reset" onClick={reset}>
                  {translate("Reset filters")}
                </button>
              </motion.div>
            )}
          </AnimatePresence>
        </>
      }
    >
      <div className="ls-results-head">
        <div aria-live="polite" role="status">
          <h2>
            {records.data && !records.error
              ? translate("Found: {count}", {
                  count: formatCount(records.data.count),
                })
              : translate("Relationship groups")}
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
        <span className="ls-note">
          <InfoIcon aria-hidden="true" />{" "}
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
                className="gp-button is-main"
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
          className="gp-button is-main"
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
          <div className="group-grid">
            {records.data.results.map((cluster, index) => (
              <motion.div
                key={cluster.uuid}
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
      <p className="ls-footnote">
        {translate(
          "Review priority is a rule-based index for manual review, not a probability of wrongdoing. KGD coverage describes usable arrears checks at the saved analysis date; it does not cover every source or confirm the absence of debt.",
        )}
      </p>
    </DirectoryPage>
  );
}
