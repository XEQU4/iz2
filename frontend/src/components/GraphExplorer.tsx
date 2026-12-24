import {
  BookmarkIcon,
  ChevronDownIcon,
  CircleHelpIcon,
  DownloadIcon,
  ImageDownIcon,
  InfoIcon,
  LockIcon,
  LockOpenIcon,
  Maximize2Icon,
  Minimize2Icon,
  RefreshCwIcon,
  RotateCcwIcon,
  ScanIcon,
  SearchIcon,
  XIcon,
  ZoomInIcon,
  ZoomOutIcon,
  BriefcaseBusinessIcon,
  FileSignatureIcon,
  MailIcon,
  MapPinIcon,
  SmartphoneIcon,
  UserIcon,
  SlidersHorizontalIcon,
  type LucideIcon,
} from "lucide-react";
import { useI18n, translate, type MessageValues } from "../i18n";
import { useEffect, useId, useMemo, useRef, useState } from "react";
import * as d3 from "d3";
import { apiFetch, ApiError, getJson, queryPath } from "../lib/api";
import {
  displayedDocument,
  explanationLanguageNote,
  SAVED_EXPLANATION_ID,
} from "../lib/explanations";
import type {
  ContractLayer,
  AnalysisSnapshot,
  Explanation,
  GraphEdge,
  GraphNode,
  GraphResponse,
  GraphView,
  ViewPayload,
} from "../lib/types";
import { useSession } from "./Session";
import { Popover } from "./controls/Popover";
import {
  edgeValueText,
  findingLabel,
  strengthLabel,
} from "../lib/evidenceLabels";
import {
  formatCompactMoney,
  formatCount,
  formatMoney,
  formatTextAmounts,
} from "../lib/utils";
import { useDecorationActive } from "./motion/useDecorationActive";
import "./graph.css";

/** A plain strength label for one saved edge; the exact value stays in the inspector. */
function edgeStrength(confidence: string) {
  return translate(strengthLabel(confidence) ?? "Evidence");
}

/** Tooltip for a line: evidence strength, or the contract layer's totals. */
function edgeTooltip(edge: {
  type: string;
  value: string;
  confidence: string;
  contracts?: number;
  amount?: string;
}) {
  if (edge.type === "contract")
    return translate("Contracts: {count} · {amount}", {
      count: formatCount(edge.contracts ?? 0),
      amount: formatCompactMoney(edge.amount ?? null),
    });
  return translate("{type}: {value} · {strength}", {
    type: translate(edge.type),
    value: edge.value,
    strength: edgeStrength(edge.confidence),
  });
}

export type ContractLayerMode = "off" | "amount" | "count";

/**
 * The saved graph plus the optional contract layer: customer nodes and one
 * supplier-customer line per pair, its width by amount or by number of
 * contracts. The layer is never part of the saved graph, its paths or its
 * relationships between suppliers.
 */
export function withContractLayer(
  response: GraphResponse,
  layer: ContractLayer | null,
  mode: ContractLayerMode,
): GraphResponse {
  if (mode === "off" || !layer || !layer.links.length) return response;
  const known = new Set(response.graph.nodes.map((node) => node.id));
  const measure = (row: { contracts: number; amount: string }) =>
    mode === "amount" ? Math.max(0, Number(row.amount) || 0) : row.contracts;
  const largest = Math.max(1e-9, ...layer.links.map(measure));
  const customers: GraphNode[] = layer.customers
    .filter((customer) => !known.has(customer.id))
    .map((customer) => ({
      id: customer.id,
      kind: "customer",
      name: customer.name,
      bin: customer.bin,
    }));
  const ids = new Set([...known, ...customers.map((node) => node.id)]);
  const links: GraphEdge[] = layer.links
    .filter((row) => ids.has(row.source) && ids.has(row.target))
    .map((row) => ({
      id: row.id,
      source: row.source,
      target: row.target,
      type: "contract",
      value: translate("{count} contracts · {amount}", {
        count: formatCount(row.contracts),
        amount: formatCompactMoney(row.amount),
      }),
      company_id: row.supplier_id,
      confidence: "",
      valid_from: null,
      valid_until: null,
      temporal_status: "",
      evidence: [],
      limitations: [layer.limitation],
      contracts: row.contracts,
      amount: row.amount,
      // Square-root scale: area-like, so one large contract does not hide the rest.
      weight: 1.5 + 6.5 * Math.sqrt(measure(row) / largest),
    }));
  return {
    ...response,
    graph: {
      nodes: [...response.graph.nodes, ...customers],
      links: [...response.graph.links, ...links],
    },
  };
}

export const RELATIONSHIPS = [
  "director",
  "owner",
  "address",
  "phone",
  "email",
] as const;
type Relationship = (typeof RELATIONSHIPS)[number];
type Node = GraphNode & d3.SimulationNodeDatum & { pinned?: boolean };
type Edge = Omit<GraphEdge, "source" | "target"> & d3.SimulationLinkDatum<Node>;
type Path = { nodes: string[]; edges: string[] };
/** Company facts from the saved analysis of this exact graph snapshot. */
export type CompanyFlags = {
  registerListed: number[];
  /** Companies found in the KGD lists of unreliable taxpayers. */
  kgdListed?: number[];
  asOf: string;
};
/**
 * Saved results shown in the evidence panel while nothing is selected. The
 * analysis must belong to the same graph snapshot; it is never recalculated here.
 */
export type GraphOverview = {
  analysis: AnalysisSnapshot | null | undefined;
  explanation: Explanation | null;
};
type Adjacent = { node: string; edge: Edge };
const idOf = (node: string | number | Node) =>
  typeof node === "object" ? node.id : String(node);
/** Graphs up to this size settle in one call (under ~90 ms on a laptop CPU). */
export const SYNC_SETTLE_NODES = 150;
/** Per-frame budget for settling larger graphs without blocking input. */
const SETTLE_FRAME_MS = 12;
const nodeX = (node: Node) => node.x ?? 0;
const nodeY = (node: Node) => node.y ?? 0;

// Keep the original key so anonymous views survive the React migration.
export const graphStorageKey = (cluster: string) =>
  `grafzakup.graph-view.v1.${cluster}`;

export function sanitizeView(value: unknown): ViewPayload | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const source = value as Record<string, unknown>,
    result: ViewPayload = {};
  if (
    source.positions &&
    typeof source.positions === "object" &&
    !Array.isArray(source.positions)
  ) {
    result.positions = {};
    for (const [id, raw] of Object.entries(source.positions)) {
      if (!raw || typeof raw !== "object" || Array.isArray(raw)) continue;
      const item = raw as Record<string, unknown>;
      if (
        typeof item.x === "number" &&
        typeof item.y === "number" &&
        Number.isFinite(item.x) &&
        Number.isFinite(item.y) &&
        Math.abs(item.x) <= 1e6 &&
        Math.abs(item.y) <= 1e6
      )
        result.positions[id] = {
          x: item.x,
          y: item.y,
          pinned: item.pinned === true,
        };
    }
  }
  if (source.zoom && typeof source.zoom === "object") {
    const zoom = source.zoom as Record<string, unknown>;
    if (
      typeof zoom.x === "number" &&
      typeof zoom.y === "number" &&
      typeof zoom.k === "number" &&
      [zoom.x, zoom.y, zoom.k].every(Number.isFinite) &&
      Math.abs(zoom.x) <= 1e7 &&
      Math.abs(zoom.y) <= 1e7 &&
      zoom.k >= 0.05 &&
      zoom.k <= 8
    )
      result.zoom = { x: zoom.x, y: zoom.y, k: zoom.k };
  }
  if (Array.isArray(source.filters))
    result.filters = [
      ...new Set(
        source.filters.filter(
          (item): item is Relationship =>
            typeof item === "string" &&
            RELATIONSHIPS.includes(item as Relationship),
        ),
      ),
    ];
  if (typeof source.selected === "string" || source.selected === null)
    result.selected = source.selected;
  if (typeof source.frozen === "boolean") result.frozen = source.frozen;
  return result;
}

export function wrappedLabel(
  value: string,
  width = 24,
  maxLines = 3,
): string[] {
  const words = String(value)
    .split(/\s+/)
    .flatMap((word) => {
      const chars = Array.from(word),
        chunks = [];
      for (let index = 0; index < chars.length; index += width)
        chunks.push(chars.slice(index, index + width).join(""));
      return chunks;
    });
  const lines = [""];
  for (const word of words) {
    if (lines.at(-1) && lines.at(-1)!.length + word.length + 1 > width)
      lines.push("");
    lines[lines.length - 1] += (lines.at(-1) ? " " : "") + word;
  }
  return lines.length > maxLines
    ? [
        ...lines.slice(0, maxLines - 1),
        lines[maxLines - 1].slice(0, width - 1) + "…",
      ]
    : lines;
}

export function adjacency(
  nodes: Node[],
  links: Edge[],
  filters: readonly string[] = RELATIONSHIPS,
): Map<string, Adjacent[]> {
  const map = new Map<string, Adjacent[]>(nodes.map((node) => [node.id, []]));
  for (const edge of links) {
    if (!filters.includes(edge.type)) continue;
    const from = idOf(edge.source),
      to = idOf(edge.target);
    if (map.has(from) && map.has(to)) {
      map.get(from)!.push({ node: to, edge });
      map.get(to)!.push({ node: from, edge });
    }
  }
  return map;
}

export function shortestPath(
  nodes: Node[],
  links: Edge[],
  from: string,
  to: string,
  filters: readonly string[] = RELATIONSHIPS,
): Path | null {
  const map = adjacency(nodes, links, filters);
  if (!map.has(from) || !map.has(to)) return null;
  const previous = new Map<string, { from: string; edge: string } | null>([
      [from, null],
    ]),
    queue = [from];
  for (let index = 0; index < queue.length && !previous.has(to); index++) {
    for (const item of map.get(queue[index])!) {
      if (!previous.has(item.node)) {
        previous.set(item.node, { from: queue[index], edge: item.edge.id });
        queue.push(item.node);
      }
    }
  }
  if (!previous.has(to)) return null;
  const path: Path = { nodes: [to], edges: [] };
  while (path.nodes[0] !== from) {
    const step = previous.get(path.nodes[0])!;
    path.edges.unshift(step.edge);
    path.nodes.unshift(step.from);
  }
  return path;
}

export function restorePositions(
  nodes: Node[],
  links: Edge[],
  payload: ViewPayload | null,
): void {
  const positions = payload?.positions ?? {},
    byId = new Map(nodes.map((node) => [node.id, node]));
  const saved = new Set<string>(),
    neighbours = adjacency(nodes, links);
  for (const node of nodes) {
    const position = positions[node.id];
    if (
      position &&
      Number.isFinite(position.x) &&
      Number.isFinite(position.y) &&
      Math.abs(position.x) <= 1e6 &&
      Math.abs(position.y) <= 1e6
    ) {
      Object.assign(node, {
        x: position.x,
        y: position.y,
        pinned: position.pinned === true,
      });
      saved.add(node.id);
    }
  }
  const grid = new Map<string, Node[]>(),
    spacing = 250;
  const cell = (x: number, y: number) =>
    `${Math.floor(x / spacing)}:${Math.floor(y / spacing)}`;
  const record = (node: Node) => {
    const key = cell(nodeX(node), nodeY(node));
    grid.set(key, [...(grid.get(key) ?? []), node]);
  };
  const crowded = (x: number, y: number) => {
    const cx = Math.floor(x / spacing),
      cy = Math.floor(y / spacing);
    for (let dx = -1; dx <= 1; dx++)
      for (let dy = -1; dy <= 1; dy++) {
        if (
          (grid.get(`${cx + dx}:${cy + dy}`) ?? []).some(
            (node) => Math.hypot(x - nodeX(node), y - nodeY(node)) < spacing,
          )
        )
          return true;
      }
    return false;
  };
  nodes.filter((node) => saved.has(node.id)).forEach(record);
  nodes.forEach((node, index) => {
    if (saved.has(node.id)) return;
    const anchors = (neighbours.get(node.id) ?? [])
      .filter((item) => saved.has(item.node))
      .map((item) => byId.get(item.node)!);
    const centreX = anchors.length
      ? anchors.reduce((sum, item) => sum + nodeX(item), 0) / anchors.length
      : 0;
    const centreY = anchors.length
      ? anchors.reduce((sum, item) => sum + nodeY(item), 0) / anchors.length
      : 0;
    for (let attempt = 0; attempt < 48; attempt++) {
      const angle = index * 2.399963 + attempt * 0.618;
      const radius =
        (anchors.length ? 300 : Math.max(180, Math.sqrt(index + 1) * 120)) +
        Math.floor(attempt / 8) * 160;
      node.x = centreX + Math.cos(angle) * radius;
      node.y = centreY + Math.sin(angle) * radius;
      if (!crowded(nodeX(node), nodeY(node))) break;
    }
    node.pinned = false;
    record(node);
  });
}

export function safeGraphLink(value: unknown): string | null {
  if (typeof value !== "string" || /[\s\u0000-\u001f\u007f\\]/.test(value))
    return null;
  if (value.startsWith("/") && !value.startsWith("//")) return value;
  try {
    const url = new URL(value);
    return url.protocol === "https:" && !url.username && !url.password
      ? value
      : null;
  } catch {
    return null;
  }
}

type LabelBox = {
  id: string;
  x: number;
  y: number;
  w: number;
  h: number;
  priority: number;
  /** Obstacles such as node cards: always kept, never hidden. */
  fixed?: boolean;
};
/**
 * Greedy label decluttering: higher-priority labels are placed first and a
 * label that would overlap an already placed one is hidden. The edge itself
 * stays visible and inspectable. Grid buckets keep this linear for large graphs.
 */
export function overlappingLabels(items: LabelBox[], cell = 96): Set<string> {
  const order = [...items].sort(
    (a, b) => Number(!!b.fixed) - Number(!!a.fixed) || b.priority - a.priority,
  );
  const grid = new Map<string, LabelBox[]>();
  const hidden = new Set<string>();
  for (const item of order) {
    const x0 = Math.floor((item.x - item.w / 2) / cell),
      x1 = Math.floor((item.x + item.w / 2) / cell),
      y0 = Math.floor((item.y - item.h / 2) / cell),
      y1 = Math.floor((item.y + item.h / 2) / cell);
    const keys: string[] = [];
    for (let gx = x0; gx <= x1; gx++)
      for (let gy = y0; gy <= y1; gy++) keys.push(`${gx}:${gy}`);
    const clash = keys.some((key) =>
      (grid.get(key) ?? []).some(
        (other) =>
          Math.abs(other.x - item.x) * 2 < other.w + item.w &&
          Math.abs(other.y - item.y) * 2 < other.h + item.h,
      ),
    );
    if (clash && !item.fixed) {
      hidden.add(item.id);
      continue;
    }
    for (const key of keys) {
      const bucket = grid.get(key);
      if (bucket) bucket.push(item);
      else grid.set(key, [item]);
    }
  }
  return hidden;
}

/**
 * Places edge labels among fixed obstacles (node shapes and name cards). Each
 * label tries its candidate points in order (the curve's middle first, then
 * points further along it) and takes the first one that touches nothing already
 * placed; a label with no free candidate is hidden. Higher priority goes first.
 */
