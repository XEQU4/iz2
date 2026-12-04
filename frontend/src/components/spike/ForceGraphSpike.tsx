import { useEffect, useMemo, useRef, useState } from "react";
import ForceGraph2D, {
  type ForceGraphMethods,
  type LinkObject,
  type NodeObject,
} from "react-force-graph-2d";
import type { GraphEdge, GraphNode, GraphPayload } from "../../lib/types";

/**
 * SPIKE (not for master): the group graph drawn with react-force-graph-2d on
 * a canvas. Same saved nodes and edges as GraphExplorer; style is derived from
 * the data (kind, contact type, degree, relationship type, verification).
 * Keyboard access, saved views, pins, filters and export are deliberately not
 * ported; see docs/GRAPH_SPIKE.md on the spike branch.
 */

type SpikeNode = NodeObject<GraphNode & { degree: number }>;
type SpikeLink = LinkObject<
  SpikeNode,
  Omit<GraphEdge, "source" | "target"> & { source: string; target: string }
>;

/** Same relationship colours as the D3 graph (graph.css tokens). */
export const RELATIONSHIP_COLOURS: Record<string, string> = {
  director: "#60a5fa",
  owner: "#a78bfa",
  address: "#fbbf24",
  phone: "#2dd4bf",
  email: "#f472b6",
};
const KIND_COLOURS: Record<string, string> = {
  company: "#3b82f6",
  person: "#a78bfa",
  contact: "#38bdf8",
};
const DIM = "rgba(120, 134, 156, 0.18)";

function nodeColour(node: SpikeNode): string {
  if (node.kind === "contact" && node.contact_type)
    return RELATIONSHIP_COLOURS[node.contact_type] ?? KIND_COLOURS.contact;
  return KIND_COLOURS[node.kind] ?? "#94a3b8";
}

/** Radius grows with degree, so hubs (shared contacts, directors) stand out. */
export function nodeRadius(node: { kind: string; degree: number }): number {
  const base = node.kind === "company" ? 5 : 3.5;
  return base + Math.min(9, Math.sqrt(node.degree) * 1.6);
}

export function toForceData(graph: GraphPayload) {
  const degree = new Map<string, number>();
  for (const edge of graph.links) {
    degree.set(edge.source, (degree.get(edge.source) ?? 0) + 1);
    degree.set(edge.target, (degree.get(edge.target) ?? 0) + 1);
  }
  // force-graph mutates nodes and links; never hand it the saved payload.
  const nodes: SpikeNode[] = graph.nodes.map((node) => ({
    ...node,
    degree: degree.get(node.id) ?? 0,
  }));
  const links: SpikeLink[] = graph.links.map((edge) => ({ ...edge }));
  return { nodes, links };
}

function endpoint(value: unknown): string {
  return typeof value === "object" && value !== null
    ? String((value as SpikeNode).id)
    : String(value);
}

