import {
  ArrowLeftIcon,
  ArrowRightIcon,
  ArrowUpRightIcon,
  ChevronDownIcon,
  CircleCheckIcon,
  RefreshCwIcon,
  XIcon,
} from "lucide-react";
import { Segmented } from "../components/controls/Segmented";
import { Dropdown } from "../components/forms/Dropdown";
import { useI18n, translate, type MessageValues } from "../i18n";
import { useEffect, useRef, useState, type ReactNode } from "react";
import {
  Link,
  useLocation,
  useParams,
  useSearchParams,
} from "react-router-dom";
import * as Dialog from "@radix-ui/react-dialog";
import { apiFetch, ApiError, getJson, queryPath, useApi } from "../lib/api";
import type {
  AnalysisResponse,
  AnalysisSnapshot,
  Cluster,
  Explanation,
  GraphResponse,
  GraphSnapshot,
  Job,
  Paginated,
  SnapshotDetail,
  SnapshotEvidence,
} from "../lib/types";
import { formatCount, formatDate, formatDateTime } from "../lib/utils";
import { Badge, PageState, Pagination } from "../components/ui";
import { clusterDisplayTitle } from "../lib/clusterDirectory";
import { companyNameParts } from "../lib/names";
import {
  EDGE_LABELS,
  ROUTINE_STATUSES,
  STATUS_LABELS,
  edgeValueText,
  evidenceIcon,
  sourceLabel,
  strengthLabel,
} from "../lib/evidenceLabels";
import "./group.css";
import { useSession } from "../components/Session";
import { GraphExplorer, safeGraphLink } from "../components/GraphExplorer";
import { EvidenceStrengthPanel } from "../components/EvidenceStrength";
import {
  SavedExplanation,
  ReviewPriority,
} from "../components/ClusterAnalysis";

function StaffActions({
  uuid,
  historical,
  onRefresh,
}: {
  uuid: string;
  historical: boolean;
  onRefresh: () => void;
}) {
  useI18n();
  const { capabilities, csrfToken } = useSession();
  const [pending, setPending] = useState(false),
    [job, setJob] = useState<Job | null>(null),
    [message, setMessageState] = useState<{
      key: string;
      values?: MessageValues;
    }>({ key: "" });
  const setMessage = (key: string, values?: MessageValues) =>
    setMessageState({ key, values });
  const [action, setAction] = useState<"graph" | "analysis" | null>(null);
  const active = useRef<AbortController | null>(null),
    timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(
    () => () => {
      active.current?.abort();
      if (timer.current) clearTimeout(timer.current);
    },
    [uuid, capabilities.can_start_jobs],
  );
  const start = async (kind: "graph" | "analysis") => {
    if (!csrfToken || pending || historical) return;
    active.current?.abort();
    if (timer.current) clearTimeout(timer.current);
    const abort = new AbortController();
    active.current = abort;
    setPending(true);
    setAction(null);
    setJob(null);
    setMessage("Requesting background task…");
    const poll = async (id: string) => {
      if (abort.signal.aborted) return;
      try {
        const result = await getJson<Job>(`jobs/${kind}/${id}/`, abort.signal);
        if (abort.signal.aborted) return;
        setJob(result);
        setMessage("Background task: {status}{error}.", {
          status: result.status,
          error: result.error_code ? ` · ${result.error_code}` : "",
        });
        if (["pending", "running"].includes(result.status))
          timer.current = setTimeout(() => void poll(id), 2000);
        else setPending(false);
      } catch (error) {
        if (!abort.signal.aborted) {
          setMessage(
            error instanceof Error ? error.message : "Job status unavailable.",
          );
          setPending(false);
        }
      }
    };
    try {
      const result = await apiFetch<Job>(
        `clusters/${uuid}/${kind === "graph" ? "recalculate" : "explanations"}/`,
        {
          method: "POST",
          csrfToken,
          body:
            kind === "analysis" ? { use_model: false, retry_model: false } : {},
          signal: abort.signal,
        },
      );
      if (abort.signal.aborted) return;
      setJob(result);
      setMessage(
        result.created
          ? "Background task requested."
          : "The existing background task is being tracked.",
      );
      timer.current = setTimeout(() => void poll(result.job), 1000);
    } catch (error) {
      if (abort.signal.aborted) return;
      setMessage(
        error instanceof Error
          ? error.message
          : "The task could not be started.",
      );
      setPending(false);
      if (
        error instanceof ApiError &&
        error.details &&
        typeof error.details === "object" &&
        "job" in error.details
      ) {
        const id = (error.details as { job?: unknown }).job;
        if (typeof id === "string") void poll(id);
      }
    }
  };
  if (!capabilities.can_start_jobs) return null;
  return (
    <details className="gp-card cluster-operations">
      <summary>
        <RefreshCwIcon /> {translate("Staff actions")} <ChevronDownIcon />
      </summary>
      <p>
        {" "}
        {translate(
          "These actions use saved data. They do not start source collection or paid model inference.",
        )}{" "}
      </p>
      <div className="toolbar">
        <button
          className="gp-button"
          disabled={pending || historical}
          onClick={() => setAction("graph")}
        >
          {" "}
          {translate("Recalculate saved relationships")}{" "}
        </button>
        <button
          className="gp-button"
          disabled={pending || historical}
          onClick={() => setAction("analysis")}
        >
          {" "}
          {translate("Prepare template explanation")}{" "}
        </button>
      </div>
      {action && (
        <div className="cluster-action-confirm">
          <p>
            {action === "graph"
              ? translate(
                  "Recalculate relationships using saved facts? A changed result can publish a new graph and analysis version.",
                )
              : translate(
                  "Prepare the saved template explanation for the current graph? Existing published text remains in its history.",
                )}
          </p>
          <button
            className="gp-button is-main"
            onClick={() => void start(action)}
          >
            {" "}
            {translate("Start background task")}{" "}
          </button>
          <button className="gp-button" onClick={() => setAction(null)}>
            {" "}
            {translate("Cancel")}{" "}
          </button>
        </div>
      )}
      {historical && (
        <p>{translate("Open the current graph version to start a task.")}</p>
      )}
      {message.key && (
        <p role="status">
          {translate(
            message.key,
            message.values && {
              ...message.values,
              ...(typeof message.values.status === "string"
                ? { status: translate(message.values.status) }
                : {}),
            },
          )}
        </p>
      )}
      {job?.status === "succeeded" && (
        <button className="gp-button is-main" onClick={onRefresh}>
          <CircleCheckIcon /> {translate("Open updated saved results")}{" "}
        </button>
      )}
    </details>
  );
}