export function placeLabels(
  fixed: LabelBox[],
  labels: (LabelBox & { candidates: [number, number][] })[],
  cell = 96,
): { hidden: Set<string>; chosen: Map<string, number> } {
  const grid = new Map<string, LabelBox[]>();
  const keysFor = (item: LabelBox) => {
    const keys: string[] = [];
    for (
      let gx = Math.floor((item.x - item.w / 2) / cell);
      gx <= Math.floor((item.x + item.w / 2) / cell);
      gx++
    )
      for (
        let gy = Math.floor((item.y - item.h / 2) / cell);
        gy <= Math.floor((item.y + item.h / 2) / cell);
        gy++
      )
        keys.push(`${gx}:${gy}`);
    return keys;
  };
  const add = (item: LabelBox) => {
    for (const key of keysFor(item)) {
      const bucket = grid.get(key);
      if (bucket) bucket.push(item);
      else grid.set(key, [item]);
    }
  };
  const clashes = (item: LabelBox) =>
    keysFor(item).some((key) =>
      (grid.get(key) ?? []).some(
        (other) =>
          Math.abs(other.x - item.x) * 2 < other.w + item.w &&
          Math.abs(other.y - item.y) * 2 < other.h + item.h,
      ),
    );
  fixed.forEach(add);
  const hidden = new Set<string>();
  const chosen = new Map<string, number>();
  const order = [...labels].sort((a, b) => b.priority - a.priority);
  for (const label of order) {
    const index = label.candidates.findIndex(
      ([x, y]) => !clashes({ ...label, x, y }),
    );
    if (index < 0) {
      hidden.add(label.id);
      continue;
    }
    const [x, y] = label.candidates[index];
    chosen.set(label.id, index);
    add({ ...label, x, y });
  }
  return { hidden, chosen };
}

/** Points along a relationship line tried for its label, middle first. */
export const EDGE_LABEL_STOPS = [0.5, 0.38, 0.62, 0.28, 0.72] as const;
/** Clear space kept around name cards and node rings in the layout. */
export const CARD_GAP = 6;
/** Stages narrower than this shorten node names to NARROW_NAME_LIMIT characters. */
export const NARROW_STAGE = 520;
/** Space between a node and the name under it. */
const CARD_DROP = 5;
export const NARROW_NAME_LIMIT = 20;

/** Icons on the nodes, drawn on a 24 x 24 grid like the rest of the interface. */
const NODE_ICONS: Record<string, string> = {
  company:
    "M4 21V5a1 1 0 0 1 1-1h9a1 1 0 0 1 1 1v16M15 10h4a1 1 0 0 1 1 1v10M2 21h20M8 8h3M8 12h3M8 16h3",
  person: "M12 12a4 4 0 1 0 0-8a4 4 0 0 0 0 8zM4 21a8 8 0 0 1 16 0",
  address:
    "M12 21s7-6.2 7-11.5a7 7 0 0 0-14 0C5 14.8 12 21 12 21zM12 12a2.5 2.5 0 1 0 0-5a2.5 2.5 0 0 0 0 5z",
  phone:
    "M8 3h8a1 1 0 0 1 1 1v16a1 1 0 0 1-1 1H8a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1zM11 18h2",
  email:
    "M4 6h16a1 1 0 0 1 1 1v10a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1zM3.5 7.5L12 13l8.5-5.5",
  customer: "M12 3l8 5H4zM6 8v9M10 8v9M14 8v9M18 8v9M4 20h16",
};

/** Companies and customers are rounded squares, shared facts are circles. */
function squarePath(r: number): string {
  const side = r * 0.9,
    corner = side * 0.56,
    edge = 2 * (side - corner);
  const turn = (x: number, y: number) =>
    `a${corner.toFixed(2)},${corner.toFixed(2)} 0 0 1 ${x.toFixed(2)},${y.toFixed(2)}`;
  return `M${(corner - side).toFixed(2)},${(-side).toFixed(2)}h${edge.toFixed(2)}${turn(corner, corner)}v${edge.toFixed(2)}${turn(-corner, corner)}h${(-edge).toFixed(2)}${turn(-corner, -corner)}v${(-edge).toFixed(2)}${turn(corner, -corner)}z`;
}

function circlePath(r: number): string {
  return `M${-r},0a${r},${r} 0 1,0 ${2 * r},0a${r},${r} 0 1,0 ${-2 * r},0`;
}

/** One-line node names; the full name stays in the title and accessible label. */
export function shortName(name: string, limit = 30): string {
  const characters = Array.from(name.trim());
  return characters.length > limit
    ? characters
        .slice(0, limit - 1)
        .join("")
        .trimEnd() + "…"
    : characters.join("");
}

/** A privacy-masked contact is saved under its generic English label; show it translated. */
function nodeName(node: GraphNode): string {
  return node.kind === "contact" &&
    /^shared (phone|email|address)$/i.test(node.name.trim())
    ? translate(node.name.trim())
    : node.name;
}

/** Catalogue words in capitals read as a caption; only the first letter stays. */
const caption = (text: string) =>
  text.charAt(0).toUpperCase() + text.slice(1).toLowerCase();

function nodeMeta(node: GraphNode): string {
  if (node.kind === "customer")
    return `${caption(translate("CUSTOMER"))} · ${translate("BIN")} ${node.bin ?? translate("unknown")}`;
  return node.kind === "company"
    ? `${translate("BIN")} ${node.bin ?? translate("unknown")}`
    : node.kind === "person"
      ? caption(translate("IDENTITY VERIFIED"))
      : `${caption(translate(node.contact_type ?? "contact"))} · ${translate("WEAK EVIDENCE").toLowerCase()}`;
}

function labelCardWidth(name: string, meta: string): number {
  return Math.round(
    Math.min(
      290,
      Math.max(
        Array.from(name).length * 7.6,
        Array.from(meta).length * 6.9,
        48,
      ) + 24,
    ),
  );
}

/** Height kept free at the top of the canvas for the legend. */
export const GRAPH_OVERLAY_TOP = 60;
/** Height kept free at the bottom of the canvas for the view controls. */
export const GRAPH_CONTROLS_RESERVE = 56;
/** Space kept around node shapes when fitting. */
export const FIT_MARGIN = 36;
/** Small groups stay at a readable size instead of filling the canvas. */
export const FIT_MAX_SCALE = 1.6;
/** A saved view showing the graph smaller than this share of Fit is refitted. */
export const SAVED_VIEW_MIN_FIT_SHARE = 0.5;
/** Small graphs always open fitted: a saved camera only hides them in a corner. */
export const SAVED_VIEW_FIT_NODES = 12;
/**
 * Above this size the graph drops decoration that costs more than it shows:
 * the intro and the quadratic label force
 * (circles still collide). Particles then run only for the focused neighbourhood.
 */
export const LARGE_GRAPH_NODES = 200;
/** Fixed seed for the force layout's jiggle: one saved version, one layout. */
const LAYOUT_SEED = 0.2026;
const LABEL_FORCE_NODES = LARGE_GRAPH_NODES;
/** Intro length: a short fade in place, nodes first, then relationships. */
export const INTRO_MS = 400;
/** Edges carrying a moving particle when every edge would be too many. */
const PARTICLE_LIMIT = 160;
/** How far a link bows out, as a share of its length; the live graphs use the same. */
const LINK_BEND = 0.17;
const WEAK_TYPES = ["address", "phone", "email"];
/** Point at t on the quadratic curve used for every relationship line. */
export function curvePoint(
  [ax, ay, cx, cy, bx, by]: readonly number[],
  t: number,
): [number, number] {
  const u = 1 - t;
  return [
    u * u * ax + 2 * u * t * cx + t * t * bx,
    u * u * ay + 2 * u * t * cy + t * t * by,
  ];
}

/**
 * Keeps node + label-card rectangles apart. Each node spans [x - left, x + right]
 * by [y - up, y + down] (down defaults to up); overlapping pairs are pushed apart along the axis of
 * smaller overlap, mostly vertically, so cards stack instead of covering nodes.
 */
export function labelCollision<N extends d3.SimulationNodeDatum>(
  items: N[],
  extent: (node: N) => [left: number, right: number, up: number, down?: number],
) {
  let boxes: [number, number, number, number?][] = [];
  const force = (alpha: number) => {
    if (items.length > LABEL_FORCE_NODES) return;
    for (let i = 0; i < items.length; i++)
      for (let j = i + 1; j < items.length; j++) {
        const a = items[i],
          b = items[j];
        const [al, ar, au, ad = au] = boxes[i],
          [bl, br, bu, bd = bu] = boxes[j];
        const ax = a.x ?? 0,
          ay = a.y ?? 0,
          bx = b.x ?? 0,
          by = b.y ?? 0;
        const overlapX =
            Math.min(ax + ar, bx + br) - Math.max(ax - al, bx - bl),
          overlapY = Math.min(ay + ad, by + bd) - Math.max(ay - au, by - bu);
        if (overlapX <= 0 || overlapY <= 0) continue;
        if (overlapY < overlapX * 1.5) {
          const shift = (overlapY / 2 + 2) * alpha * (by >= ay ? 1 : -1);
          if (a.fy == null) a.y = ay - shift;
          if (b.fy == null) b.y = by + shift;
        } else {
          const shift = (overlapX / 2 + 2) * alpha * (bx >= ax ? 1 : -1);
          if (a.fx == null) a.x = ax - shift;
          if (b.fx == null) b.x = bx + shift;
        }
      }
  };
  force.initialize = (nodes: N[]) => {
    items = nodes;
    boxes = nodes.map(extent);
  };
  return force;
}

/** Semantic zoom bands: far views hide edge labels and secondary node text. */
/** Inverse label scale below this zoom keeps card text near 10px on screen. */
export const LABEL_MIN_SCREEN_SCALE = 0.75;
export function labelScaleFor(k: number): number {
  if (k >= LABEL_MIN_SCREEN_SCALE) return 1;
  return Math.round(Math.min(3, LABEL_MIN_SCREEN_SCALE / k) * 20) / 20;
}
export function zoomLevel(k: number): "far" | "mid" | "near" {
  return k < 0.45 ? "far" : k < 0.8 ? "mid" : "near";
}

const EXPORT_STYLES = [
  "fill",
  "fill-opacity",
  "stroke",
  "stroke-width",
  "stroke-opacity",
  "stroke-dasharray",
  "stroke-linecap",
  "stroke-linejoin",
  "paint-order",
  "opacity",
  "font-family",
  "font-size",
  "font-weight",
  "letter-spacing",
  "text-transform",
] as const;

/**
 * A standalone SVG of the current viewport. Stylesheet rules do not travel with
 * an exported file, so computed presentation is copied inline; hidden elements,
 * transparent hit targets and animated accents are left out.
 */
export function graphSvgMarkup(
  source: SVGSVGElement,
  width: number,
  height: number,
  notes: string[],
): string {
  const namespace = "http://www.w3.org/2000/svg";
  const w = Math.max(1, Math.round(width)),
    h = Math.max(1, Math.round(height));
  const footer = 18 + notes.length * 16;
  const copy = source.cloneNode(true) as SVGSVGElement;
  const originals = [source, ...source.querySelectorAll<SVGElement>("*")];
  const clones = [copy, ...copy.querySelectorAll<SVGElement>("*")];
  const drop: Element[] = [];
  originals.forEach((element, index) => {
    const clone = clones[index];
    const style = window.getComputedStyle(element);
    if (
      style.display === "none" ||
      element.classList.contains("graph-link-hit") ||
      element.classList.contains("graph-link-glint") ||
      element.classList.contains("graph-particle")
    ) {
      drop.push(clone);
      return;
    }
    const inline = EXPORT_STYLES.map((name) => [
      name,
      style.getPropertyValue(name),
    ])
      .filter(([, value]) => value && value !== "normal")
      .map(([name, value]) => `${name}:${value}`)
      .join(";");
    clone.removeAttribute("class");
    clone.removeAttribute("tabindex");
    clone.removeAttribute("role");
    clone.removeAttribute("aria-pressed");
    if (inline) clone.setAttribute("style", inline);
    else clone.removeAttribute("style");
  });
  drop.forEach((element) => element.remove());
  copy.setAttribute("xmlns", namespace);
  copy.setAttribute("width", String(w));
  copy.setAttribute("height", String(h + footer));
  copy.setAttribute("viewBox", `0 0 ${w} ${h + footer}`);
  // The file keeps the palette of the screen it was saved from.
  const palette = window.getComputedStyle(source);
  const colour = (name: string, fallback: string) =>
    palette.getPropertyValue(name).trim() || fallback;
  const background = document.createElementNS(namespace, "rect");
  background.setAttribute("width", "100%");
  background.setAttribute("height", "100%");
  background.setAttribute("fill", colour("--c-bg", "#ffffff"));
  copy.insertBefore(background, copy.firstChild);
  notes.forEach((note, index) => {
    const text = document.createElementNS(namespace, "text");
    text.setAttribute("x", "16");
    text.setAttribute("y", String(h + 20 + index * 16));
    text.setAttribute("fill", colour("--c-muted", "#5c6165"));
    text.setAttribute("font-family", "Onest, sans-serif");
    text.setAttribute("font-size", "11");
    text.textContent = note;
    copy.append(text);
  });
  return new XMLSerializer().serializeToString(copy);
}

type Controller = {
  fit: () => void;
  reset: () => void;
  restore: () => void;
  freeze: () => void;
  filter: (values: Relationship[]) => void;
  search: (value: string) => Node[];
  select: (id: string) => void;
  clear: () => void;
  collect: () => ViewPayload;
  setSaved: (value: ViewPayload | null) => void;
  setMotion: (allowed: boolean) => void;
  setLanguage: () => void;
  zoomBy: (factor: number) => void;
  exportSvg: () => string;
  setFlags: (value: CompanyFlags | null) => void;
  destroy: () => void;
};

