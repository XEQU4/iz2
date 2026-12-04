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

const WIDTH = 168;
const HEIGHT = 92;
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

/** Companies on an ellipse around the centre, starting on the left. */
function ring(count: number) {
  const cx = WIDTH / 2;
  const cy = HEIGHT / 2;
  if (count === 1) return [{ x: cx, y: cy }];
  if (count === 2)
    return [
      { x: 22, y: cy + 12 },
      { x: WIDTH - 22, y: cy - 12 },
    ];
  return Array.from({ length: count }, (_, index) => {
    const angle = Math.PI + (index / count) * Math.PI * 2;
    return {
      x: cx + Math.cos(angle) * (WIDTH / 2 - 16),
      y: cy + Math.sin(angle) * (HEIGHT / 2 - 12),
    };
  });
}

/**
 * Lay out the saved graph: companies on a ring, each person or contact at the
 * centre of the companies it links, pulled toward the middle and spread apart
 * when several land on the same spot. Deterministic for the same graph.
 */
export function layoutGraph(graph: GraphResponse["graph"]): MiniLayout | null {
  const companies = graph.nodes
    .filter((node) => node.kind === "company")
    .slice(0, MAX_COMPANIES);
  if (!companies.length) return null;
  const placed = new Map<string, MiniNode>();
  ring(companies.length).forEach((point, index) => {
    const node = companies[index];
    placed.set(node.id, {
      id: node.id,
      kind: "company",
      tone: "company",
      ...point,
    });
  });
  const neighbours = new Map<string, Set<string>>();
  for (const link of graph.links) {
    const pairs: [string, string][] = [
      [link.source, link.target],
      [link.target, link.source],
    ];
    for (const [from, to] of pairs) {
      if (!placed.has(to) || placed.has(from)) continue;
      if (!neighbours.has(from)) neighbours.set(from, new Set());
      neighbours.get(from)!.add(to);
    }
  }
  const linked = graph.nodes
    .filter((node) => node.kind !== "company" && neighbours.has(node.id))
    .slice(0, MAX_LINKED);
  const spots = new Map<string, number>();
  let bowed = 0;
  const cx = WIDTH / 2;
  const cy = HEIGHT / 2;
  for (const node of linked) {
    const around = [...neighbours.get(node.id)!].map((id) => placed.get(id)!);
    let x = around.reduce((sum, item) => sum + item.x, 0) / around.length;
    let y = around.reduce((sum, item) => sum + item.y, 0) / around.length;
    // A node linking a single company sits just inside it.
    const pull = around.length === 1 ? 0.32 : 0.12;
    x += (cx - x) * pull;
    y += (cy - y) * pull;
    // With two companies everything else would sit on one line: bow the
    // linked nodes alternately above and below it.
    if (companies.length <= 2) {
      const order = bowed++;
      y += (order % 2 ? 1 : -1) * (10 + 7 * Math.floor(order / 2));
    }
    const key = `${Math.round(x / 8)}:${Math.round(y / 8)}`;
    const seen = spots.get(key) ?? 0;
    spots.set(key, seen + 1);
    if (seen) y += (seen % 2 ? 1 : -1) * Math.ceil(seen / 2) * 11;
    const edge = graph.links.find(
      (link) => link.source === node.id || link.target === node.id,
    );
    placed.set(node.id, {
      id: node.id,
      kind: node.kind === "person" ? "person" : "contact",
      tone:
        node.kind === "person"
          ? "person"
          : toneOf(node.contact_type ?? edge?.type),
      x,
      y: Math.min(HEIGHT - 6, Math.max(6, y)),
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
  const nodes: MiniNode[] = ring(count).map((point, index) => ({
    id: ids[index],
    kind: "company",
    tone: "company",
    ...point,
  }));
  const reasons: ClusterConnectionType[] = directory?.reasons.length
    ? directory.reasons.map((reason) => reason.type)
    : ["address"];
  const edges: MiniEdge[] = [];
  reasons.slice(0, 3).forEach((type, index, all) => {
    const id = `hub-${type}`;
    const offset = (index - (all.length - 1) / 2) * 16;
    nodes.push({
      id,
      kind: "hub",
      tone: toneOf(type === "mixed_roles" ? "owner" : type),
      x: WIDTH / 2 + offset,
      y: HEIGHT / 2 + (index % 2 ? 8 : -4),
    });
    for (const company of ids)
      edges.push({
        id: `${id}-${company}`,
        from: id,
        to: company,
        tone: toneOf(type === "mixed_roles" ? "owner" : type),
      });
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
            return (
              <line
                key={edge.id}
                className={`gd-mini-edge tone-${edge.tone}`}
                style={{ "--i": index } as CSSProperties}
                x1={from.x}
                y1={from.y}
                x2={to.x}
                y2={to.y}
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
              <circle
                cx={node.x}
                cy={node.y}
                r={
                  node.kind === "company"
                    ? 4.4
                    : node.kind === "hub"
                      ? 3.6
                      : 2.8
                }
              />
            </g>
          ))}
        </g>
      </svg>
    </div>
  );
}