function EvidenceIcon({ record }: { record: SnapshotEvidence }) {
  const Icon = evidenceIcon(record);
  return <Icon aria-hidden="true" />;
}

/** "Shared address: …", "Adata · company profile", "Contract 123/00". */
function EvidenceTitle({ record }: { record: SnapshotEvidence }) {
  const edge = record.graph_edge;
  if (edge) {
    const value = edgeValueText(edge.type, edge.value);
    return (
      <>
        {translate(EDGE_LABELS[edge.type] ?? edge.type)}
        {value ? `: ${value}` : ""}
      </>
    );
  }
  if (record.kind === "contract_record")
    return record.contract_number ? (
      <>
        {translate("Contract")} {record.contract_number}
      </>
    ) : (
      <>
        {translate("Contract record")}
        {record.contract_id ? ` #${record.contract_id}` : ""}
      </>
    );
  if (record.source)
    return (
      <span title={record.source}>{translate(sourceLabel(record.source))}</span>
    );
  return <>{translate(record.kind.replaceAll("_", " "))}</>;
}

/** Strength label (exact saved value in its tooltip), or quality, date, status. */
function EvidenceDetail({ record }: { record: SnapshotEvidence }) {
  const confidence = record.graph_edge?.confidence;
  const strength = confidence ? strengthLabel(confidence) : null;
  const parts: string[] = [];
  if (record.kind === "contract_record" && "contract_subject" in record)
    parts.push(record.contract_subject || translate("Subject not loaded yet"));
  if (!strength && record.quality) parts.push(translate(record.quality));
  else if (!strength && record.kind === "observation")
    parts.push(translate("Source observation"));
  if (record.observed_at)
    parts.push(
      translate("observed {date}", { date: formatDate(record.observed_at) }),
    );
  if (record.status && !ROUTINE_STATUSES.has(record.status))
    parts.push(translate(STATUS_LABELS[record.status] ?? record.status));
  return (
    <>
      {strength && confidence && (
        <span
          className="evidence-strength"
          tabIndex={0}
          data-strength={strength.split(" ")[0].toLowerCase()}
          data-tip={translate("Evidence confidence: {value}", {
            value: confidence,
          })}
          aria-label={`${translate(strength)}, ${translate(
            "Evidence confidence: {value}",
            { value: confidence },
          )}`}
        >
          {translate(strength)}
        </span>
      )}
      {parts.length > 0 && (strength ? " · " : "") + parts.join(" · ")}
    </>
  );
}