function mountGraph(
  container: HTMLDivElement,
  inspector: HTMLDivElement,
  response: GraphResponse,
  initial: ViewPayload | null,
  report: (message: string, values?: MessageValues) => void,
  onFilters: (values: Relationship[]) => void,
  onFrozen: (frozen: boolean) => void,
  initialMotion: boolean,
  onIdle: (idle: boolean) => void = () => undefined,
): Controller {
  // Sorted by ID with a fixed random source, so the same saved version lays
  // out the same way on every visit, whatever order the API returns.
  const nodes: Node[] = response.graph.nodes
    .map((node) => ({ ...node }))
    .sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  const byId = new Map(nodes.map((node) => [node.id, node]));
  const links: Edge[] = response.graph.links
    .filter((edge) => byId.has(edge.source) && byId.has(edge.target))
    .map((edge) => ({ ...edge }));
  const large = nodes.length > LARGE_GRAPH_NODES;
  // Contract-layer lines are shown whenever the layer is on; relationship
  // filters, paths and neighbourhoods never include them.
  const shown = (edge: Edge) =>
    edge.type === "contract" || filters.includes(edge.type as Relationship);
  container.dataset.graphScale = large ? "large" : "normal";
  const motionQuery = window.matchMedia("(prefers-reduced-motion: reduce)");
  let decorationAllowed = initialMotion;
  let motionMS = decorationAllowed && !motionQuery.matches ? 320 : 0;
  let cameraTarget: d3.ZoomTransform | null = null;
  // Whether the person zoomed or panned since the last automatic placement.
  let userCamera = false;
  let refitted = false;
  let revealed = false;
  let saved = initial,
    selected: string | null = null,
    selectedEdge: string | null = null,
    pathStart: string | null = null,
    path: Path | null = null;
  let flags: CompanyFlags | null = null;
  const listed = (node: Node) =>
    node.kind === "company" &&
    node.company_id != null &&
    !!flags?.registerListed.includes(node.company_id);
  const kgdListed = (node: Node) =>
    node.kind === "company" &&
    node.company_id != null &&
    !!flags?.kgdListed?.includes(node.company_id);
  function nodeLabel(node: Node) {
    return (
      `${translate(node.kind)}: ${node.name}` +
      (listed(node)
        ? ` · ${translate("listed in the register of unscrupulous participants")}`
        : "") +
      (kgdListed(node)
        ? ` · ${translate("listed in KGD lists of unreliable taxpayers")}`
        : "")
    );
  }
  // Narrow stages (phones) shorten names; the full name stays in the node's
  // title, tooltip, accessible label and inspector.
  const nameLimit =
    container.clientWidth > 0 && container.clientWidth < NARROW_STAGE
      ? NARROW_NAME_LIMIT
      : 30;
  // There a name stands under its node: beside it, it would take most of the
  // width and leave the nodes a narrow column.
  const below = nameLimit === NARROW_NAME_LIMIT && !large;
  const cardName = (node: Node) => shortName(nodeName(node), nameLimit);
  // Rendered name widths, where the browser can measure text: the character
  // estimate is short for wide letters such as bold Cyrillic capitals.
  const nameWidths = new Map<string, number>();
  function cardWidth(node: Node) {
    if (below)
      return (
        (nameWidths.get(node.id) ?? Array.from(cardName(node)).length * 7.6) + 8
      );
    let meta = nodeMeta(node);
    if (listed(node)) meta += ` · ${translate("REGISTER")}`;
    if (kgdListed(node)) meta += ` · ${translate("KGD")}`;
    const estimate = labelCardWidth(cardName(node), meta);
    const measured = nameWidths.get(node.id);
    return measured ? Math.max(estimate, Math.ceil(measured) + 24) : estimate;
  }
  const cardHeight = below ? 20 : 40;
  /** How far a node with its name card, drawn at `scale`, reaches each way. */
  function reach(
    node: Node,
    scale: number,
    ring = 0,
  ): [left: number, right: number, up: number, down: number] {
    const r = radius(node),
      edge = r + ring,
      w = cardWidth(node) * scale,
      h = cardHeight * scale;
    return below
      ? [
          Math.max(edge, w / 2),
          Math.max(edge, w / 2),
          edge,
          Math.max(edge, r + CARD_DROP + h),
        ]
      : [
          edge,
          Math.max(edge, r + 10 + w),
          Math.max(edge, h / 2),
          Math.max(edge, h / 2),
        ];
  }
  const cardTransform = (node: Node, scale: number) =>
    (below
      ? `translate(${(-cardWidth(node) * scale) / 2},${radius(node) + CARD_DROP + (cardHeight * scale) / 2})`
      : `translate(${radius(node) + 10},0)`) +
    (scale === 1 ? "" : ` scale(${scale})`);
  // Name cards are drawn this many times larger when the camera zooms out
  // (labelScaleFor); the layout and Fit keep room for that size.
  let cardScale = 1;
  // Whether the current positions came from the automatic layout (true) or a
  // saved view, which keeps its positions.
  let automaticLayout = !saved;
  let frozen = saved ? saved.frozen !== false : false;
  let filters: Relationship[] = saved?.filters
    ? (saved.filters.filter((value) =>
        RELATIONSHIPS.includes(value as Relationship),
      ) as Relationship[])
    : [...RELATIONSHIPS];
  restorePositions(nodes, links, saved);
  const svg = d3
    .select(container)
    .append("svg")
    .attr(
      "aria-label",
      translate("Companies, verified people and shared contacts"),
    );
  // Size follows the number of saved relationships; the busiest node is the hub.
  const degree = new Map<string, number>();
  for (const edge of links.filter((item) => item.type !== "contract"))
    for (const end of [idOf(edge.source), idOf(edge.target)])
      degree.set(end, (degree.get(end) ?? 0) + 1);
  // Hubs: companies or people holding at least three relationships and at
  // least 60 % of the busiest node's count. They are drawn larger and keep
  // their name at far zoom.
  const busiest = Math.max(
    0,
    ...nodes
      .filter((node) => node.kind !== "contact")
      .map((node) => degree.get(node.id) ?? 0),
  );
  const hubs = new Set(
    nodes
      .filter(
        (node) =>
          node.kind !== "contact" &&
          (degree.get(node.id) ?? 0) >= Math.max(3, Math.ceil(busiest * 0.6)),
      )
      .sort((a, b) => (degree.get(b.id) ?? 0) - (degree.get(a.id) ?? 0))
      .slice(0, large ? 12 : 5)
      .map((node) => node.id),
  );
  const radius = (node: Node) => {
    const links = degree.get(node.id) ?? 0;
    if (node.kind === "customer") return 16;
    return node.kind === "contact"
      ? 14 + Math.min(4, Math.sqrt(links) * 1.5)
      : (node.kind === "company" ? 20 : 19) +
          Math.min(12, Math.sqrt(links) * 2.6) +
          (hubs.has(node.id) ? 5 : 0);
  };
  const layer = svg.append("g");
  const tooltip = d3
    .select(container)
    .append("div")
    .attr("class", "graph-tooltip")
    .style("display", "none");
  const zoom = d3
    .zoom<SVGSVGElement, unknown>()
    .extent(() => [
      [0, 0],
      [Math.max(1, container.clientWidth), Math.max(1, container.clientHeight)],
    ])
    .scaleExtent([0.05, 8])
    .on("zoom", (event) => {
      if (event.sourceEvent) {
        cameraTarget = null;
        userCamera = true;
      }
      layer.attr("transform", event.transform);
      // Far views hide secondary text so dense graphs stay readable.
      container.dataset.zoomLevel = zoomLevel(event.transform.k);
      scaleLabels(event.transform.k);
    });
  // Shown labels keep a readable screen size when the graph is zoomed out.
  let labelScale = 1;
  function scaleLabels(k: number) {
    const next = labelScaleFor(k);
    if (next === labelScale || !groups) return;
    labelScale = next;
    scheduleDeclutter();
    groups
      .select<SVGGElement>(".node-label")
      .attr("transform", (node) => cardTransform(node, next));
  }
  svg.call(zoom).on("dblclick.zoom", null);
  const line = layer
    .append("g")
    .selectAll<SVGPathElement, Edge>("path")
    .data(links)
    .join("path")
    .attr(
      "class",
      (edge) =>
        `graph-link edge-${edge.type}${["address", "phone", "email"].includes(edge.type) ? " weak" : ""}`,
    )
    .style("stroke-width", (edge) =>
      edge.type === "contract" ? `${(edge.weight ?? 2).toFixed(1)}px` : null,
    )
    .attr("tabindex", 0)
    .attr("role", "button")
    .attr(
      "aria-label",
      (edge) =>
        `${translate(edge.type)}: ${edgeValueText(edge.type, edge.value)}`,
    )
    .on("click", (_, edge) => inspectEdge(edge))
    .on("keydown", (event: KeyboardEvent, edge) => {
      if (event.key === "Enter" || event.key === " ") {
        event.preventDefault();
        inspectEdge(edge);
      }
    })
    .on("mouseover", (event: MouseEvent, edge) =>
      showTooltip(event, edgeTooltip(edge)),
    )
    .on("mouseout", () => tooltip.style("display", "none"));
  // Wider transparent targets make thin evidence lines easier to inspect.
  const hitLine = layer
    .append("g")
    .attr("aria-hidden", "true")
    .selectAll<SVGPathElement, Edge>("path")
    .data(links)
    .join("path")
    .attr("class", "graph-link-hit")
    .on("click", (_, edge) => inspectEdge(edge))
    .on("mouseover", (event: MouseEvent, edge) =>
      showTooltip(event, edgeTooltip(edge)),
    )
    .on("mouseout", () => tooltip.style("display", "none"));
  const glowLine = layer
    .append("g")
    .attr("aria-hidden", "true")
    .selectAll<SVGPathElement, Edge>("path")
    .data(links)
    .join("path")
    .attr("class", (edge) => `graph-link-glint edge-${edge.type}`)
    .attr("pathLength", 100);
  // One particle per relationship travels from source to target in the
  // relationship colour. Decoration only: hidden from assistive technology and
  // export, stopped with reduced motion or paused workspace motion.
  const particles = layer
    .append("g")
    .attr("class", "graph-particles")
    .attr("aria-hidden", "true")
    .selectAll<SVGCircleElement, Edge>("circle")
    .data(links)
    .join("circle")
    .attr("class", (edge) => `graph-particle edge-${edge.type}`)
    .attr("r", (edge) => (WEAK_TYPES.includes(edge.type) ? 2.2 : 3.4))
    .style("display", "none");
  const edgeLabel = layer
    .append("g")
    .selectAll<SVGGElement, Edge>("g")
    .data(links)
    .join("g")
    .attr("class", (edge) => `graph-edge-label edge-${edge.type}`)
    .on("click", (_, edge) => inspectEdge(edge));
  const labelWidth = (edge: Edge) =>
    Math.max(64, translate(edge.type).length * 7.4 + 16);
  edgeLabel
    .append("rect")
    .attr("x", (edge) => -Math.max(32, translate(edge.type).length * 3.7 + 8))
    .attr("y", -11)
    .attr("width", labelWidth)
    .attr("height", 22)
    .attr("rx", 10);
  edgeLabel
    .append("text")
    .attr("text-anchor", "middle")
    .attr("y", 4)
    .text((edge) => translate(edge.type));
  const groups = layer
    .append("g")
    .selectAll<SVGGElement, Node>("g")
    .data(nodes)
    .join("g")
    .attr(
      "class",
      (node) =>
        `graph-node node-${node.kind}${node.contact_type ? ` edge-${node.contact_type}` : ""}${hubs.has(node.id) ? " node-hub" : ""}`,
    )
    .attr("data-degree", (node) => degree.get(node.id) ?? 0)
    .attr("tabindex", 0)
    .attr("role", "button")
    .attr("data-node-id", (node) => node.id)
    .attr("aria-pressed", "false")
    .attr("aria-label", nodeLabel)
    .on("click", (event: MouseEvent, node) => {
      if (!event.defaultPrevented) {
        selectNode(node.id);
        if (d3.zoomTransform(svg.node()!).k < 0.6) focusNode(node);
      }
    })
    .on("keydown", (event: KeyboardEvent, node) => {
      if (event.key === "Enter" || event.key === " ") {
        event.preventDefault();
        selectNode(node.id);
      }
      if (event.key.toLowerCase() === "p") {
        node.pinned = !node.pinned;
        applyFrozen();
        selectNode(node.id);
      }
    })
    .on("dblclick", (event: MouseEvent, node) => {
      event.preventDefault();
      node.pinned = !node.pinned;
      applyFrozen();
      updateHighlights();
      report(node.pinned ? "Node pinned." : "Node unpinned.");
    })
    .on("mouseover", (event: MouseEvent, node) =>
      showTooltip(event, `${translate(node.kind)}: ${nodeName(node)}`),
    )
    .on("mouseout", () => tooltip.style("display", "none"))
    // Hover or keyboard focus lights the node, its neighbours and their lines.
    .on("mouseenter.hover focus.hover", (_, node) => setHover(node.id))
    .on("mouseleave.hover blur.hover", () => setHover(null));
  groups.each(function (node) {
    // The group's transform carries the saved position; the body may animate.
    const group = d3.select(this).append("g").attr("class", "node-body");
    const r = radius(node);
    const square = node.kind === "company" || node.kind === "customer";
    const outline = square ? squarePath : circlePath;
    // Flag rings: register (inner) and KGD lists (outer); text in the card
    // and the accessible name carries the same facts.
    if (node.kind === "company") {
      group
        .append("path")
        .attr("d", outline(r + 5))
        .attr("class", "node-flag-ring ring-register");
      group
        .append("path")
        .attr("d", outline(r + 9))
        .attr("class", "node-flag-ring ring-kgd");
    }
    // A wider transparent target keeps small nodes easy to click and drag.
    group
      .append("circle")
      .attr("r", Math.max(r + 6, 16))
      .attr("class", "node-hit");
    const figure = group.append("g").attr("class", "node-figure");
    figure.append("path").attr("d", outline(r)).attr("class", "node-shape");
    const size = (r * 0.62) / 12;
    figure
      .append("path")
      .attr("d", NODE_ICONS[node.contact_type ?? node.kind] ?? "")
      .attr(
        "transform",
        `translate(${-12 * size},${-12 * size}) scale(${size})`,
      )
      .attr("class", "node-core");
    group
      .append("path")
      .attr("d", "M-3,-6h6v5l3,3h-12l3,-3z M0,2v5")
      .attr("transform", `translate(${r * 0.9},${-r * 1.05})`)
      .attr("class", "node-pin");
    group.append("title").text(nodeName(node));
    // The node's aria-label already names it; the card is the visual copy.
    const card = group
      .append("g")
      .attr("class", "node-label")
      .attr("aria-hidden", "true")
      .attr("transform", cardTransform(node, 1));
    const name = cardName(node);
    card
      .append("rect")
      .attr("class", "node-label-box")
      .attr("x", 0)
      .attr("y", -cardHeight / 2)
      .attr("width", cardWidth(node))
      .attr("height", cardHeight)
      .attr("rx", 7);
    card
      .append("text")
      .attr("class", "node-name")
      .attr("x", below ? 4 : 11)
      .attr("y", below ? 5 : -3)
      .text(name);
    // The second line is in the node's panel.
    if (below) return;
    const metaLine = card
      .append("text")
      .attr("class", "node-meta")
      .attr("x", 11)
      .attr("y", 13);
    metaLine
      .append("tspan")
      .attr("class", "node-meta-text")
      .text(nodeMeta(node));
    // The register mark stays inside the card so it cannot cover other labels.
    if (node.kind === "company") {
      metaLine
        .append("tspan")
        .attr("class", "node-flag")
        .attr("aria-hidden", "true")
        .text(` · ${translate("REGISTER")}`);
      metaLine
        .append("tspan")
        .attr("class", "node-flag-kgd")
        .attr("aria-hidden", "true")
        .text(` · ${translate("KGD")}`);
    }
  });
  function measureNames() {
    groups.select<SVGTextElement>(".node-name").each(function (node) {
      const width =
        typeof this.getComputedTextLength === "function"
          ? this.getComputedTextLength()
          : 0;
      if (width > 0) nameWidths.set(node.id, width);
    });
    sizeCards();
  }
  function sizeCards() {
    groups.select(".node-label-box").attr("width", cardWidth);
    if (below)
      groups
        .select<SVGGElement>(".node-label")
        .attr("transform", (node) => cardTransform(node, labelScale));
  }
  measureNames();
  const simulation = d3
    .forceSimulation(nodes)
    .randomSource(d3.randomLcg(LAYOUT_SEED))
    .force(
      "link",
      d3
        .forceLink<Node, Edge>(links)
        .id((node) => node.id)
        .distance((edge) =>
          edge.type === "contract"
            ? 210
            : ["address", "phone", "email"].includes(edge.type)
              ? 120
              : 150,
        ),
    )
    .force("charge", d3.forceManyBody().strength(-480))
    // Room for the node and the start of its label card.
    .force(
      "collide",
      d3.forceCollide<Node>((node) => radius(node) + 46),
    )
    .force("center", d3.forceCenter(0, 0))
    .force(
      "labels",
      large
        ? null
        : labelCollision(nodes, (node) => {
            // The node's flag rings reach r + 9; CARD_GAP keeps the boxes
            // visibly apart.
            const [left, right, up, down] = reach(node, cardScale, 9);
            return [
              left + CARD_GAP,
              right + CARD_GAP,
              up + CARD_GAP,
              down + CARD_GAP,
            ];
          }),
    )
    .on("tick", render)
    // Label decluttering is deferred while nodes move; settle it at rest.
    .on("end", () => declutter());
  simulation.stop();
  // Settling a large layout synchronously blocks the page (~0.7 s for
  // 1,000 nodes). Small graphs still settle at once so Fit sees final positions;
  // larger ones spend a bounded slice of each frame and finish before Fit.
  let settleFrame = 0;
  function cancelSettle() {
    if (settleFrame) cancelAnimationFrame(settleFrame);
    settleFrame = 0;
    delete container.dataset.layoutPending;
  }
  // The label force fades with alpha; a few full-strength passes at the end
  // separate name cards that the cooling layout left touching.
  function separateCards() {
    const force = simulation.force("labels") as
      ((alpha: number) => void) | undefined;
    if (!force || nodes.length > LABEL_FORCE_NODES) return;
    for (let pass = 0; pass < 40; pass++) force(1);
  }
  /**
   * On a narrow stage Fit zooms out, and name cards are then drawn larger to
   * stay readable. Re-separate the automatic layout for that card size so cards
   * do not cover each other or neighbouring nodes. Saved and frozen layouts keep
   * their positions.
   */
  /**
   * A small automatic layout is spread for a wide stage. On a narrow one Fit
   * would zoom out until the names are unreadable, so draw the nodes closer
   * together along each axis that does not fit (a portrait phone mostly
   * narrows the width), then separate the cards again at their normal size.
   * Pinned nodes keep their positions.
   */
  function compactForStage() {
    const width = container.clientWidth,
      height = container.clientHeight;
    if (!width || !height || nodes.length < 2 || width >= NARROW_STAGE) return;
    const usable = Math.max(80, height - overlayTop() - GRAPH_CONTROLS_RESERVE);
    if (cardScale !== 1) {
      cardScale = 1;
      const force = simulation.force("labels") as unknown as {
        initialize?: (items: Node[]) => void;
      } | null;
      force?.initialize?.(nodes);
    }
    // A wide layout lies across a portrait stage: turn it.
    const shape = boundsAt(1);
    if (
      (shape.maxX - shape.minX) / (shape.maxY - shape.minY) >
        (width / usable) * 1.2 &&
      nodes.every((node) => node.fx == null && node.fy == null)
    ) {
      for (const node of nodes) [node.x, node.y] = [nodeY(node), nodeX(node)];
      separateCards();
    }
    let best = 0,
      stalled = 0;
    for (let round = 0; round < 8 && stalled < 2; round++) {
      const { minX, maxX, minY, maxY } = boundsAt(1);
      const kx = (width * 0.9) / (maxX - minX),
        ky = (usable * 0.9) / (maxY - minY),
        k = Math.min(kx, ky);
      if (k >= LABEL_MIN_SCREEN_SCALE) break;
      stalled = k > best * 1.01 ? 0 : stalled + 1;
      best = Math.max(best, k);
      // Squeeze the axis that limits the zoom towards the stage's proportions;
      // the card separation then spreads the nodes along the other axis.
      const ratio = kx / ky,
        sx = ratio < 1 ? Math.max(0.5, ratio) : 1,
        sy = ratio > 1 ? Math.max(0.5, 1 / ratio) : 1;
      const cx = d3.mean(nodes, nodeX) ?? 0,
        cy = d3.mean(nodes, nodeY) ?? 0;
      for (const node of nodes) {
        if (node.fx != null || node.fy != null) continue;
        node.x = cx + (nodeX(node) - cx) * sx;
        node.y = cy + (nodeY(node) - cy) * sy;
      }
      separateCards();
    }
    render();
  }
  // Stage width the automatic layout was last sized for: a repeated Fit only
  // moves the camera and never rearranges the nodes again.
  let sizedWidth = 0;
  function sizeCardsForStage() {
    if (large || frozen || !automaticLayout) return;
    const width = container.clientWidth;
    if (!width || width === sizedWidth) return;
    sizedWidth = width;
    compactForStage();
    // Larger cards spread the layout, which zooms the camera out further; the
    // card scale only grows and is capped (labelScaleFor), so this settles.
    for (let round = 0; round < 8; round++) {
      const target = fitTransform();
      if (!target) return;
      const next = labelScaleFor(target.transform.k);
      if (next <= cardScale + 0.05) return;
      cardScale = next;
      const force = simulation.force("labels") as unknown as {
        initialize?: (items: Node[]) => void;
      } | null;
      force?.initialize?.(nodes);
      separateCards();
      render();
    }
  }
  function settle(done: () => void) {
    cancelSettle();
    simulation.stop().alpha(1).alphaTarget(0);
    let remaining = nodes.length > 120 ? 100 : 160;
    if (nodes.length <= SYNC_SETTLE_NODES) {
      simulation.tick(remaining);
      separateCards();
      done();
      return;
    }
    container.dataset.layoutPending = "true";
    render();
    // Intermediate frames show the layout forming. A large graph skips them:
    // each redraw of hundreds of SVG nodes costs more than the ticks it shows.
    const step = () => {
      const started = performance.now();
      while (remaining > 0 && performance.now() - started < SETTLE_FRAME_MS) {
        simulation.tick();
        remaining -= 1;
      }
      if (remaining > 0) {
        if (motionMS && !large) render();
        settleFrame = requestAnimationFrame(step);
        return;
      }
      cancelSettle();
      separateCards();
      render();
      done();
    };
    settleFrame = requestAnimationFrame(step);
  }
  groups.call(
    d3
      .drag<SVGGElement, Node>()
      .on("start", (event, node) => {
        if (!event.active && !frozen && motionMS)
          simulation.alphaTarget(0.1).restart();
        node.fx = node.x;
        node.fy = node.y;
      })
      .on("drag", (event, node) => {
        node.fx = node.x = event.x;
        node.fy = node.y = event.y;
        render();
      })
      .on("end", (event, node) => {
        if (!event.active) simulation.alphaTarget(0);
        if (!frozen && !node.pinned) {
          node.fx = null;
          node.fy = null;
        }
      }),
  );

  function showTooltip(event: MouseEvent, text: string) {
    const bounds = container.getBoundingClientRect();
    tooltip
      .text(text)
      .style(
        "left",
        Math.max(
          8,
          Math.min(event.clientX - bounds.left + 12, bounds.width - 220),
        ) + "px",
      )
      .style("top", Math.max(8, event.clientY - bounds.top + 12) + "px")
      .style("display", "block");
  }
  // Links between the same two nodes bend to different sides and further out.
  const bends = new Map<string, number>();
  const seenPairs = new Map<string, number>();
  for (const edge of links) {
    const from = idOf(edge.source),
      to = idOf(edge.target);
    const pair = from < to ? `${from}|${to}` : `${to}|${from}`;
    const place = seenPairs.get(pair) ?? 0;
    seenPairs.set(pair, place + 1);
    const side = (place % 2 ? -1 : 1) * (from < to ? 1 : -1);
    bends.set(edge.id, side * LINK_BEND * (1 + Math.floor(place / 2)));
  }
  /** Control points of the quadratic curve drawn for an edge. */
  function curve(edge: Edge): number[] {
    const a = edge.source as Node,
      b = edge.target as Node,
      bend = bends.get(edge.id) ?? 0,
      ax = nodeX(a),
      ay = nodeY(a),
      bx = nodeX(b),
      by = nodeY(b);
    return [
      ax,
      ay,
      (ax + bx) / 2 - (by - ay) * bend,
      (ay + by) / 2 + (bx - ax) * bend,
      bx,
      by,
    ];
  }
  const pathFor = (edge: Edge) => {
    const [ax, ay, cx, cy, bx, by] = curve(edge);
    return `M${ax},${ay} Q${cx},${cy} ${bx},${by}`;
  };
  // Positions last written to the DOM: a frame only touches the elements of
  // nodes that moved and their edges, not every element on every tick.
  const drawn = new Map<string, [number, number]>();
  function render() {
    const moved = new Set<string>();
    for (const node of nodes) {
      const x = nodeX(node),
        y = nodeY(node),
        last = drawn.get(node.id);
      if (
        !last ||
        Math.abs(last[0] - x) > 0.05 ||
        Math.abs(last[1] - y) > 0.05
      ) {
        moved.add(node.id);
        drawn.set(node.id, [x, y]);
      }
    }
    if (!moved.size) return;
    const every = moved.size === nodes.length;
    const touches = (edge: Edge) =>
      every || moved.has(idOf(edge.source)) || moved.has(idOf(edge.target));
    line.filter(touches).attr("d", pathFor);
    hitLine.filter(touches).attr("d", pathFor);
    glowLine.filter(touches).attr("d", pathFor);
    edgeLabel.filter(touches).attr("transform", (edge) => {
      const [x, y] = labelPoint(edge);
      return `translate(${x},${y})`;
    });
    groups
      .filter((node) => every || moved.has(node.id))
      .attr("transform", (node) => `translate(${nodeX(node)},${nodeY(node)})`);
    scheduleDeclutter();
  }
  // While nodes move, label decluttering runs at most every DECLUTTER_MS and
  // once more after the last movement.
  const DECLUTTER_MS = 200;
  let declutteredAt = -Infinity,
    declutterTimer = 0;
  function scheduleDeclutter() {
    const now = performance.now();
    if (now - declutteredAt >= DECLUTTER_MS) {
      declutter();
      return;
    }
    if (!declutterTimer)
      declutterTimer = window.setTimeout(
        () => {
          declutterTimer = 0;
          declutter();
        },
        DECLUTTER_MS - (now - declutteredAt),
      );
  }
  // Where along its line each edge label sits (an EDGE_LABEL_STOPS index),
  // chosen by declutter so labels avoid node shapes and name cards.
  const labelStop = new Map<string, number>();
  function labelPoint(edge: Edge, stop = labelStop.get(edge.id) ?? 0) {
    return curvePoint(curve(edge), EDGE_LABEL_STOPS[stop]);
  }
  function declutter() {
    declutteredAt = performance.now();
    if (declutterTimer) {
      clearTimeout(declutterTimer);
      declutterTimer = 0;
    }
    const emphasised = (edge: Edge) =>
      edge.id === selectedEdge ||
      !!path?.edges.includes(edge.id) ||
      (selected !== null &&
        (idOf(edge.source) === selected || idOf(edge.target) === selected));
    // Node shapes and their name cards outrank every edge label.
    const active = new Set(
      links
        .filter((edge) => shown(edge))
        .flatMap((edge) => [idOf(edge.source), idOf(edge.target)]),
    );
    const obstacles = nodes
      .filter((node) => node.kind === "company" || active.has(node.id))
      .flatMap((node) => {
        // Shapes with their rings, and cards at their drawn size, plus a gap
        // so a label never touches them.
        const r = radius(node) + 9,
          w = cardWidth(node) * labelScale,
          h = cardHeight * labelScale,
          x = nodeX(node),
          y = nodeY(node);
        return [
          {
            id: `node:${node.id}`,
            x,
            y,
            w: 2 * r + CARD_GAP,
            h: 2 * r + CARD_GAP,
            priority: 0,
            fixed: true,
          },
          {
            id: `card:${node.id}`,
            x: below ? x : x + radius(node) + 10 + w / 2,
            y: below ? y + radius(node) + CARD_DROP + h / 2 : y,
            w: w + CARD_GAP,
            h: h + CARD_GAP,
            priority: 0,
            fixed: true,
          },
        ];
      });
    const { hidden, chosen } = placeLabels(
      obstacles,
      links
        .filter((edge) => shown(edge))
        .map((edge) => ({
          id: edge.id,
          x: 0,
          y: 0,
          w: labelWidth(edge),
          h: 22,
          priority:
            (emphasised(edge) ? 2 : 0) +
            (edge.type === "director" || edge.type === "owner" ? 1 : 0),
          candidates: EDGE_LABEL_STOPS.map((_, stop) => labelPoint(edge, stop)),
        })),
    );
    const moved = new Set<string>();
    for (const [id, stop] of chosen)
      if ((labelStop.get(id) ?? 0) !== stop) {
        labelStop.set(id, stop);
        moved.add(id);
      }
    if (moved.size)
      edgeLabel
        .filter((edge) => moved.has(edge.id))
        .attr("transform", (edge) => {
          const [x, y] = labelPoint(edge);
          return `translate(${x},${y})`;
        });
    edgeLabel.classed("graph-label-overlap", (edge) => hidden.has(edge.id));
  }
  function applyFrozen(restart = true) {
    nodes.forEach((node) => {
      node.fx = frozen || node.pinned ? node.x : null;
      node.fy = frozen || node.pinned ? node.y : null;
    });
    onFrozen(frozen);
    if (frozen || !restart || !motionMS) simulation.stop();
    else simulation.alpha(0.3).restart();
    render();
  }
  function updateHighlights() {
    const neighbours = adjacency(nodes, links, filters),
      close = new Set(
        selected ? neighbours.get(selected)?.map((item) => item.node) : [],
      );
    neighbourMap = neighbours;
    const active = new Set(
      links
        .filter((edge) => shown(edge))
        .flatMap((edge) => [idOf(edge.source), idOf(edge.target)]),
    );
    const visible = (node: Node) =>
      node.kind === "company" || active.has(node.id) || node.id === selected;
    groups
      .style("display", (node) => (visible(node) ? null : "none"))
      .attr("tabindex", (node) => (visible(node) ? 0 : -1))
      .classed(
        "selected",
        (node) => node.id === selected || !!path?.nodes.includes(node.id),
      )
      .attr("aria-pressed", (node) => String(node.id === selected))
      .classed("neighbour", (node) => close.has(node.id))
      .classed("pinned", (node) => !!node.pinned)
      .classed(
        "graph-dimmed",
        (node) =>
          !!selected &&
          node.id !== selected &&
          !close.has(node.id) &&
          !path?.nodes.includes(node.id),
      );
    const highlighted = (edge: Edge) =>
      edge.id === selectedEdge || !!path?.edges.includes(edge.id);
    const dimmed = (edge: Edge) =>
      !!selected &&
      idOf(edge.source) !== selected &&
      idOf(edge.target) !== selected &&
      !highlighted(edge);
    line
      .style("display", (edge) => (shown(edge) ? null : "none"))
      .attr("tabindex", (edge) => (shown(edge) ? 0 : -1))
      .classed("selected", highlighted)
      .classed("graph-dimmed", dimmed);
    hitLine.style("display", (edge) => (shown(edge) ? null : "none"));
    // A small number of accents shows selection, not direction or new evidence.
    const accents = new Set(
      links
        .filter(
          (edge) =>
            shown(edge) &&
            (highlighted(edge) ||
              (selected !== null &&
                (idOf(edge.source) === selected ||
                  idOf(edge.target) === selected))),
        )
        .slice(0, 12)
        .map((edge) => edge.id),
    );
    glowLine.style("display", (edge) => (accents.has(edge.id) ? null : "none"));
    edgeLabel
      .classed(
        "selected",
        (edge) =>
          highlighted(edge) ||
          (selected !== null &&
            (idOf(edge.source) === selected || idOf(edge.target) === selected)),
      )
      .style("display", (edge) => (shown(edge) ? null : "none"))
      .classed("graph-dimmed", dimmed);
    declutter();
    applyHover();
  }

  // Hover neighbourhood: the node, its neighbours under the current filters
  // and the lines between them stay bright; everything else dims.
  let neighbourMap = adjacency(nodes, links, filters);
  let hovered: string | null = null;
  let hoverEdges = new Set<string>();
  function setHover(id: string | null) {
    if (hovered === id) return;
    hovered = id;
    applyHover();
  }
  function applyHover() {
    const items = hovered ? (neighbourMap.get(hovered) ?? []) : [];
    const near = new Set([
      ...(hovered ? [hovered] : []),
      ...items.map((item) => item.node),
    ]);
    const edges = new Set(items.map((item) => item.edge.id));
    hoverEdges = edges;
    container.classList.toggle("graph-hovering", hovered !== null);
    groups
      .classed("hover-near", (node) => hovered !== null && near.has(node.id))
      .classed("hover-dim", (node) => hovered !== null && !near.has(node.id));
    line
      .classed("hover-edge", (edge) => edges.has(edge.id))
      .classed("hover-dim", (edge) => hovered !== null && !edges.has(edge.id));
    edgeLabel.classed(
      "hover-dim",
      (edge) => hovered !== null && !edges.has(edge.id),
    );
    refreshParticles();
  }

  // Particles: every visible relationship on ordinary graphs; on large graphs
  // only the hovered or selected neighbourhood, so the frame cost stays small.
  let particleFrame = 0;
  let moving: { element: SVGCircleElement; edge: Edge; phase: number }[] = [];
  const particleNodes = particles.nodes();
  function particleEdges(): Set<string> {
    const visible = (edge: Edge) => shown(edge);
    const focus = hovered ?? selected;
    const chosen = links.filter((edge) =>
      large
        ? focus !== null &&
          visible(edge) &&
          (idOf(edge.source) === focus || idOf(edge.target) === focus)
        : visible(edge),
    );
    return new Set(chosen.slice(0, PARTICLE_LIMIT).map((edge) => edge.id));
  }
  function refreshParticles() {
    const running = motionMS > 0 && !introRunning;
    container.dataset.particles = running ? "on" : "off";
    const chosen = running ? particleEdges() : new Set<string>();
    moving = [];
    links.forEach((edge, index) => {
      const element = particleNodes[index];
      const active =
        chosen.has(edge.id) && (hovered === null || hoverEdges.has(edge.id));
      element.style.display = active ? "" : "none";
      if (active) moving.push({ element, edge, phase: (index * 0.618) % 1 });
    });
    if (moving.length && !particleFrame)
      particleFrame = requestAnimationFrame(stepParticles);
    if (!moving.length && particleFrame) {
      cancelAnimationFrame(particleFrame);
      particleFrame = 0;
    }
  }
  function stepParticles(now: number) {
    particleFrame = 0;
    if (!motionMS || !moving.length) return;
    for (const item of moving) {
      const period = WEAK_TYPES.includes(item.edge.type) ? 4200 : 3000;
      const [x, y] = curvePoint(
        curve(item.edge),
        (now / period + item.phase) % 1,
      );
      item.element.setAttribute("cx", x.toFixed(1));
      item.element.setAttribute("cy", y.toFixed(1));
    }
    particleFrame = requestAnimationFrame(stepParticles);
  }
  function stopParticles() {
    if (particleFrame) cancelAnimationFrame(particleFrame);
    particleFrame = 0;
    moving = [];
    particles.style("display", "none");
    container.dataset.particles = "off";
  }

  // Intro, once per mount: a short fade in place. Nodes appear where the
  // layout put them (no movement), so a group always opens the same way. Uses
  // the Web Animations API on inner elements; saved coordinates never change.
  let introRunning = false;
  let introAnimations: Animation[] = [];
  // The intro may start when the layout is ready, or when motion turns on
  // shortly afterwards (the workspace enables decoration once it is visible);
  // never later, and never after the reader has interacted.
  let layoutReadyAt = 0;
  function playIntro() {
    if (
      revealed ||
      !motionMS ||
      large ||
      !layoutReadyAt ||
      performance.now() - layoutReadyAt > INTRO_MS
    )
      return;
    revealed = true;
    const bodies = groups.select<SVGGElement>(".node-body").nodes();
    if (!bodies.length || typeof bodies[0].animate !== "function") return;
    introRunning = true;
    stopParticles();
    const nodeMS = INTRO_MS * 0.6,
      lineMS = INTRO_MS * 0.6;
    for (const body of bodies)
      introAnimations.push(
        body.animate([{ opacity: 0 }, { opacity: 1 }], {
          duration: nodeMS,
          easing: "ease-out",
          fill: "backwards",
        }),
      );
    line.each(function () {
      introAnimations.push(
        this.animate(
          [{ opacity: 0 }, { opacity: getComputedStyle(this).opacity || 1 }],
          {
            duration: lineMS,
            delay: INTRO_MS - lineMS,
            easing: "ease-out",
            fill: "backwards",
          },
        ),
      );
    });
    edgeLabel.each(function () {
      introAnimations.push(
        this.animate([{ opacity: 0 }, { opacity: 1 }], {
          duration: 260,
          delay: INTRO_MS - 260,
          fill: "backwards",
        }),
      );
    });
    void Promise.allSettled(introAnimations.map((item) => item.finished)).then(
      () => {
        introAnimations = [];
        if (!introRunning) return;
        introRunning = false;
        refreshParticles();
      },
    );
  }
  /** Jump to the end of the intro: on input, paused motion or teardown. */
  function finishIntro(cancel = false) {
    if (!introRunning) return;
    introRunning = false;
    for (const animation of introAnimations)
      try {
        if (cancel) animation.cancel();
        else animation.finish();
      } catch {
        animation.cancel();
      }
    introAnimations = [];
    line.attr("pathLength", null);
    if (!cancel) refreshParticles();
  }
  function add(tag: string, text: string) {
    const element = document.createElement(tag);
    element.textContent = text;
    return inspector.appendChild(element);
  }
  function fact(label: string, value: string) {
    const row = add("div", "");
    row.className = "graph-inspector-fact";
    const title = document.createElement("span"),
      detail = document.createElement("strong");
    title.textContent = label;
    detail.textContent = value;
    row.append(title, detail);
  }
  function category(value: string) {
    const label = add("span", value);
    label.className = "graph-inspector-category";
  }
  function button(text: string, action: () => void) {
    const element = add("button", text) as HTMLButtonElement;
    element.type = "button";
    element.className = "graph-inspector-action";
    const arrow = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    arrow.setAttribute("viewBox", "0 0 16 16");
    arrow.setAttribute("aria-hidden", "true");
    const path = document.createElementNS("http://www.w3.org/2000/svg", "path");
    path.setAttribute("d", "M3 8h10M8 3l5 5l-5 5");
    arrow.append(path);
    element.append(arrow);
    element.addEventListener("click", action);
  }
  function reference(text: string, value: string) {
    const url = safeGraphLink(value);
    if (!url) {
      add("p", text);
      return;
    }
    const element = add("a", text) as HTMLAnchorElement;
    element.href = url;
    element.rel = "noopener noreferrer";
    if (url.startsWith("https:")) element.target = "_blank";
  }
  function inspectEdge(edge: Edge) {
    selected = idOf(edge.source);
    selectedEdge = edge.id;
    path = null;
    onIdle(false);
    inspector.replaceChildren();
    if (edge.type === "contract") {
      category(translate("Contract layer"));
      add("h3", translate("Contracts"));
      add(
        "p",
        `${nodeName(byId.get(idOf(edge.source))!)} → ${nodeName(byId.get(idOf(edge.target))!)}`,
      );
      fact(translate("Contracts"), formatCount(edge.contracts ?? 0));
      fact(translate("Total amount"), formatMoney(edge.amount ?? null));
      for (const text of edge.limitations) add("p", translate(text));
      add(
        "p",
        translate(
          "Contracts saved now, each counted once with its amendments; not part of the saved graph version.",
        ),
      );
      updateHighlights();
      report("Selected contracts between a supplier and a customer.");
      return;
    }
    category(translate("Saved relationship"));
    add("h3", translate(edge.type[0].toUpperCase() + edge.type.slice(1)));
    add(
      "p",
      `${nodeName(byId.get(idOf(edge.source))!)} → ${nodeName(byId.get(idOf(edge.target))!)}`,
    );
    add(
      "p",
      translate("Relationship in saved graph v{version}. {meaning}", {
        version: response.version ?? "—",
        meaning: translate(
          ["owner", "director"].includes(edge.type)
            ? "Verified identity and source-backed role."
            : "Shared contact; affiliation and wrongdoing are not established.",
        ),
      }),
    );
    fact(translate("Recorded value"), edgeValueText(edge.type, edge.value));
    fact(
      translate("Evidence strength"),
      `${edgeStrength(edge.confidence)} (${edge.confidence})`,
    );
    fact(
      translate("Legal interval"),
      translate("{from} to {until} (exclusive end)", {
        from: edge.valid_from ?? translate("unknown"),
        until: edge.valid_until ?? translate("unknown"),
      }),
    );
    for (const text of edge.limitations) add("p", text);
    for (const item of edge.evidence) {
      add(
        "p",
        translate("{quality} · observed {date}", {
          quality: translate(item.quality ?? "unknown quality"),
          date: item.observed_at ?? translate("unknown"),
        }),
      );
      reference(
        item.observation_id
          ? translate("{source} · observation {id}", {
              source: item.source,
              id: item.observation_id,
            })
          : item.source,
        item.url ?? "",
      );
    }
    updateHighlights();
    report("Selected {type} relationship.", { type: edge.type });
  }
  function selectNode(id: string) {
    const node = byId.get(id);
    if (!node) return;
    selected = id;
    selectedEdge = null;
    path =
      pathStart && pathStart !== id
        ? shortestPath(nodes, links, pathStart, id, filters)
        : null;
    onIdle(false);
    inspector.replaceChildren();
    category(
      node.kind === "customer"
        ? translate("Customer (contract layer)")
        : node.kind === "company"
          ? translate("Company record")
          : node.kind === "person"
            ? translate("Verified person")
            : translate("Shared contact"),
    );
    add("h3", nodeName(node));
    if (node.bin) fact(translate("BIN"), node.bin);
    if (listed(node))
      fact(
        translate("Register of unscrupulous participants"),
        translate("Listed in the saved analysis of {date}", {
          date: flags!.asOf,
        }),
      );
    if (kgdListed(node))
      fact(
        translate("KGD lists of unreliable taxpayers"),
        translate("Listed in the saved analysis of {date}", {
          date: flags!.asOf,
        }),
      );
    if (node.kind === "company" && node.company_id)
      reference(
        translate("Open company"),
        `${import.meta.env.DEV ? "" : "/app"}/companies/${node.company_id}`,
      );
    const neighbours = adjacency(nodes, links, filters),
      direct = neighbours.get(id) ?? [],
      related = new Set<string>();
    for (const item of direct) {
      if (byId.get(item.node)!.kind === "company") related.add(item.node);
      else
        for (const next of neighbours.get(item.node) ?? [])
          if (byId.get(next.node)!.kind === "company" && next.node !== id)
            related.add(next.node);
    }
    add(
      "p",
      translate(
        "{direct} direct relationships · {companies} connected companies under the current filters.",
        { direct: direct.length, companies: related.size },
      ),
    );
    button(translate("Focus this node"), () => focusNode(node));
    if (pathStart && pathStart !== id) {
      add(
        "p",
        path
          ? translate(
              "Path ({count} relationships): {path}. This is a path, not a direct company relationship.",
              {
                count: path.edges.length,
                path: path.nodes
                  .map((key) => nodeName(byId.get(key)!))
                  .join(" → "),
              },
            )
          : translate("No path under the current filters."),
      );
      for (const key of path?.edges ?? []) {
        const edge = links.find((item) => item.id === key)!;
        button(
          translate("Inspect path evidence: {type}", {
            type: translate(edge.type),
          }),
          () => inspectEdge(edge),
        );
      }
    }
    button(translate("Use as path start"), () => {
      pathStart = id;
      report("Path start selected. Select another node to inspect a path.");
    });
    button(
      node.pinned ? translate("Unpin node") : translate("Pin node"),
      () => {
        node.pinned = !node.pinned;
        applyFrozen();
        selectNode(id);
      },
    );
    const directHeading = add("h4", translate("Direct relationships"));
    directHeading.className = "graph-inspector-section";
    for (const item of direct)
      button(
        `${translate(item.edge.type)} → ${nodeName(byId.get(item.node)!)}`,
        () => inspectEdge(item.edge),
      );
    if (node.kind === "company" && related.size) {
      const relatedHeading = add(
        "h4",
        translate("Companies connected through a shared feature"),
      );
      relatedHeading.className = "graph-inspector-section";
      for (const key of related)
        button(byId.get(key)!.name, () => {
          pathStart = id;
          selectNode(key);
          focusNode(byId.get(key)!);
        });
    }
    const contracts = links.filter(
      (edge) =>
        edge.type === "contract" &&
        (idOf(edge.source) === id || idOf(edge.target) === id),
    );
    if (contracts.length) {
      const heading = add("h4", translate("Contracts in the layer"));
      heading.className = "graph-inspector-section";
      for (const edge of contracts) {
        const other =
          idOf(edge.source) === id ? idOf(edge.target) : idOf(edge.source);
        button(
          translate("{name} · contracts: {count}", {
            name: byId.get(other)!.name,
            count: formatCount(edge.contracts ?? 0),
          }),
          () => inspectEdge(edge),
        );
      }
    }
    updateHighlights();
    report("Selected {name}", { name: node.name });
  }
  /** Top of the free stage: below the title and the legend as actually laid out. */
  function overlayTop() {
    const stage = container.parentElement;
    const legend = stage?.querySelector<HTMLElement>(
      ".graph-overlay-legend .graph-legend-card",
    );
    if (!stage || !legend || !legend.offsetParent) return GRAPH_OVERLAY_TOP;
    const bottom =
      legend.getBoundingClientRect().bottom -
      container.getBoundingClientRect().top;
    return Math.max(GRAPH_OVERLAY_TOP, Math.round(bottom) + 12);
  }
  /** World bounds of the nodes and their name cards drawn at `scale`. */
  function boundsAt(scale: number) {
    const boxes = nodes.map((node) => {
      const [left, right, up, down] = reach(node, scale);
      return [
        nodeX(node) - left,
        nodeX(node) + right,
        nodeY(node) - up,
        nodeY(node) + down,
      ];
    });
    const side = below ? 14 : FIT_MARGIN;
    return {
      minX: Math.min(...boxes.map((box) => box[0])) - side,
      maxX: Math.max(...boxes.map((box) => box[1])) + (below ? side : 20),
      minY: Math.min(...boxes.map((box) => box[2])) - side,
      maxY: Math.max(...boxes.map((box) => box[3])) + side,
    };
  }
  function fitTransform() {
    const width = container.clientWidth,
      height = container.clientHeight;
    if (!width || !height || !nodes.length) return null;
    // The title and legend sit at the top, the view controls at the bottom.
    const top = overlayTop(),
      usable = Math.max(80, height - top - GRAPH_CONTROLS_RESERVE);
    // Label cards sit to the right of each node. Zoomed out, they are drawn
    // larger (labelScaleFor), so the bounds are recomputed for that size until
    // the scale they imply is covered.
    let scale = 1,
      minX = 0,
      maxX = 0,
      minY = 0,
      maxY = 0,
      k = 1;
    for (let round = 0; round < 4; round++) {
      ({ minX, maxX, minY, maxY } = boundsAt(scale));
      k = Math.max(
        0.05,
        Math.min(FIT_MAX_SCALE, width / (maxX - minX), usable / (maxY - minY)) *
          0.9,
      );
      const needed = labelScaleFor(k);
      if (needed <= scale + 0.001) break;
      scale = needed;
    }
    return {
      transform: d3.zoomIdentity
        .translate(
          width / 2 - ((maxX + minX) / 2) * k,
          top + usable / 2 - ((maxY + minY) / 2) * k,
        )
        .scale(k),
      bounds: { minX, maxX, minY, maxY },
      top,
      width,
      height,
    };
  }
  function fit() {
    sizeCardsForStage();
    const target = fitTransform();
    if (!target) return;
    userCamera = false;
    moveCamera(target.transform);
  }
  /** A saved camera that hides nodes or shrinks the graph into a corner is not reused. */
  function savedViewShowsGraph(transform: d3.ZoomTransform) {
    const target = fitTransform();
    if (!target) return true;
    if (nodes.length <= SAVED_VIEW_FIT_NODES) return false;
    const { top, width, height } = target;
    // A deliberate close-up may leave some nodes off the stage; a camera that
    // shows fewer than half of them below the legend, or shrinks the graph,
    // is not reused.
    const screenX = (node: Node) => nodeX(node) * transform.k + transform.x,
      screenY = (node: Node) => nodeY(node) * transform.k + transform.y;
    const visible = nodes.filter((node) => {
      const r = radius(node) * transform.k;
      return (
        screenX(node) - r >= 0 &&
        screenX(node) + r <= width &&
        screenY(node) - r >= top &&
        screenY(node) + r <= height
      );
    }).length;
    return (
      visible * 2 >= nodes.length &&
      transform.k >= target.transform.k * SAVED_VIEW_MIN_FIT_SHARE
    );
  }
  function moveCamera(transform: d3.ZoomTransform) {
    cameraTarget = transform;
    svg.interrupt();
    if (motionMS)
      svg
        .transition()
        .duration(motionMS)
        .call(zoom.transform, transform)
        .on("end.camera", () => {
          if (cameraTarget === transform) cameraTarget = null;
        });
    else {
      svg.call(zoom.transform, transform);
      cameraTarget = null;
    }
  }
  function focusNode(node: Node) {
    const k = Math.max(0.85, Math.min(1.3, d3.zoomTransform(svg.node()!).k));
    moveCamera(
      d3.zoomIdentity
        .translate(
          container.clientWidth / 2 - nodeX(node) * k,
          container.clientHeight / 2 - nodeY(node) * k,
        )
        .scale(k),
    );
  }
  function restore() {
    cameraTarget = null;
    svg.interrupt();
    selected = selectedEdge = pathStart = null;
    path = null;
    restorePositions(nodes, links, saved);
    // Fit settled coordinates once; an unattended first layout must not drift
    // outside the viewport after Fit has used its earlier coordinates.
    cancelSettle();
    simulation.stop();
    nodes.forEach((node) => {
      node.fx = null;
      node.fy = null;
    });
    frozen = saved ? saved.frozen !== false : false;
    filters = saved?.filters
      ? (saved.filters.filter((type) =>
          RELATIONSHIPS.includes(type as Relationship),
        ) as Relationship[])
      : [...RELATIONSHIPS];
    onFilters(filters);
    const finish = () => {
      applyFrozen(false);
      updateHighlights();
      const transform = saved?.zoom;
      const savedCamera =
        transform &&
        [transform.x, transform.y, transform.k].every(Number.isFinite) &&
        transform.k >= 0.05 &&
        transform.k <= 8
          ? d3.zoomIdentity
              .translate(transform.x, transform.y)
              .scale(transform.k)
          : null;
      refitted = !!savedCamera && !savedViewShowsGraph(savedCamera);
      if (savedCamera && !refitted) {
        svg.interrupt().call(zoom.transform, savedCamera);
        // A kept saved camera is still the automatic placement for resizing.
        userCamera = false;
      } else fit();
      if (saved?.selected && byId.has(saved.selected))
        selectNode(saved.selected);
      else emptyInspector();
      report(
        saved
          ? refitted
            ? "Saved view restored and fitted to the screen."
            : "Saved view restored. New nodes were placed near saved neighbours."
          : "No saved view. Initial layout restored.",
      );
      if (!layoutReadyAt) layoutReadyAt = performance.now();
      playIntro();
    };
    automaticLayout = !saved;
    sizedWidth = 0;
    if (saved) finish();
    else settle(finish);
  }
  function emptyInspector() {
    // Nothing selected: the React panel shows the group overview or hints.
    inspector.replaceChildren();
    onIdle(true);
  }
  function zoomBy(factor: number) {
    cameraTarget = null;
    userCamera = true;
    svg.interrupt().call(zoom.scaleBy, factor);
  }
  function clearSelection() {
    selected = selectedEdge = pathStart = null;
    path = null;
    emptyInspector();
    updateHighlights();
    report("Selection cleared.");
  }
  const keydown = (event: KeyboardEvent) => {
    if (event.target !== container) return;
    if (["+", "=", "-"].includes(event.key)) {
      event.preventDefault();
      zoomBy(event.key === "-" ? 0.8 : 1.25);
    }
    if (event.key === "f" || event.key === "F") {
      event.preventDefault();
      fit();
    }
    if (event.key === "Escape" && (selected || selectedEdge)) {
      event.preventDefault();
      clearSelection();
    }
    const shifts: Record<string, number[]> = {
      ArrowLeft: [60, 0],
      ArrowRight: [-60, 0],
      ArrowUp: [0, 60],
      ArrowDown: [0, -60],
    };
    if (shifts[event.key]) {
      event.preventDefault();
      cameraTarget = null;
      userCamera = true;
      svg.interrupt();
      const t = d3.zoomTransform(svg.node()!);
      svg.call(
        zoom.translateBy,
        shifts[event.key][0] / t.k,
        shifts[event.key][1] / t.k,
      );
    }
  };
  container.addEventListener("keydown", keydown);
  // Any pointer input ends the intro at once and rules out a later start.
  const skipIntro = () => {
    revealed = true;
    finishIntro();
  };
  container.addEventListener("pointerdown", skipIntro);
  container.addEventListener("keydown", skipIntro);
  let previousWidth = container.clientWidth,
    previousHeight = container.clientHeight;
  const observer = new ResizeObserver(() => {
    svg.attr(
      "viewBox",
      `0 0 ${container.clientWidth} ${container.clientHeight}`,
    );
    const width = container.clientWidth,
      height = container.clientHeight;
    const changed =
      !previousWidth ||
      Math.abs(width - previousWidth) > previousWidth * 0.1 ||
      Math.abs(height - previousHeight) > previousHeight * 0.1;
    // A desktop transform does not leave the graph off-screen after narrowing;
    // an automatic placement follows the stage until the person moves it.
    if (
      (previousWidth && width < previousWidth * 0.8) ||
      (changed && !userCamera && layoutReadyAt)
    )
      fit();
    previousWidth = width;
    previousHeight = height;
  });
  observer.observe(container);
  const updateMotion = () => {
    motionMS = decorationAllowed && !motionQuery.matches ? 320 : 0;
    container.dataset.motionActive = String(motionMS > 0);
    if (motionMS) {
      playIntro();
      refreshParticles();
    } else {
      finishIntro();
      stopParticles();
      simulation.stop();
      svg.interrupt();
      groups.interrupt();
      // Finish the requested camera position without an unattended timer.
      if (cameraTarget) {
        svg.call(zoom.transform, cameraTarget);
        cameraTarget = null;
      }
    }
  };
  const reducedMotion = () => updateMotion();
  motionQuery.addEventListener("change", reducedMotion);
  updateMotion();
  restore();
  updateHighlights();
  return {
    fit,
    restore,
    reset: () => {
      restorePositions(nodes, links, null);
      nodes.forEach((node) => {
        node.pinned = false;
        node.fx = null;
        node.fy = null;
      });
      frozen = false;
      automaticLayout = true;
      sizedWidth = 0;
      settle(() => {
        applyFrozen(false);
        fit();
        report("Layout reset. Saved view is still available.");
      });
    },
    freeze: () => {
      frozen = !frozen;
      applyFrozen();
    },
    filter: (values) => {
      filters = values;
      path = null;
      selectedEdge = null;
      updateHighlights();
      if (selected) selectNode(selected);
    },
    search: (value) =>
      nodes.filter((node) =>
        `${node.name} ${node.bin ?? ""}`
          .toLocaleLowerCase()
          .includes(value.trim().toLocaleLowerCase()),
      ),
    select: (id) => {
      selectNode(id);
      const node = byId.get(id);
      if (node) focusNode(node);
    },
    clear: clearSelection,
    zoomBy,
    setFlags: (value) => {
      flags = value;
      groups
        .classed("flag-register", listed)
        .classed("flag-kgd", kgdListed)
        .attr("aria-label", nodeLabel)
        .select(".node-label-box")
        .attr("width", cardWidth);
      declutter();
      if (selected && !selectedEdge) selectNode(selected);
    },
    exportSvg: () =>
      graphSvgMarkup(
        svg.node()!,
        container.clientWidth,
        container.clientHeight,
        [
          translate("Saved network · version {version}", {
            version: response.version ?? "—",
          }),
          translate(
            "Connections guide review. They do not establish wrongdoing.",
          ),
        ],
      ),
    collect: () => {
      // Saving during Fit/Focus records the requested view, not a transient frame.
      svg.interrupt();
      if (cameraTarget) {
        svg.call(zoom.transform, cameraTarget);
        cameraTarget = null;
      }
      const t = d3.zoomTransform(svg.node()!);
      return {
        // Customer nodes belong to the optional contract layer, not the saved view.
        positions: Object.fromEntries(
          nodes
            .filter((node) => node.kind !== "customer")
            .map((node) => [
              node.id,
              { x: nodeX(node), y: nodeY(node), pinned: !!node.pinned },
            ]),
        ),
        zoom: { x: t.x, y: t.y, k: t.k },
        filters,
        selected,
        frozen,
      };
    },
    setSaved: (value) => {
      saved = value;
    },
    // Update only presentation. Keep simulation, pending camera, selection, path,
    // unsaved pins/positions/filters and personal revision authority intact.
    setLanguage: () => {
      svg.attr(
        "aria-label",
        translate("Companies, verified people and shared contacts"),
      );
      line.attr(
        "aria-label",
        (edge) =>
          `${translate(edge.type)}: ${edgeValueText(edge.type, edge.value)}`,
      );
      edgeLabel.select("text").text((edge) => translate(edge.type));
      edgeLabel
        .select("rect")
        .attr(
          "x",
          (edge) => -Math.max(32, translate(edge.type).length * 3.7 + 8),
        )
        .attr("width", labelWidth);
      declutter();
      groups.attr("aria-label", nodeLabel);
      groups.select(".node-flag").text(` · ${translate("REGISTER")}`);
      groups.select(".node-flag-kgd").text(` · ${translate("KGD")}`);
      groups.select(".node-meta-text").text(nodeMeta);
      sizeCards();
      tooltip.style("display", "none");
      if (selectedEdge) {
        const edge = links.find((item) => item.id === selectedEdge);
        if (edge) inspectEdge(edge);
      } else if (selected) selectNode(selected);
      else emptyInspector();
    },
    setMotion: (allowed) => {
      decorationAllowed = allowed;
      updateMotion();
    },
    destroy: () => {
      cancelSettle();
      finishIntro(true);
      stopParticles();
      if (declutterTimer) clearTimeout(declutterTimer);
      container.removeEventListener("pointerdown", skipIntro);
      container.removeEventListener("keydown", skipIntro);
      container.classList.remove("graph-hovering");
      delete container.dataset.particles;
      delete container.dataset.graphScale;
      simulation.on("tick", null).on("end", null).stop();
      observer.disconnect();
      motionQuery.removeEventListener("change", reducedMotion);
      container.removeEventListener("keydown", keydown);
      svg.interrupt();
      groups.interrupt();
      line.interrupt();
      glowLine.interrupt();
      delete container.dataset.motionActive;
      delete container.dataset.zoomLevel;
      svg.on(".zoom", null);
      groups.on(".drag", null);
      container.replaceChildren();
      inspector.replaceChildren();
    },
  };
}

