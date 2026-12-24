import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
} from "react";
import { useApi } from "../../lib/api";
import type {
  ClusterConnectionType,
  ClusterDirectory,
  GraphResponse,
} from "../../lib/types";
import "./GroupMiniGraph.css";

const WIDTH = 150;
const HEIGHT = 120;
const CX = WIDTH / 2;
const CY = HEIGHT / 2;
const MAX_COMPANIES = 12;
const MAX_LINKED = 18;

interface MiniNode {
  id: string;
  kind: "company" | "person" | "contact" | "hub";
  tone: string;
  x: number;
  y: number;
}

interface MiniEdge {
  id: string;
  from: string;
  to: string;
  tone: string;
}

interface MiniLayout {
  nodes: MiniNode[];
  edges: MiniEdge[];
  source: "graph" | "summary";
}

/** Relationship colours shared with the graph filters. */
export const RELATIONSHIP_TONES = [
  "director",
  "owner",
  "address",
  "phone",
  "email",
] as const;

function toneOf(type: string | undefined): string {
  return RELATIONSHIP_TONES.includes(type as never)
    ? (type as string)
    : "other";
}

const clampX = (x: number) => Math.min(WIDTH - 7, Math.max(7, x));
const clampY = (y: number) => Math.min(HEIGHT - 7, Math.max(7, y));

/**
 * Companies as the points of a star around the shared nodes. Two companies
 * with one shared node form a V rather than a line; with several shared
 * nodes they sit left and right of the stacked hubs.
 */
function starPoints(count: number, hubs: number) {
  const rx = WIDTH / 2 - 14;
  const ry = HEIGHT / 2 - 14;
  const angles =
    count === 1
      ? [-Math.PI / 2]
      : count === 2
        ? hubs > 1
          ? [Math.PI, 0]
          : null
        : Array.from(
            { length: count },
            (_, index) => -Math.PI / 2 + (index / count) * Math.PI * 2,
          );
  // Two companies and one shared node: a deep V with the node at its foot.
  if (!angles)
    return [
      { x: CX - 52, y: CY - 30 },
      { x: CX + 52, y: CY - 30 },
    ];
  return angles.map((angle) => ({
    x: CX + Math.cos(angle) * rx,
    y: CY + Math.sin(angle) * ry,
  }));
}

/** Shared nodes: one sits in the centre; more share a small inner ring. */
function hubPoint(
  index: number,
  count: number,
  toward?: { x: number; y: number },
  companies = 3,
) {
  if (count === 1) return { x: CX, y: companies === 2 ? CY + 30 : CY + 6 };
  const angle = -Math.PI / 2 + (index / count) * Math.PI * 2;
  const radius = Math.min(22, 9 + count * 4);
  let x = CX + Math.cos(angle) * radius;
  let y = CY + Math.sin(angle) * radius;
  if (toward) {
    x += (toward.x - CX) * 0.25;
    y += (toward.y - CY) * 0.25;
  }
  return { x, y };
}

/**
 * Lay out the saved graph as a star: people and contacts shared by several
 * companies in the middle, companies around them, and nodes tied to a single
 * company just outside it. Deterministic for the same graph.
 */
export function layoutGraph(graph: GraphResponse["graph"]): MiniLayout | null {
  const companies = graph.nodes
    .filter((node) => node.kind === "company")
    .slice(0, MAX_COMPANIES);
  if (!companies.length) return null;
  const companyIds = new Set(companies.map((node) => node.id));
  const neighbours = new Map<string, Set<string>>();
  for (const link of graph.links) {
    for (const [from, to] of [
      [link.source, link.target],
      [link.target, link.source],
    ]) {
      if (!companyIds.has(to) || companyIds.has(from)) continue;
      if (!neighbours.has(from)) neighbours.set(from, new Set());
      neighbours.get(from)!.add(to);
    }
  }
  const linked = graph.nodes
    .filter((node) => node.kind !== "company" && neighbours.has(node.id))
    .slice(0, MAX_LINKED);
  const shared = linked.filter((node) => neighbours.get(node.id)!.size > 1);
  const leaves = linked.filter((node) => neighbours.get(node.id)!.size === 1);
  const placed = new Map<string, MiniNode>();
  starPoints(companies.length, shared.length).forEach((point, index) => {
    const node = companies[index];
    placed.set(node.id, {
      id: node.id,
      kind: "company",
      tone: "company",
      ...point,
    });
  });
  const toneFor = (node: (typeof linked)[number]) => {
    const edge = graph.links.find(
      (link) => link.source === node.id || link.target === node.id,
    );
    return node.kind === "person"
      ? "person"
      : toneOf(node.contact_type ?? edge?.type);
  };
  shared.forEach((node, index) => {
    const around = [...neighbours.get(node.id)!].map((id) => placed.get(id)!);
    const centroid = {
      x: around.reduce((sum, item) => sum + item.x, 0) / around.length,
      y: around.reduce((sum, item) => sum + item.y, 0) / around.length,
    };
    const point = hubPoint(index, shared.length, centroid, companies.length);
    placed.set(node.id, {
      id: node.id,
      kind: node.kind === "person" ? "person" : "contact",
      tone: toneFor(node),
      x: clampX(point.x),
      y: clampY(point.y),
    });
  });
  // Leaves fan out beyond their company, away from the centre.
  const fanned = new Map<string, number>();
  for (const node of leaves) {
    const company = placed.get([...neighbours.get(node.id)!][0])!;
    const order = fanned.get(company.id) ?? 0;
    fanned.set(company.id, order + 1);
    const base = Math.atan2(company.y - CY, company.x - CX);
    const angle = base + (order % 2 ? 1 : -1) * Math.ceil(order / 2) * 0.6;
    placed.set(node.id, {
      id: node.id,
      kind: node.kind === "person" ? "person" : "contact",
      tone: toneFor(node),
      x: clampX(company.x + Math.cos(angle) * 15),
      y: clampY(company.y + Math.sin(angle) * 15),
    });
  }
  const edges = graph.links
    .filter((link) => placed.has(link.source) && placed.has(link.target))
    .map((link) => ({
      id: link.id,
      from: link.source,
      to: link.target,
      tone: toneOf(link.type),
    }));
  return { nodes: [...placed.values()], edges, source: "graph" };
}