interface EvidenceRow {
  key: string;
  records: SnapshotEvidence[];
  companies: number[];
}

/** One row per sign: the same director or contact behind several companies is listed once. */
export function groupEvidence(records: SnapshotEvidence[]): EvidenceRow[] {
  const rows = new Map<string, EvidenceRow>();
  for (const record of records) {
    const edge = record.graph_edge;
    const shared = edge
      ? [edge.source, edge.target].find((end) => !end.startsWith("company:"))
      : undefined;
    const key = edge && shared ? `${edge.type}|${shared}` : record.id;
    const row = rows.get(key) ?? { key, records: [], companies: [] };
    row.records.push(record);
    const company = edge?.company_id ?? null;
    if (edge && company !== null && !row.companies.includes(company))
      row.companies.push(company);
    rows.set(key, row);
  }
  return [...rows.values()];
}

const EVIDENCE_PAGE_SIZE = 100;

/** What links the companies comes first; long lists of records are folded. */
const evidenceGroup = (record: SnapshotEvidence) =>
  record.graph_edge
    ? "link"
    : record.kind === "contract_record"
      ? "contract"
      : "source";
const EVIDENCE_GROUPS = [
  { holds: "link", title: "Links", folded: false },
  { holds: "contract", title: "Contracts", folded: true },
  { holds: "source", title: "Source records", folded: true },
] as const;