/**
 * The evidence panel while nothing is selected: saved group summary and the
 * opening of the saved explanation in the interface language, with hints.
 */
function OverviewPanel({
  overview,
  companyFlags,
  onReadExplanation,
}: {
  overview: GraphOverview | null;
  companyFlags: CompanyFlags | null;
  onReadExplanation: () => void;
}) {
  const { language } = useI18n();
  const analysis = overview?.analysis ?? null;
  const explanation = overview?.explanation ?? null;
  const shown = displayedDocument(explanation, language);
  const languageNote = explanationLanguageNote(language, shown.language);
  const document = shown.document;
  const opening = formatTextAmounts(
    document?.narrative?.paragraphs[0]?.text || document?.summary || "",
  );
  const credits = analysis
    ? [...analysis.metrics.score_breakdown]
        .sort((a, b) => b.points - a.points)
        .slice(0, 3)
        .map((item) => ({
          ...item,
          label: findingLabel(
            analysis.findings.find((entry) => entry.id === item.finding_id)
              ?.code,
            document?.score.items.find(
              (entry) => entry.finding_id === item.finding_id,
            )?.label,
          ),
        }))
    : [];
  const hints = (
    <p className="graph-overview-hint">
      {translate(
        "Select a company, person or shared contact to see who is connected and why. Select a line to inspect its source and legal period.",
      )}
    </p>
  );
  if (!analysis && !explanation)
    return (
      <div className="graph-overview graph-overview-empty">
        <h3>{translate("Follow the connections")}</h3>
        {hints}
        <p className="graph-overview-hint">
          {translate(
            "Drag to arrange nodes. Double-click or press P to pin a node. Saved views keep your arrangement.",
          )}
        </p>
      </div>
    );
  return (
    <div className="graph-overview">
      {analysis && (
        <section
          className="graph-overview-summary"
          aria-labelledby="graph-overview-title"
        >
          <h3 id="graph-overview-title">{translate("Review priority")}</h3>
          <div className="graph-overview-score">
            <strong>{analysis.metrics.review_priority}</strong>
            <small>{translate("of 100 rule points")}</small>
          </div>
          {!!(
            companyFlags?.registerListed.length ||
            companyFlags?.kgdListed?.length
          ) && (
            <dl className="graph-overview-facts">
              {!!companyFlags.registerListed.length && (
                <div className="graph-overview-flag">
                  <dt>{translate("In the register")}</dt>
                  <dd>{companyFlags.registerListed.length}</dd>
                </div>
              )}
              {!!companyFlags.kgdListed?.length && (
                <div className="graph-overview-flag">
                  <dt>{translate("In KGD lists")}</dt>
                  <dd>{companyFlags.kgdListed.length}</dd>
                </div>
              )}
            </dl>
          )}
          {credits.length > 0 && (
            <ul
              className="graph-overview-credits"
              aria-label={translate("What adds points")}
            >
              {credits.map((item) => (
                <li key={item.finding_id}>
                  <span>{item.label}</span>
                  <strong>+{item.points}</strong>
                </li>
              ))}
            </ul>
          )}
        </section>
      )}
      {explanation && opening && (
        <section
          className="graph-overview-explanation"
          aria-labelledby="graph-overview-explanation-title"
        >
          <h4
            className="graph-inspector-section"
            id="graph-overview-explanation-title"
          >
            {translate("In short")}
          </h4>
          <p className="graph-overview-opening" lang={shown.language}>
            {opening}
          </p>
          {languageNote && (
            <p className="graph-overview-note">{translate(languageNote)}</p>
          )}
          <button
            type="button"
            className="graph-inspector-action"
            onClick={onReadExplanation}
          >
            {translate("Read the full explanation")}
          </button>
        </section>
      )}
    </div>
  );
}