export function ForceGraphSpike({
  graph,
  height = 560,
  particles = true,
  onFrame,
}: {
  graph: GraphPayload;
  height?: number;
  particles?: boolean;
  /** Called on every rendered frame; used by the FPS benchmark only. */
  onFrame?: () => void;
}) {
  const data = useMemo(() => toForceData(graph), [graph]);
  const wrapper = useRef<HTMLDivElement>(null);
  const fg = useRef<ForceGraphMethods<SpikeNode, SpikeLink> | undefined>(
    undefined,
  );
  const [width, setWidth] = useState(800);
  const [hover, setHover] = useState<string | null>(null);
  const reduced =
    typeof window !== "undefined" &&
    (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ||
      document.documentElement.dataset.motion === "off");

  const neighbours = useMemo(() => {
    const map = new Map<string, Set<string>>();
    for (const link of data.links) {
      const a = endpoint(link.source),
        b = endpoint(link.target);
      if (!map.has(a)) map.set(a, new Set());
      if (!map.has(b)) map.set(b, new Set());
      map.get(a)!.add(b);
      map.get(b)!.add(a);
    }
    return map;
  }, [data]);
  const lit = (id: string) =>
    hover === null || id === hover || !!neighbours.get(hover)?.has(id);
  const litLink = (link: SpikeLink) =>
    hover === null ||
    endpoint(link.source) === hover ||
    endpoint(link.target) === hover;

  useEffect(() => {
    const element = wrapper.current;
    if (!element) return;
    const observer = new ResizeObserver(([entry]) =>
      setWidth(Math.max(320, Math.floor(entry.contentRect.width))),
    );
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  return (
    <div
      ref={wrapper}
      className="force-graph-spike"
      style={{ width: "100%", height }}
    >
      <ForceGraph2D<SpikeNode, SpikeLink>
        ref={fg}
        graphData={data}
        width={width}
        height={height}
        backgroundColor="#0a1019"
        cooldownTicks={300}
        warmupTicks={data.nodes.length > 200 ? 40 : 0}
        onEngineStop={() => {
          fg.current?.zoomToFit(400, 40);
          // Spike only: publish the best-connected node's screen position so
          // the screenshot script can hover it.
          window.setTimeout(() => {
            const hub = [...data.nodes].sort((a, b) => b.degree - a.degree)[0];
            const point =
              hub && fg.current?.graph2ScreenCoords(hub.x ?? 0, hub.y ?? 0);
            if (point && wrapper.current)
              wrapper.current.dataset.hub = `${point.x},${point.y}`;
          }, 600);
        }}
        nodeRelSize={1}
        nodeVal={(node) => nodeRadius(node) ** 2}
        nodeLabel={(node) => node.name}
        onNodeHover={(node) => setHover(node ? String(node.id) : null)}
        nodeCanvasObjectMode={() => "replace"}
        nodeCanvasObject={(node, ctx, scale) => {
          const r = nodeRadius(node);
          const on = lit(String(node.id));
          const x = node.x ?? 0,
            y = node.y ?? 0;
          ctx.beginPath();
          if (node.kind === "company") {
            // Hexagon for companies, circles for people and contacts.
            for (let i = 0; i < 6; i++) {
              const angle = (Math.PI / 3) * i - Math.PI / 6;
              ctx.lineTo(x + r * Math.cos(angle), y + r * Math.sin(angle));
            }
            ctx.closePath();
          } else ctx.arc(x, y, r, 0, 2 * Math.PI);
          ctx.fillStyle = on ? nodeColour(node) : DIM;
          ctx.fill();
          if (node.kind === "person" && node.identity_verified) {
            // Verified identity: an outer ring, not only a colour.
            ctx.lineWidth = 1.4 / scale;
            ctx.strokeStyle = on ? "#eaf0f8" : DIM;
            ctx.beginPath();
            ctx.arc(x, y, r + 2.2, 0, 2 * Math.PI);
            ctx.stroke();
          }
          if (node.id === hover) {
            ctx.lineWidth = 2 / scale;
            ctx.strokeStyle = "#eaf0f8";
            ctx.stroke();
          }
          // Labels only when zoomed in or for the hovered neighbourhood.
          if (scale > 1.6 || (hover !== null && on)) {
            const label =
              node.name.length > 28 ? node.name.slice(0, 27) + "…" : node.name;
            const size = Math.max(10 / scale, 2.5);
            ctx.font = `${size}px Manrope, sans-serif`;
            ctx.textAlign = "center";
            ctx.textBaseline = "top";
            ctx.fillStyle = on ? "#c9d6e8" : DIM;
            ctx.fillText(label, x, y + r + 2);
          }
        }}
        nodePointerAreaPaint={(node, colour, ctx) => {
          ctx.fillStyle = colour;
          ctx.beginPath();
          ctx.arc(
            node.x ?? 0,
            node.y ?? 0,
            nodeRadius(node) + 2,
            0,
            2 * Math.PI,
          );
          ctx.fill();
        }}
        linkColor={(link) =>
          litLink(link) ? (RELATIONSHIP_COLOURS[link.type] ?? "#64748b") : DIM
        }
        linkWidth={(link) => (hover !== null && litLink(link) ? 2.4 : 1)}
        // As in the D3 legend: roles solid, weak shared contacts dashed.
        linkLineDash={(link) =>
          link.type === "director" || link.type === "owner" ? null : [3, 3]
        }
        linkDirectionalParticles={(link) =>
          !particles || reduced ? 0 : hover === null ? 1 : litLink(link) ? 3 : 0
        }
        linkDirectionalParticleWidth={(link) => (litLink(link) ? 2.6 : 0)}
        linkDirectionalParticleSpeed={0.006}
        linkDirectionalParticleColor={(link) =>
          RELATIONSHIP_COLOURS[link.type] ?? "#94a3b8"
        }
        onRenderFramePost={onFrame ? () => onFrame() : undefined}
      />
    </div>
  );
}