/** Without a readable graph: listed companies around one hub per reason. */
export function layoutSummary(
  directory: ClusterDirectory | undefined,
  companyCount: number,
): MiniLayout {
  const listed = directory?.companies.length
    ? directory.companies.map((company) => `company-${company.id}`)
    : [];
  const count = Math.max(
    1,
    Math.min(MAX_COMPANIES, listed.length || companyCount),
  );
  const ids = Array.from(
    { length: count },
    (_, index) => listed[index] ?? `company-unlisted-${index}`,
  );
  const reasons: ClusterConnectionType[] = directory?.reasons.length
    ? directory.reasons.slice(0, 3).map((reason) => reason.type)
    : ["address"];
  const nodes: MiniNode[] = starPoints(count, reasons.length).map(
    (point, index) => ({
      id: ids[index],
      kind: "company",
      tone: "company",
      ...point,
    }),
  );
  const edges: MiniEdge[] = [];
  reasons.forEach((type, index) => {
    const id = `hub-${type}`;
    const tone = toneOf(type === "mixed_roles" ? "owner" : type);
    nodes.push({
      id,
      kind: "hub",
      tone,
      ...hubPoint(index, reasons.length, undefined, count),
    });
    for (const company of ids)
      edges.push({ id: `${id}-${company}`, from: id, to: company, tone });
  });
  return { nodes, edges, source: "summary" };
}

/**
 * A small picture of one saved group. The saved graph is read (GET only) once
 * the card comes into view; until then, or if it cannot be read, the directory
 * summary is drawn instead. Decorative: the card text carries the meaning.
 */
export function GroupMiniGraph({
  uuid,
  directory,
  companyCount,
  hasSnapshot,
}: {
  uuid: string;
  directory: ClusterDirectory | undefined;
  companyCount: number;
  hasSnapshot: boolean;
}) {
  const host = useRef<HTMLDivElement>(null);
  const [seen, setSeen] = useState(false);
  useEffect(() => {
    const element = host.current;
    if (!element || !hasSnapshot || typeof IntersectionObserver === "undefined")
      return;
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting) {
          setSeen(true);
          observer.disconnect();
        }
      },
      { rootMargin: "120px" },
    );
    observer.observe(element);
    return () => observer.disconnect();
  }, [hasSnapshot]);
  const graph = useApi<GraphResponse>(
    seen ? `clusters/${encodeURIComponent(uuid)}/graph/` : null,
  );
  const layout = useMemo(
    () =>
      (graph.data && layoutGraph(graph.data.graph)) ??
      layoutSummary(directory, companyCount),
    [graph.data, directory, companyCount],
  );
  const position = new Map(layout.nodes.map((node) => [node.id, node]));
  return (
    <div
      ref={host}
      className="gd-mini-graph"
      data-source={layout.source}
      aria-hidden="true"
    >
      <svg viewBox={`0 0 ${WIDTH} ${HEIGHT}`} focusable="false">
        <g className="gd-mini-graph__edges">
          {layout.edges.map((edge, index) => {
            const from = position.get(edge.from)!;
            const to = position.get(edge.to)!;
            const middle = [
              (from.x + to.x) / 2 - (to.y - from.y) * 0.17,
              (from.y + to.y) / 2 + (to.x - from.x) * 0.17,
            ];
            return (
              <path
                key={edge.id}
                className={`gd-mini-edge tone-${edge.tone}`}
                style={{ "--i": index } as CSSProperties}
                d={`M${from.x},${from.y} Q${middle[0]},${middle[1]} ${to.x},${to.y}`}
                pathLength={1}
              />
            );
          })}
        </g>
        <g className="gd-mini-graph__nodes">
          {layout.nodes.map((node, index) => (
            <g
              key={node.id}
              className={`gd-mini-node kind-${node.kind} tone-${node.tone}`}
              style={
                {
                  "--i": index,
                  transformOrigin: `${node.x}px ${node.y}px`,
                } as CSSProperties
              }
            >
              {node.kind === "company" ? (
                <rect
                  x={node.x - 5.5}
                  y={node.y - 5.5}
                  width={11}
                  height={11}
                  rx={3.2}
                />
              ) : (
                <circle
                  cx={node.x}
                  cy={node.y}
                  r={node.kind === "person" ? 6.5 : 5}
                />
              )}
            </g>
          ))}
        </g>
      </svg>
    </div>
  );
}