/** Told to screen readers only: the screen already shows the result. */
const QUIET_STATUS = /^(Loading|No saved view|Saved view restored|Selected )/;

const RELATIONSHIP_ICONS: Record<Relationship, LucideIcon> = {
  director: UserIcon,
  owner: BriefcaseBusinessIcon,
  address: MapPinIcon,
  phone: SmartphoneIcon,
  email: MailIcon,
};
function RelationshipIcon({ type }: { type: Relationship }) {
  const Icon = RELATIONSHIP_ICONS[type];
  return <Icon aria-hidden="true" />;
}

export function GraphExplorer({
  graph,
  companyFlags = null,
  overview = null,
  onReadExplanation,
}: {
  graph: GraphResponse;
  companyFlags?: CompanyFlags | null;
  overview?: GraphOverview | null;
  /** Shows the part of the page that holds the saved explanation. */
  onReadExplanation?: () => void;
}) {
  const { language } = useI18n();
  const helpId = useId();
  const legendId = useId();
  const [legendOpen, setLegendOpen] = useState(false);
  const [idle, setIdle] = useState(true);
  const { user, csrfToken, loading: sessionLoading } = useSession();
  const { ref: workspace, active: decorationActive } =
    useDecorationActive<HTMLElement>();
  const canvas = useRef<HTMLDivElement>(null);
  const motionActive = useRef(decorationActive);
  motionActive.current = decorationActive;
  const inspector = useRef<HTMLDivElement>(null),
    controller = useRef<Controller | null>(null);
  const revision = useRef(0),
    saveAbort = useRef<AbortController | null>(null);
  const viewReadAbort = useRef<AbortController | null>(null),
    viewReadSequence = useRef(0);
  const [status, setStatusMessage] = useState<{
    key: string;
    values?: MessageValues;
  }>({ key: "Loading saved view…" });
  const setStatus = (key: string, values?: MessageValues) =>
    setStatusMessage({ key, values });
  const [ready, setReady] = useState(false),
    [saving, setSaving] = useState(false);
  const [privateViewReady, setPrivateViewReady] = useState(false),
    [readingView, setReadingView] = useState(false),
    [saveFeedback, setSaveFeedback] = useState<{
      state: "success" | "error" | "loading" | "info";
      message: string;
      retryView?: boolean;
    } | null>(null);
  const [hasSavedView, setHasSavedView] = useState(false);
  const [filters, setFilters] = useState<Relationship[]>([...RELATIONSHIPS]),
    [frozen, setFrozen] = useState(false),
    [query, setQuery] = useState(""),
    [matches, setMatches] = useState<Node[]>([]),
    [expanded, setExpanded] = useState(false);
  // Optional supplier-customer contract layer: off by default, read on demand,
  // never mixed with the saved relationships between suppliers.
  const [contractLayer, setContractLayer] = useState<ContractLayerMode>("off"),
    [layerData, setLayerData] = useState<ContractLayer | null>(null),
    [layerState, setLayerState] = useState<"idle" | "loading" | "error">(
      "idle",
    );
  // The current arrangement and view state survive switching the layer.
  const carry = useRef<{
    view: ViewPayload;
    revision: number;
    hasSavedView: boolean;
    privateViewReady: boolean;
  } | null>(null);
  const layerSnapshot = graph.snapshot_id;
  useEffect(() => {
    setContractLayer("off");
    setLayerData(null);
    setLayerState("idle");
  }, [layerSnapshot]);
  useEffect(() => {
    if (contractLayer === "off" || layerData) return;
    const abort = new AbortController();
    setLayerState("loading");
    getJson<ContractLayer>(
      queryPath(`clusters/${graph.cluster}/contracts/`, {
        version: graph.version,
      }),
      abort.signal,
    )
      .then((data) => {
        setLayerData(data);
        setLayerState("idle");
      })
      .catch(() => {
        if (!abort.signal.aborted) setLayerState("error");
      });
    return () => abort.abort();
  }, [contractLayer, layerData, graph.cluster, graph.version]);
  const layered = useMemo(
    () => withContractLayer(graph, layerData, contractLayer),
    [graph, layerData, contractLayer],
  );
  const chooseLayer = (mode: ContractLayerMode) => {
    if (mode === contractLayer) return;
    const view = controller.current?.collect();
    if (view)
      carry.current = {
        // With the layer on, drop the camera: the graph settles and fits, so
        // customers placed around their suppliers are all in view.
        view: mode === "off" ? view : { ...view, zoom: undefined },
        revision: revision.current,
        hasSavedView,
        privateViewReady,
      };
    setContractLayer(mode);
  };
  const relationshipCounts = new Map<string, number>();
  for (const edge of graph.graph.links)
    relationshipCounts.set(
      edge.type,
      (relationshipCounts.get(edge.type) ?? 0) + 1,
    );
  useEffect(() => {
    if (!expanded) return;
    // The expanded stage is a temporary overlay: Escape leaves it, the page does not scroll behind it.
    const leave = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !event.defaultPrevented) setExpanded(false);
    };
    // Leaving browser fullscreen (Escape or the browser's own control) also leaves the overlay.
    const fullscreen = () => {
      if (!document.fullscreenElement) setExpanded(false);
    };
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    document.addEventListener("keydown", leave);
    document.addEventListener("fullscreenchange", fullscreen);
    return () => {
      document.body.style.overflow = overflow;
      document.removeEventListener("keydown", leave);
      document.removeEventListener("fullscreenchange", fullscreen);
      if (document.fullscreenElement === workspace.current)
        void document.exitFullscreen?.().catch(() => undefined);
    };
  }, [expanded, workspace]);
  const toggleExpanded = () => {
    const section = workspace.current;
    if (!expanded) {
      setExpanded(true);
      // The browser top layer sits above the workspace shell; without the
      // Fullscreen API the CSS overlay is used alone.
      void section?.requestFullscreen?.().catch(() => undefined);
    } else setExpanded(false);
    // Let the stage take its new size before fitting.
    requestAnimationFrame(() => controller.current?.fit());
  };
  const readExplanation = () => {
    // The saved explanation sits below the graph on the group page.
    onReadExplanation?.();
    if (expanded) setExpanded(false);
    requestAnimationFrame(() => {
      const target = document.getElementById(SAVED_EXPLANATION_ID);
      if (!target) return;
      target.scrollIntoView({
        behavior: motionActive.current ? "smooth" : "auto",
        block: "start",
      });
      target.focus({ preventScroll: true });
    });
  };
  const download = (format: "svg" | "png") => {
    const markup = controller.current?.exportSvg();
    if (!markup) return;
    const name = `iz2-group-${graph.cluster.slice(0, 8)}-v${graph.version ?? "current"}`;
    const save = (blob: Blob, extension: string) => {
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = `${name}.${extension}`;
      link.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    };
    const svgBlob = new Blob([markup], { type: "image/svg+xml;charset=utf-8" });
    if (format === "svg") {
      save(svgBlob, "svg");
      setStatus("Graph image downloaded.");
      return;
    }
    const image = new Image();
    const source = URL.createObjectURL(svgBlob);
    image.onload = () => {
      const scale = 2;
      const output = document.createElement("canvas");
      output.width = image.width * scale;
      output.height = image.height * scale;
      const context = output.getContext("2d");
      URL.revokeObjectURL(source);
      if (!context) {
        setStatus("The image could not be prepared in this browser.");
        return;
      }
      context.scale(scale, scale);
      context.drawImage(image, 0, 0);
      output.toBlob((blob) => {
        if (blob) {
          save(blob, "png");
          setStatus("Graph image downloaded.");
        } else setStatus("The image could not be prepared in this browser.");
      }, "image/png");
    };
    image.onerror = () => {
      URL.revokeObjectURL(source);
      setStatus("The image could not be prepared in this browser.");
    };
    image.src = source;
  };
  const authenticated = user.role !== "anonymous";
  useEffect(() => {
    setReady(false);
    setSaving(false);
    setPrivateViewReady(false);
    setReadingView(false);
    setSaveFeedback(null);
    setHasSavedView(false);
    if (
      sessionLoading ||
      !canvas.current ||
      !inspector.current ||
      !graph.graph.nodes.length
    )
      return;
    const abort = new AbortController();
    viewReadAbort.current = abort;
    const readSequence = ++viewReadSequence.current;
    let disposed = false;
    setReady(false);
    setSaving(false);
    setQuery("");
    setMatches([]);
    setStatus("Loading saved view…");
    setReadingView(authenticated);
    const mount = async () => {
      let payload: ViewPayload | null = null,
        browserViewLoaded = false,
        loadError = "",
        fetchedRevision = 0;
      const carried = carry.current;
      carry.current = null;
      if (carried) {
        payload = carried.view;
        fetchedRevision = carried.revision;
      } else if (authenticated) {
        try {
          const view = await getJson<GraphView>(
            queryPath(`clusters/${graph.cluster}/view/`, {
              version: graph.version,
            }),
            abort.signal,
          );
          if (!Number.isSafeInteger(view.revision) || view.revision < 0)
            throw new Error(
              "The saved view revision could not be read. Try again.",
            );
          payload = sanitizeView(view.payload);
          fetchedRevision = view.revision;
          // A successful empty account view may start from the guest layout.
          // Copying it to the account still requires an explicit Save view.
          if (view.payload === null && view.revision === 0) {
            try {
              const browserView = sanitizeView(
                JSON.parse(
                  localStorage.getItem(graphStorageKey(graph.cluster)) ??
                    "null",
                ),
              );
              if (browserView && Object.keys(browserView).length) {
                payload = browserView;
                browserViewLoaded = true;
              }
            } catch {
              /* An optional browser layout must not block an account view. */
            }
          }
        } catch (error) {
          if (abort.signal.aborted) return;
          loadError =
            error instanceof Error
              ? error.message
              : "Personal view is unavailable.";
        }
      } else {
        try {
          payload = sanitizeView(
            JSON.parse(
              localStorage.getItem(graphStorageKey(graph.cluster)) ?? "null",
            ),
          );
        } catch {
          loadError =
            "Browser storage is unavailable. The initial layout is shown.";
        }
      }
      if (
        disposed ||
        readSequence !== viewReadSequence.current ||
        !canvas.current ||
        !inspector.current
      )
        return;
      revision.current = fetchedRevision;
      setHasSavedView(
        carried ? carried.hasSavedView : !!payload && !browserViewLoaded,
      );
      controller.current = mountGraph(
        canvas.current,
        inspector.current,
        layered,
        payload,
        setStatus,
        setFilters,
        setFrozen,
        motionActive.current,
        setIdle,
      );
      setReady(true);
      setReadingView(false);
      setPrivateViewReady(
        carried ? carried.privateViewReady : authenticated && !loadError,
      );
      if (carried) {
        setStatus(
          layered === graph
            ? "Contract layer hidden."
            : "Contract layer shown. It is not part of the saved graph.",
        );
        return;
      }
      if (browserViewLoaded) {
        const message =
          "Browser view loaded. Save view to copy it to your account.";
        setStatus(message);
        setSaveFeedback({ state: "info", message });
      }
      if (loadError) {
        const message = loadError;
        setStatus(message);
        setSaveFeedback({ state: "error", message });
      }
    };
    void mount();
    return () => {
      disposed = true;
      viewReadSequence.current++;
      abort.abort();
      viewReadAbort.current?.abort();
      saveAbort.current?.abort();
      controller.current?.destroy();
      controller.current = null;
    };
  }, [layered, authenticated, user.id, sessionLoading]);

  useEffect(() => {
    controller.current?.setMotion(decorationActive);
  }, [decorationActive]);

  useEffect(() => {
    controller.current?.setLanguage();
  }, [language]);

  const flagKey = companyFlags
    ? `${companyFlags.asOf}:${companyFlags.registerListed.join(",")}:${(companyFlags.kgdListed ?? []).join(",")}`
    : "";
  // The key captures the flag content; a new object with equal content is not a change.
  const latestFlags = useRef(companyFlags);
  latestFlags.current = companyFlags;
  useEffect(() => {
    if (ready) controller.current?.setFlags(latestFlags.current);
  }, [ready, flagKey]);

  const retrySavedView = async () => {
    if (!authenticated || !controller.current || readingView || saving) return;
    const ownedController = controller.current;
    const request = ++viewReadSequence.current;
    viewReadAbort.current?.abort();
    const abort = new AbortController();
    viewReadAbort.current = abort;
    setReadingView(true);
    setPrivateViewReady(false);
    setSaveFeedback({
      state: "loading",
      message: "Reading your saved account view…",
    });
    try {
      const view = await getJson<GraphView>(
        queryPath("clusters/" + graph.cluster + "/view/", {
          version: graph.version,
        }),
        abort.signal,
      );
      if (
        abort.signal.aborted ||
        request !== viewReadSequence.current ||
        controller.current !== ownedController
      )
        return;
      if (!Number.isSafeInteger(view.revision) || view.revision < 0)
        throw new Error(
          "The saved view revision could not be read. Try again.",
        );
      revision.current = view.revision;
      ownedController.setSaved(sanitizeView(view.payload));
      setHasSavedView(!!view.payload);
      setPrivateViewReady(true);
      const message = view.payload
        ? "Latest account view loaded. Your current arrangement is unchanged. Save it or choose Restore saved view."
        : "No account view has been saved yet. Your current arrangement is unchanged and can now be saved.";
      setSaveFeedback({ state: "info", message });
      setStatus(message);
    } catch (error) {
      if (!abort.signal.aborted && request === viewReadSequence.current) {
        const message =
          error instanceof Error
            ? error.message
            : "Your saved view could not be loaded. Try again.";
        setSaveFeedback({ state: "error", message });
        setStatus(message);
      }
    } finally {
      if (!abort.signal.aborted && request === viewReadSequence.current)
        setReadingView(false);
    }
  };

  const save = async (remove = false) => {
    if (
      !controller.current ||
      !ready ||
      saving ||
      (graph.historical && !remove) ||
      (saveAbort.current && !saveAbort.current.signal.aborted) ||
      (authenticated && !privateViewReady)
    )
      return;
    const ownedController = controller.current;
    const payload = ownedController.collect();
    if (!authenticated) {
      try {
        if (remove) localStorage.removeItem(graphStorageKey(graph.cluster));
        else
          localStorage.setItem(
            graphStorageKey(graph.cluster),
            JSON.stringify(payload),
          );
        ownedController.setSaved(remove ? null : payload);
        setHasSavedView(!remove);
        const message = remove
          ? "Saved view removed from this browser. Your current arrangement is unchanged."
          : "View saved in this browser. Sign in to save across devices.";
        setStatus(message);
        setSaveFeedback({ state: "success", message });
      } catch {
        const message =
          "View could not be updated. Browser storage is unavailable.";
        setStatus(message);
        setSaveFeedback({ state: "error", message });
      }
      return;
    }
    if (!csrfToken || !graph.snapshot_id || !graph.graph_hash) {
      const message =
        "Session or graph information is unavailable. Reload before saving.";
      setStatus(message);
      setSaveFeedback({ state: "error", message });
      return;
    }
    setSaving(true);
    setSaveFeedback({
      state: "loading",
      message: remove
        ? "Removing your saved view…"
        : "Saving your personal view…",
    });
    const abort = new AbortController();
    saveAbort.current = abort;
    try {
      const result = await apiFetch<GraphView>(
        "clusters/" + graph.cluster + "/view/",
        {
          method: remove ? "DELETE" : "PUT",
          csrfToken,
          signal: abort.signal,
          body: remove
            ? { revision: revision.current }
            : {
                snapshot_id: graph.snapshot_id,
                graph_hash: graph.graph_hash,
                revision: revision.current,
                payload,
              },
        },
      );
      if (abort.signal.aborted || controller.current !== ownedController)
        return;
      if (
        !Number.isSafeInteger(result.revision) ||
        result.revision < 0 ||
        (remove ? result.payload !== null : !result.payload)
      )
        throw new ApiError(
          "The server did not confirm the update. Reload the saved account view before trying again.",
          200,
          "invalid_response",
        );
      revision.current = result.revision;
      ownedController.setSaved(result.payload);
      setHasSavedView(!remove);
      setStatus(
        remove
          ? "Saved view removed. Your current arrangement is unchanged."
          : "Personal view saved.",
      );
      setSaveFeedback({
        state: "success",
        message: remove
          ? "Saved view removed from your account. Save view can save this arrangement again."
          : "View saved to your account. Restore saved view returns to this arrangement.",
      });
    } catch (error) {
      if (!abort.signal.aborted && controller.current === ownedController) {
        const conflict = error instanceof ApiError && error.status === 409;
        const graphChanged =
          conflict && /current graph changed/i.test(error.serverMessage ?? "");
        if (
          error instanceof ApiError &&
          (conflict ||
            error.status === 403 ||
            error.code === "invalid_response")
        )
          setPrivateViewReady(false);
        const message = graphChanged
          ? "The current graph changed. Reload this page to open the latest graph before saving."
          : conflict
            ? "Graph or view changed in another tab. Reload the saved account view before saving."
            : error instanceof ApiError && error.status === 403
              ? "View was not updated. Sign in again or reload the page before trying again."
              : error instanceof Error
                ? error.message
                : "View could not be updated.";
        setStatus(message);
        setSaveFeedback({
          state: "error",
          message,
          retryView:
            !graphChanged &&
            !(error instanceof ApiError && error.status === 403),
        });
      }
    } finally {
      if (saveAbort.current === abort) saveAbort.current = null;
      if (!abort.signal.aborted && controller.current === ownedController)
        setSaving(false);
    }
  };
  const updateSearch = (value: string) => {
    setQuery(value);
    setMatches(
      value.trim()
        ? (controller.current?.search(value) ?? []).slice(0, 20)
        : [],
    );
  };
  return (
    <section
      className={`gp-card graph-workspace${expanded ? " graph-workspace-expanded" : ""}`}
      ref={workspace}
      aria-label={translate("Relationship explorer")}
      data-motion-active={decorationActive}
    >
      <div className="graph-toolbar">
        <h2>{translate("Network evidence")}</h2>
        <label className="graph-search">
          <span className="sr-only">{translate("Find a node")}</span>
          <div className="graph-search-input">
            <SearchIcon />
            <input
              value={query}
              onChange={(event) => updateSearch(event.target.value)}
              placeholder={translate("Company, BIN, person or contact")}
              disabled={!ready}
            />
          </div>
        </label>
        <Popover
          className="graph-menu"
          label={
            <>
              <SlidersHorizontalIcon aria-hidden="true" />
              {translate("View")}
            </>
          }
        >
          <button
            className="gp-button"
            disabled={!ready}
            onClick={() => controller.current?.fit()}
          >
            <Maximize2Icon /> {translate("Fit")}{" "}
          </button>
          <button
            className="gp-button"
            disabled={!ready}
            onClick={() => controller.current?.reset()}
          >
            <RotateCcwIcon /> {translate("Reset layout")}{" "}
          </button>
          <button
            className="gp-button"
            disabled={!ready || !hasSavedView}
            onClick={() => controller.current?.restore()}
          >
            <RefreshCwIcon /> {translate("Restore saved view")}{" "}
          </button>
          <button
            className="gp-button"
            disabled={
              !ready ||
              saving ||
              readingView ||
              graph.historical ||
              (authenticated && !privateViewReady)
            }
            aria-describedby={saveFeedback ? "graph-save-feedback" : undefined}
            aria-busy={saving}
            onClick={() => void save()}
            title={
              graph.historical
                ? translate("Open the current graph before saving a view")
                : undefined
            }
          >
            <BookmarkIcon />
            {saving ? translate("Updating…") : translate("Save view")}
          </button>
          {hasSavedView && (
            <button
              className="gp-button"
              disabled={
                !ready ||
                saving ||
                readingView ||
                (authenticated && !privateViewReady)
              }
              onClick={() => void save(true)}
            >
              <XIcon /> {translate("Remove saved view")}{" "}
            </button>
          )}
          <button
            className="gp-button"
            disabled={!ready}
            aria-pressed={frozen}
            onClick={() => controller.current?.freeze()}
          >
            {frozen ? <LockOpenIcon /> : <LockIcon />}
            {frozen
              ? translate("Resume layout")
              : translate("Freeze positions")}
          </button>
          <button
            type="button"
            className="gp-button"
            disabled={!ready}
            onClick={() => download("svg")}
          >
            <DownloadIcon /> {translate("Download view as SVG")}
          </button>
          <button
            type="button"
            className="gp-button"
            disabled={!ready}
            onClick={() => download("png")}
          >
            <ImageDownIcon /> {translate("Download view as PNG")}
          </button>
        </Popover>
      </div>
      {saveFeedback && (
        <div
          id="graph-save-feedback"
          className="graph-save-feedback"
          data-state={saveFeedback.state}
          role={saveFeedback.state === "error" ? "alert" : undefined}
          aria-live={saveFeedback.state === "error" ? "assertive" : "polite"}
          aria-atomic="true"
        >
          <span>{translate(saveFeedback.message)}</span>
          {authenticated &&
            saveFeedback.retryView !== false &&
            !privateViewReady &&
            ready && (
              <button
                className="gp-button"
                disabled={readingView || saving}
                onClick={() => void retrySavedView()}
              >
                <RefreshCwIcon />
                {readingView
                  ? translate("Reading view…")
                  : translate("Reload saved account view")}
              </button>
            )}
        </div>
      )}
      {query.trim() && (
        <div className="graph-results" aria-label={translate("Matching nodes")}>
          {matches.length ? (
            matches.map((node) => (
              <button
                key={node.id}
                className="gp-button"
                onClick={() => controller.current?.select(node.id)}
              >
                {translate(node.kind)}: {node.name}
              </button>
            ))
          ) : (
            <p>{translate("No matching nodes.")}</p>
          )}
          {matches.length === 20 && (
            <small>{translate("Up to 20 matching nodes shown.")}</small>
          )}
        </div>
      )}
      <div className="graph-choices">
        <fieldset className="graph-filters">
          <legend className="sr-only">{translate("Relationships")}</legend>
          {RELATIONSHIPS.map((type) => (
            <label
              className={`filter-${type}${relationshipCounts.get(type) ? "" : " graph-filter-empty"}`}
              key={type}
              title={
                relationshipCounts.get(type)
                  ? undefined
                  : translate("No relationships of this type in this version")
              }
            >
              <input
                type="checkbox"
                aria-label={translate(type[0].toUpperCase() + type.slice(1))}
                checked={filters.includes(type)}
                disabled={!ready}
                onChange={(event) => {
                  const next = event.target.checked
                    ? [...filters, type]
                    : filters.filter((value) => value !== type);
                  setFilters(next);
                  controller.current?.filter(next);
                }}
              />
              <RelationshipIcon type={type} />
              {translate(type[0].toUpperCase() + type.slice(1))}
              <span className="graph-filter-count" aria-hidden="true">
                {relationshipCounts.get(type) ?? 0}
              </span>
            </label>
          ))}
        </fieldset>
        <fieldset className="graph-filters graph-layer">
          <legend className="sr-only">{translate("Contract layer")}</legend>
          <label className="filter-contract">
            <input
              type="checkbox"
              checked={contractLayer !== "off"}
              disabled={!ready}
              onChange={(event) =>
                chooseLayer(event.target.checked ? "amount" : "off")
              }
            />
            <FileSignatureIcon aria-hidden="true" />
            {translate("Contracts: supplier — customer")}
          </label>
          {contractLayer !== "off" && (
            <>
              {(["amount", "count"] as const).map((mode) => (
                <label className="filter-contract graph-layer-mode" key={mode}>
                  <input
                    type="radio"
                    name={`${helpId}-contract-width`}
                    checked={contractLayer === mode}
                    disabled={!ready}
                    onChange={() => chooseLayer(mode)}
                  />
                  {translate(
                    mode === "amount"
                      ? "Line width: amount"
                      : "Line width: number of contracts",
                  )}
                </label>
              ))}
              <span className="graph-layer-note" role="status">
                {layerState === "loading"
                  ? translate("Reading contracts…")
                  : layerState === "error"
                    ? translate("Contracts could not be read. Try again.")
                    : layerData && !layerData.links.length
                      ? translate("No saved contracts for these companies.")
                      : layerData
                        ? translate(
                            "{shown} of {total} customers · {contracts} contracts · {amount}. Not relationships between suppliers.",
                            {
                              shown: formatCount(
                                layerData.totals.shown_customers,
                              ),
                              total: formatCount(layerData.totals.customers),
                              contracts: formatCount(
                                layerData.totals.contracts,
                              ),
                              amount: formatCompactMoney(
                                layerData.totals.amount,
                              ),
                            },
                          )
                        : ""}
              </span>
              {layerState === "error" && (
                <button
                  type="button"
                  className="gp-button"
                  onClick={() => {
                    setLayerState("idle");
                    setLayerData(null);
                    setContractLayer("off");
                  }}
                >
                  {translate("Hide the contract layer")}
                </button>
              )}
            </>
          )}
        </fieldset>
      </div>
      {graph.graph.nodes.length ? (
        <div className="graph-panels">
          <div className="graph-stage">
            <div
              className="graph-canvas"
              ref={canvas}
              tabIndex={0}
              aria-label={translate(
                "Interactive saved graph. Use arrow keys to pan and plus or minus to zoom.",
              )}
            />
            {/* One legend strip at the top; Fit leaves room for it. */}
            <div
              className="graph-overlay graph-overlay-legend"
              data-open={legendOpen}
            >
              {/* Phones: the legend folds behind this button so it does not
                  cover the graph; wider screens always show the strip. */}
              <button
                type="button"
                className="graph-legend-toggle"
                aria-expanded={legendOpen}
                aria-controls={legendId}
                onClick={() => setLegendOpen((open) => !open)}
              >
                <InfoIcon aria-hidden="true" />
                {translate("Legend")}
                <ChevronDownIcon aria-hidden="true" />
              </button>
              <div
                id={legendId}
                className="graph-legend-card"
                role="group"
                aria-label={translate("Legend")}
              >
                {(
                  [
                    ["company", "Company", "Registry record"],
                    ["person", "Verified person", "Matched by identifier"],
                    ["contact", "Shared contact", "Weak evidence"],
                    ["role", "Role", "Director or owner"],
                    ["weak", "Weak contact", "Shared address, phone or email"],
                    ...(layered !== graph
                      ? ([
                          ["customer", "Customer", "Contract layer"],
                          [
                            "contract",
                            "Contract lines",
                            "Width by amount or number",
                          ],
                        ] as const)
                      : []),
                    ...(companyFlags?.registerListed.length ||
                    companyFlags?.kgdListed?.length
                      ? ([
                          ["flag", "Flagged company", "Register or KGD list"],
                        ] as const)
                      : []),
                  ] as const
                ).map(([kind, title, detail]) => (
                  <div
                    className="graph-legend-item"
                    key={kind}
                    title={translate(detail)}
                  >
                    <span className={`legend-mark legend-${kind}`} />
                    <span>{translate(title)}</span>
                  </div>
                ))}
              </div>
            </div>
            <div
              className="graph-canvas-controls"
              role="toolbar"
              aria-label={translate("Graph view controls")}
            >
              <span className="graph-help">
                <button
                  type="button"
                  className="graph-canvas-control"
                  aria-label={translate("How to use the graph")}
                  aria-describedby={helpId}
                >
                  <CircleHelpIcon />
                </button>
                <span className="graph-help-tip" role="tooltip" id={helpId}>
                  {translate(
                    "Click to focus · drag to arrange · scroll to zoom · F fits · Esc clears",
                  )}
                  <br />
                  {translate(
                    "A path through a shared person or contact is different from a direct company relationship. Unknown legal periods remain unconfirmed.",
                  )}
                </span>
              </span>
              <span className="graph-canvas-separator" aria-hidden="true" />
              <button
                type="button"
                className="graph-canvas-control"
                disabled={!ready}
                onClick={() => controller.current?.zoomBy(1.25)}
                aria-label={translate("Zoom in")}
                title={translate("Zoom in")}
              >
                <ZoomInIcon />
              </button>
              <button
                type="button"
                className="graph-canvas-control"
                disabled={!ready}
                onClick={() => controller.current?.zoomBy(0.8)}
                aria-label={translate("Zoom out")}
                title={translate("Zoom out")}
              >
                <ZoomOutIcon />
              </button>
              <button
                type="button"
                className="graph-canvas-control"
                disabled={!ready}
                onClick={() => controller.current?.fit()}
                aria-label={translate("Fit graph to view")}
                title={translate("Fit graph to view")}
              >
                <Maximize2Icon />
              </button>
              <span className="graph-canvas-separator" aria-hidden="true" />
              <button
                type="button"
                className="graph-canvas-control"
                aria-pressed={expanded}
                onClick={toggleExpanded}
                aria-label={translate(
                  expanded ? "Exit expanded view" : "Expand graph",
                )}
                title={translate(
                  expanded ? "Exit expanded view" : "Expand graph",
                )}
              >
                {expanded ? <Minimize2Icon /> : <ScanIcon />}
              </button>
            </div>
          </div>
          <aside className="graph-inspector">
            {idle && ready && (
              <OverviewPanel
                overview={overview}
                companyFlags={companyFlags}
                onReadExplanation={readExplanation}
              />
            )}
            <div ref={inspector} />
          </aside>
        </div>
      ) : (
        <div className="empty-state">
          <h3>{translate("No saved graph")}</h3>
          <p>{translate("This group has no nodes in the selected version.")}</p>
        </div>
      )}
      <div className="graph-footer">
        <p
          className={QUIET_STATUS.test(status.key) ? "sr-only" : "graph-status"}
          role="status"
        >
          {graph.graph.nodes.length
            ? translate(
                status.key,
                status.values && {
                  ...status.values,
                  ...(typeof status.values.type === "string"
                    ? { type: translate(status.values.type) }
                    : {}),
                },
              )
            : translate("No nodes in this saved version.")}
        </p>
        <button
          type="button"
          className="gp-button graph-footer-clear"
          hidden={idle}
          disabled={!ready}
          onClick={() => {
            controller.current?.clear();
            setQuery("");
            setMatches([]);
          }}
        >
          <XIcon aria-hidden="true" /> {translate("Clear selection")}
        </button>
      </div>
    </section>
  );
}