function EvidenceRecords({
  snapshot,
  companyNames,
}: {
  snapshot: number;
  companyNames: Map<number, string>;
}) {
  useI18n();
  const [page, setPage] = useState(1);
  const [selected, setSelected] = useState<string | null>(null);
  const returnFocus = useRef<HTMLElement | null>(null);
  const records = useApi<Paginated<SnapshotEvidence>>(
    queryPath(`snapshots/${snapshot}/evidence/`, {
      page,
      page_size: EVIDENCE_PAGE_SIZE,
    }),
  );
  const evidence = useApi<SnapshotEvidence>(
    selected
      ? `snapshots/${snapshot}/evidence/${encodeURIComponent(selected)}/`
      : null,
  );
  const renderRow = ({
    key,
    records: [record, ...more],
    companies,
  }: EvidenceRow) => (
    <div className="cluster-evidence-row" key={key}>
      <span className="cluster-evidence-icon" data-kind={record.kind}>
        <EvidenceIcon record={record} />
      </span>
      <div>
        <strong>
          <EvidenceTitle record={record} />
        </strong>
        <small>
          <EvidenceDetail record={record} />
        </small>
        {companies.length > 0 && (more.length > 0 || companies.length > 1) && (
          <small className="cluster-evidence-companies">
            {translate("Companies")}:{" "}
            {companies
              .map(
                (id) =>
                  companyNameParts(
                    companyNames.get(id) || translate("Company #{id}", { id }),
                  ).display,
              )
              .join(" · ")}
          </small>
        )}
      </div>
      <span className="cluster-evidence-actions">
        {record.url && safeGraphLink(record.url) && (
          <a
            className="cluster-evidence-action"
            href={record.url}
            target="_blank"
            rel="noopener noreferrer"
          >
            {translate("Source")}
            <ArrowUpRightIcon aria-hidden="true" />
          </a>
        )}
        <button
          type="button"
          className="cluster-evidence-action"
          onClick={() => setSelected(record.id)}
          aria-label={translate("Inspect saved evidence {id}", {
            id: record.id,
          })}
        >
          {translate("Inspect")}
          <ArrowRightIcon aria-hidden="true" />
        </button>
      </span>
    </div>
  );
  return (
    <section className="gp-card cluster-evidence">
      <div className="cluster-section-heading">
        <div>
          <h2>{translate("Saved evidence")}</h2>
        </div>
        <Badge>
          {records.data
            ? translate("{count} records", {
                count: formatCount(records.data.count),
              })
            : translate("Snapshot evidence")}
        </Badge>
      </div>
      <PageState
        loading={records.loading && !records.data}
        error={records.error}
        onRetry={records.reload}
        empty={records.data?.count === 0}
        emptyTitle={translate("No evidence records in this snapshot")}
      />
      {records.data && !records.error && (
        <>
          <div className="cluster-evidence-list">
            {EVIDENCE_GROUPS.map(({ title, holds, folded }) => {
              const rows = groupEvidence(
                records.data!.results.filter(
                  (record) => evidenceGroup(record) === holds,
                ),
              );
              if (!rows.length) return null;
              const list = rows.map(renderRow);
              return folded && rows.length > 3 ? (
                <details key={holds}>
                  <summary>
                    <span>{translate(title)}</span>
                    <small>{formatCount(rows.length)}</small>
                  </summary>
                  {list}
                </details>
              ) : (
                <div key={holds}>{list}</div>
              );
            })}
          </div>
          <Pagination
            page={page}
            total={records.data.count}
            pageSize={EVIDENCE_PAGE_SIZE}
            onPage={setPage}
          />
        </>
      )}
      <Dialog.Root
        open={selected !== null}
        onOpenChange={(open) => {
          if (!open) setSelected(null);
        }}
      >
        <Dialog.Portal>
          <Dialog.Overlay className="dialog-overlay" />
          <Dialog.Content
            className="dialog-content cluster-evidence-dialog"
            onOpenAutoFocus={() => {
              returnFocus.current =
                document.activeElement instanceof HTMLElement
                  ? document.activeElement
                  : null;
            }}
            onCloseAutoFocus={(event) => {
              event.preventDefault();
              if (returnFocus.current?.isConnected) returnFocus.current.focus();
            }}
          >
            <Dialog.Close
              className="ui-icon-button dialog-close"
              aria-label={translate("Close saved evidence")}
            >
              <XIcon />
            </Dialog.Close>
            <Dialog.Title>{translate("Saved evidence record")}</Dialog.Title>
            <Dialog.Description>
              {" "}
              {translate(
                "This record belongs to the selected saved graph. Its original source and dates remain unchanged.",
              )}{" "}
            </Dialog.Description>
            <PageState
              loading={evidence.loading}
              error={evidence.error}
              onRetry={evidence.reload}
            />
            {evidence.data && !evidence.loading && !evidence.error && (
              <>
                <dl>
                  <div>
                    <dt>{translate("Kind")}</dt>
                    <dd>
                      {translate(evidence.data.kind.replaceAll("_", " "))}
                    </dd>
                  </div>
                  {evidence.data.source && (
                    <div>
                      <dt>{translate("Source")}</dt>
                      <dd>{evidence.data.source}</dd>
                    </div>
                  )}
                  {evidence.data.observed_at && (
                    <div>
                      <dt>{translate("Observed")}</dt>
                      <dd>{formatDateTime(evidence.data.observed_at)}</dd>
                    </div>
                  )}
                  {evidence.data.quality && (
                    <div>
                      <dt>{translate("Quality")}</dt>
                      <dd>{translate(evidence.data.quality)}</dd>
                    </div>
                  )}
                  {evidence.data.status && (
                    <div>
                      <dt>{translate("Source status")}</dt>
                      <dd>{translate(evidence.data.status)}</dd>
                    </div>
                  )}
                </dl>
                {evidence.data.graph_edge && (
                  <>
                    <h3 className="evidence-dialog-type">
                      {translate(evidence.data.graph_edge.type)}
                    </h3>
                    <p>{evidence.data.graph_edge.value}</p>
                    <dl>
                      <div>
                        <dt>{translate("Evidence confidence")}</dt>
                        <dd>{evidence.data.graph_edge.confidence}</dd>
                      </div>
                      <div>
                        <dt>{translate("Legal interval")}</dt>
                        <dd>
                          {evidence.data.graph_edge.valid_from ||
                          evidence.data.graph_edge.valid_until
                            ? translate("{from} to {until} (exclusive end)", {
                                from: formatDate(
                                  evidence.data.graph_edge.valid_from,
                                ),
                                until: formatDate(
                                  evidence.data.graph_edge.valid_until,
                                ),
                              })
                            : translate("Dates not recorded")}
                        </dd>
                      </div>
                      <div>
                        <dt>{translate("Temporal status")}</dt>
                        <dd>
                          {translate(
                            evidence.data.graph_edge.temporal_status.replaceAll(
                              "_",
                              " ",
                            ),
                          )}
                        </dd>
                      </div>
                    </dl>
                    {evidence.data.graph_edge.limitations.map((text, index) => (
                      <p key={index}>{translate(text)}</p>
                    ))}
                    {evidence.data.graph_edge.evidence.map((ref, index) => (
                      <div className="evidence-dialog-source" key={index}>
                        <strong>{ref.source}</strong>
                        <p>
                          {translate("{quality} · observed {date}", {
                            quality: translate(
                              ref.quality || "Unknown quality",
                            ),
                            date: formatDateTime(ref.observed_at),
                          })}
                        </p>
                        {safeGraphLink(ref.url) && (
                          <a
                            href={ref.url}
                            target="_blank"
                            rel="noopener noreferrer"
                          >
                            {" "}
                            {translate("Open original source")}{" "}
                            <ArrowUpRightIcon />
                          </a>
                        )}
                      </div>
                    ))}
                  </>
                )}
                {evidence.data.url && safeGraphLink(evidence.data.url) && (
                  <a
                    className="gp-button"
                    href={evidence.data.url}
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    {" "}
                    {translate("Open original source")} <ArrowUpRightIcon />
                  </a>
                )}
                <details>
                  <summary>{translate("Record identifiers")}</summary>
                  <dl>
                    <div>
                      <dt>{translate("Evidence")}</dt>
                      <dd>{evidence.data.id}</dd>
                    </div>
                    <div>
                      <dt>{translate("Graph snapshot")}</dt>
                      <dd>{evidence.data.graph_snapshot_id}</dd>
                    </div>
                    {evidence.data.parser_version && (
                      <div>
                        <dt>{translate("Parser version")}</dt>
                        <dd>{evidence.data.parser_version}</dd>
                      </div>
                    )}
                  </dl>
                </details>
              </>
            )}
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog.Root>
    </section>
  );
}

type PartName = "explanation" | "priority" | "pairs" | "evidence";

/** One part of the page at a time; styles hide the others. */
function Part({
  name,
  open,
  children,
}: {
  name: PartName;
  open: PartName;
  children: ReactNode;
}) {
  return (
    <div className="group-part" data-open={name === open}>
      {children}
    </div>
  );
}

export function ClusterDetail() {
  useI18n();
  const [part, setPart] = useState<PartName>("explanation");
  const location = useLocation();
  const route = useParams<{ uuid?: string; id?: string }>(),
    uuid = route.uuid ?? route.id ?? "";
  const [params, setParams] = useSearchParams();
  const version = params.get("version"),
    analysisVersion = params.get("analysis_version"),
    explanationId = params.get("explanation");
  const [historyPage, setHistoryPage] = useState(1),
    [analysisPage, setAnalysisPage] = useState(1),
    [explanationPage, setExplanationPage] = useState(1);
  const cluster = useApi<Cluster>(`clusters/${uuid}/`);
  const history = useApi<Paginated<GraphSnapshot>>(
    queryPath(`clusters/${uuid}/snapshots/`, {
      page: historyPage,
      page_size: 100,
    }),
  );
  const graph = useApi<GraphResponse>(
    queryPath(`clusters/${uuid}/graph/`, { version }),
  );
  const detail = useApi<SnapshotDetail>(
    graph.data?.snapshot_id ? `snapshots/${graph.data.snapshot_id}/` : null,
  );
  const analysis = useApi<AnalysisResponse>(
    graph.data?.version
      ? queryPath(`clusters/${uuid}/analysis/`, {
          version: graph.data.version,
          analysis_version: analysisVersion,
        })
      : null,
  );
  const analyses = useApi<Paginated<AnalysisSnapshot>>(
    queryPath(`clusters/${uuid}/analyses/`, {
      page: analysisPage,
      page_size: 100,
    }),
  );
  const explanations = useApi<Paginated<Explanation>>(
    analysis.data?.analysis
      ? queryPath(
          `clusters/${uuid}/analyses/${analysis.data.analysis.version}/explanations/`,
          { page: explanationPage, page_size: 100 },
        )
      : null,
  );
  const selectedExplanation = useApi<Explanation>(
    explanationId && analysis.data?.analysis
      ? `clusters/${uuid}/analyses/${analysis.data.analysis.version}/explanations/${explanationId}/`
      : null,
  );
  const update = (
    key: "version" | "analysis_version" | "explanation",
    value: string,
  ) => {
    const next = new URLSearchParams(params);
    value ? next.set(key, value) : next.delete(key);
    if (key === "version") {
      next.delete("analysis_version");
      next.delete("explanation");
      setExplanationPage(1);
    }
    if (key === "analysis_version") {
      next.delete("explanation");
      setExplanationPage(1);
    }
    setParams(next, { state: location.state });
  };
  const refresh = () => {
    setParams({}, { state: location.state });
    cluster.reload();
    graph.reload();
    history.reload();
    analyses.reload();
    analysis.reload();
    explanations.reload();
    detail.reload();
  };
  const currentAnalysis = analysis.data?.analysis;
  const explanation = explanationId
    ? selectedExplanation.data
    : (analysis.data?.explanation ?? null);
  const graphAnalyses =
    analyses.data?.results.filter(
      (item) => item.graph_version === graph.data?.version,
    ) ?? [];
  const companies =
    graph.data?.graph.nodes.filter((node) => node.kind === "company") ?? [];
  const currentTitleApplies =
    !version || Number(version) === cluster.data?.current_snapshot?.version;
  const displayTitle = cluster.data?.directory
    ? currentTitleApplies
      ? clusterDisplayTitle(cluster.data)
      : graph.data
        ? translate(
            companies.length === 1
              ? "Historical group · {count} company"
              : "Historical group · {count} companies",
            { count: formatCount(companies.length) },
          )
        : translate("Historical relationship group")
    : cluster.data?.name || translate("Relationship group");
  const headingCompanies = graph.data
    ? companies.slice(0, 3).map((company) => ({
        id: company.company_id,
        name: company.name,
      }))
    : currentTitleApplies
      ? (cluster.data?.directory?.companies ?? [])
      : [];
  const originSearch =
    typeof location.state?.directorySearch === "string" &&
    location.state.directorySearch.length <= 2000
      ? new URLSearchParams(location.state.directorySearch).toString()
      : "";
  return (
    <div className="ui gp">
      <Link
        className="gp-back"
        to={originSearch ? `/clusters?${originSearch}` : "/clusters"}
      >
        <ArrowLeftIcon />
        {originSearch
          ? translate("Back to results")
          : translate("All relationship groups")}
      </Link>
      <header className="gp-head">
        <div>
          <h1>{displayTitle}</h1>
          {headingCompanies.length > 0 && (
            <div
              className="cluster-heading-companies"
              aria-label={translate("Companies in this saved group")}
            >
              {headingCompanies.map((company, index) =>
                company.id ? (
                  <Link key={company.id} to={`/companies/${company.id}`}>
                    {company.name}
                  </Link>
                ) : (
                  <span key={index}>{company.name}</span>
                ),
              )}
              {companies.length > 3 && (
                <span className="cluster-heading-more">
                  {translate("+{count} more", { count: companies.length - 3 })}
                </span>
              )}
            </div>
          )}
        </div>
        <div className="cluster-version-select">
          <Dropdown
            label={translate("Graph version")}
            value={version ?? ""}
            onChange={(value) => update("version", value)}
            options={[
              { value: "", label: translate("Current saved version") },
              ...(version &&
              !history.data?.results.some(
                (item) => String(item.version) === version,
              )
                ? [
                    {
                      value: version,
                      label: translate("Graph v{version}", { version }),
                    },
                  ]
                : []),
              ...(history.data?.results.map((item) => ({
                value: String(item.version),
                label: `v${item.version} · ${translate(item.state)} · ${formatDate(item.as_of)}`,
              })) ?? []),
            ]}
          />
          {history.error && (
            <small role="alert">
              {" "}
              {translate("Version history unavailable.")}{" "}
              <button className="gp-button" onClick={history.reload}>
                {" "}
                {translate("Retry")}{" "}
              </button>
            </small>
          )}
        </div>
      </header>
      <PageState
        loading={(cluster.loading || graph.loading) && !graph.data}
        error={cluster.error || graph.error}
        onRetry={() => {
          cluster.reload();
          graph.reload();
        }}
      />
      {graph.data && !graph.error && (
        <>
          {(graph.data.historical ||
            (cluster.data && !cluster.data.is_active)) && (
            <div className="cluster-version-strip">
              {graph.data.historical && (
                <Badge tone="amber">
                  {translate("Historical saved version")}
                </Badge>
              )}
              {cluster.data && !cluster.data.is_active && (
                <Badge>{translate("Archived group")}</Badge>
              )}
            </div>
          )}
          <GraphExplorer
            key={`${uuid}:${graph.data.snapshot_id}`}
            graph={graph.data}
            companyFlags={
              // Only an analysis of this exact graph snapshot may mark its nodes.
              currentAnalysis &&
              currentAnalysis.graph_snapshot_id === graph.data.snapshot_id &&
              (currentAnalysis.metrics.register_listed_companies?.length ||
                currentAnalysis.metrics.kgd_status_listed_companies?.length)
                ? {
                    registerListed:
                      currentAnalysis.metrics.register_listed_companies ?? [],
                    kgdListed:
                      currentAnalysis.metrics.kgd_status_listed_companies ?? [],
                    asOf: currentAnalysis.as_of,
                  }
                : null
            }
            onReadExplanation={() => setPart("explanation")}
            overview={
              // The same rule: the summary describes this graph snapshot only.
              currentAnalysis &&
              currentAnalysis.graph_snapshot_id === graph.data.snapshot_id
                ? { analysis: currentAnalysis, explanation }
                : null
            }
          />
          <div className="group-parts">
            <Segmented
              label={translate("About this group")}
              value={part}
              onChange={setPart}
              options={[
                { value: "explanation", label: translate("Conclusion") },
                { value: "priority", label: translate("Priority") },
                ...(graph.data.evidence_strength?.total_pairs
                  ? [
                      {
                        value: "pairs" as const,
                        label: translate("Links by strength"),
                      },
                    ]
                  : []),
                { value: "evidence", label: translate("Evidence") },
              ]}
            />
            <div className="cluster-analysis-status" role="status">
              {(analysis.data?.status !== "ready" ||
                analysis.loading ||
                analysis.error ||
                selectedExplanation.loading ||
                selectedExplanation.error) && (
                <Badge
                  tone={
                    analysis.error ||
                    selectedExplanation.error ||
                    analysis.data?.status === "stale"
                      ? "amber"
                      : "blue"
                  }
                >
                  {analysis.loading || selectedExplanation.loading
                    ? translate("Loading saved analysis")
                    : analysis.error || selectedExplanation.error
                      ? translate("Saved analysis unavailable")
                      : analysis.data?.status === "stale"
                        ? translate("Saved analysis needs refresh")
                        : translate("No saved analysis")}
                </Badge>
              )}
              {analysis.data?.historical && (
                <Badge>{translate("Historical analysis")}</Badge>
              )}
              {currentAnalysis && (
                <span className="cluster-review-status-note">
                  {translate("Evidence · {date}", {
                    date: formatDate(currentAnalysis.as_of),
                  })}
                </span>
              )}
            </div>
          </div>
          <Part name="explanation" open={part}>
            <PageState
              loading={analysis.loading || selectedExplanation.loading}
              error={analysis.error || selectedExplanation.error}
              onRetry={() => {
                analysis.reload();
                selectedExplanation.reload();
              }}
            />
            {!analysis.loading &&
              !analysis.error &&
              !selectedExplanation.loading &&
              !selectedExplanation.error && (
                <SavedExplanation
                  explanation={explanation}
                  analysis={currentAnalysis}
                />
              )}
          </Part>
          <Part name="priority" open={part}>
            <ReviewPriority
              analysis={currentAnalysis}
              explanation={explanation}
              companies={companies}
              loading={analysis.loading}
              unavailable={Boolean(analysis.error)}
              strength={graph.data?.evidence_strength?.level}
            >
              <details className="cluster-technical">
                <summary>{translate("Method and version history")}</summary>
                {currentAnalysis && (
                  <dl>
                    <div>
                      <dt>{translate("Analysis")}</dt>
                      <dd>
                        v{currentAnalysis.version} ·{" "}
                        {currentAnalysis.rules_version}
                      </dd>
                    </div>
                    <div>
                      <dt>{translate("Analysis hash")}</dt>
                      <dd>
                        <code>
                          {currentAnalysis.analysis_hash.slice(0, 12)}
                        </code>
                      </dd>
                    </div>
                  </dl>
                )}
                <Dropdown
                  className="cluster-history-select"
                  label={translate("Analysis version")}
                  value={analysisVersion ?? ""}
                  onChange={(value) => update("analysis_version", value)}
                  options={[
                    {
                      value: "",
                      label: translate("Published analysis for this graph"),
                    },
                    ...(analysisVersion &&
                    !graphAnalyses.some(
                      (item) => String(item.version) === analysisVersion,
                    )
                      ? [
                          {
                            value: analysisVersion,
                            label: translate("Analysis v{version}", {
                              version: analysisVersion,
                            }),
                          },
                        ]
                      : []),
                    ...graphAnalyses.map((item) => ({
                      value: String(item.version),
                      label: `${translate("Analysis v{version}", {
                        version: item.version,
                      })} · ${formatDate(item.as_of)}`,
                    })),
                  ]}
                />
                {analyses.error && (
                  <p role="alert">
                    {translate("Analysis history unavailable.")}
                  </p>
                )}
                {analyses.data && analyses.data.count > 100 && (
                  <Pagination
                    page={analysisPage}
                    total={analyses.data.count}
                    pageSize={100}
                    onPage={setAnalysisPage}
                  />
                )}
                <Dropdown
                  className="cluster-history-select"
                  label={translate("Explanation history")}
                  value={explanationId ?? ""}
                  onChange={(value) => update("explanation", value)}
                  options={[
                    { value: "", label: translate("Published explanation") },
                    ...(explanationId &&
                    !explanations.data?.results.some(
                      (item) => String(item.id) === explanationId,
                    )
                      ? [
                          {
                            value: explanationId,
                            label: translate("Explanation #{id}", {
                              id: explanationId,
                            }),
                          },
                        ]
                      : []),
                    ...(explanations.data?.results ?? []).map((item) => ({
                      value: String(item.id),
                      label: `${item.provider} · ${translate(item.status)} · ${formatDateTime(item.created_at)}`,
                    })),
                  ]}
                />
                {explanations.error && (
                  <p role="alert">
                    {translate("Explanation history unavailable.")}
                  </p>
                )}
                {explanations.data && explanations.data.count > 100 && (
                  <Pagination
                    page={explanationPage}
                    total={explanations.data.count}
                    pageSize={100}
                    onPage={setExplanationPage}
                  />
                )}
                <dl>
                  <div>
                    <dt>{translate("Graph hash")}</dt>
                    <dd>
                      <code>
                        {graph.data.graph_hash?.slice(0, 12) ??
                          translate("Unavailable")}
                      </code>
                    </dd>
                  </div>
                  <div>
                    <dt>{translate("Changes")}</dt>
                    <dd>
                      {translate("{added} added · {removed} removed", {
                        added: detail.data?.changes.added_members?.length ?? 0,
                        removed:
                          detail.data?.changes.removed_members?.length ?? 0,
                      })}
                    </dd>
                  </div>
                </dl>
                {history.data && history.data.count > 100 && (
                  <Pagination
                    page={historyPage}
                    total={history.data.count}
                    pageSize={100}
                    onPage={setHistoryPage}
                  />
                )}
                {detail.data &&
                  [
                    ...detail.data.incoming_transitions,
                    ...detail.data.outgoing_transitions,
                  ].map((item, index) => (
                    <p key={index}>
                      <Link
                        to={`/clusters/${item.source_cluster}?version=${item.source_version}`}
                      >
                        v{item.source_version}
                      </Link>{" "}
                      →{" "}
                      <Link
                        to={`/clusters/${item.target_cluster}?version=${item.target_version}`}
                      >
                        v{item.target_version}
                      </Link>{" "}
                      · {translate(item.kind)}
                    </p>
                  ))}
              </details>
            </ReviewPriority>
          </Part>
          <Part name="pairs" open={part}>
            {graph.data.evidence_strength &&
              graph.data.evidence_strength.total_pairs > 0 && (
                <EvidenceStrengthPanel
                  strength={graph.data.evidence_strength}
                  nodes={graph.data.graph.nodes}
                />
              )}
          </Part>
          <Part name="evidence" open={part}>
            {graph.data.snapshot_id && (
              <EvidenceRecords
                key={graph.data.snapshot_id}
                snapshot={graph.data.snapshot_id}
                companyNames={
                  new Map(
                    graph.data.graph.nodes
                      .filter(
                        (node) => node.kind === "company" && node.company_id,
                      )
                      .map((node) => [node.company_id as number, node.name]),
                  )
                }
              />
            )}
          </Part>
          <p className="group-caution">
            {translate(
              "A link is a reason to review, not evidence of affiliation or a violation.",
            )}
          </p>
          <StaffActions
            key={uuid}
            uuid={uuid}
            historical={graph.data.historical}
            onRefresh={refresh}
          />
        </>
      )}
    </div>
  );
}
