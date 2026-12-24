/**
 * A small force layout drawn on canvas. Two kinds of scene share it: a map of
 * many relationship groups, and one group close up. It knows nothing about the
 * API or React: scenes come in as plain data and picks go out as node ids.
 */
export type NodeKind =
  | "person"
  | "company"
  | "address"
  | "phone"
  | "email"
  | "customer"
  | "contract";
/** weak: dotted; strong: accent; plain: grey; leaf: a contract on a company. */
export type EdgeKind = "weak" | "strong" | "plain" | "leaf";

export interface SceneGroup {
  id: string;
  name: string;
  /** Shown instead of the name while the group is under the pointer. */
  detail?: string;
  strong: boolean;
  priority?: number;
}
export interface SceneNode {
  id: string;
  group: string;
  kind: NodeKind;
  radius: number;
  /** The shared fact that links companies, drawn round. */
  hub?: boolean;
  label?: string;
  /** Where a close-up node likes to be, from the centre of the scene. */
  home?: [number, number];
}
export interface SceneEdge {
  from: string;
  to: string;
  length: number;
  kind: EdgeKind;
}
export interface Scene {
  /** A new key lays the scene out again. */
  key: string;
  view: "map" | "group";
  groups: SceneGroup[];
  nodes: SceneNode[];
  edges: SceneEdge[];
}
export interface Pick {
  node: string;
  group: string;
}

interface Group extends SceneGroup {
  anchorX: number;
  anchorY: number;
  x: number;
  y: number;
  radius: number;
  heat: number;
  members: Node[];
}
interface Node extends Omit<SceneNode, "group"> {
  owner: Group;
  close: boolean;
  x: number;
  y: number;
  speedX: number;
  speedY: number;
  homeX: number;
  homeY: number;
  phase: number;
  heat: number;
  grow: number;
}
interface Edge extends Omit<SceneEdge, "from" | "to"> {
  a: Node;
  b: Node;
  phase: number;
}
interface Camera {
  zoom: number;
  x: number;
  y: number;
}
interface Point {
  /** On the canvas, in CSS pixels. */
  screenX: number;
  screenY: number;
  /** In the scene. */
  x: number;
  y: number;
}

const ICONS: Partial<Record<NodeKind, string>> = {
  person: "M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8ZM4 21a8 8 0 0 1 16 0",
  company:
    "M4 21V5a1 1 0 0 1 1-1h9a1 1 0 0 1 1 1v16M15 10h4a1 1 0 0 1 1 1v10M2 21h20M8 8h3M8 12h3M8 16h3",
  address:
    "M12 21s7-6.2 7-11.5a7 7 0 0 0-14 0C5 14.8 12 21 12 21ZM12 12a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5Z",
  phone:
    "M8 3h8a1 1 0 0 1 1 1v16a1 1 0 0 1-1 1H8a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1ZM11 18h2",
  email:
    "M4 6h16a1 1 0 0 1 1 1v10a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1ZM3.5 7.5 12 13l8.5-5.5",
  customer: "M12 3l8 5H4ZM6 8v9M10 8v9M14 8v9M18 8v9M4 20h16",
};
const COLOURS = {
  surface: "--c-surface",
  ink: "--c-ink",
  inverse: "--c-bg",
  muted: "--c-muted",
  line: "--c-line-strong",
  grid: "--c-line",
  primary: "--c-primary",
  onPrimary: "--c-on-primary",
  accent: "--c-accent",
  soft: "--c-soft",
} as const;
const MIN_ZOOM = 0.4;
const MAX_ZOOM = 3.2;
const CELL_WIDTH = 206;
const CELL_HEIGHT = 166;
const clampZoom = (zoom: number) =>
  Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, zoom));

export class GraphEngine {
  private readonly context: CanvasRenderingContext2D | null;
  private readonly icons = new Map<NodeKind, Path2D>();
  private scene: Scene | null = null;
  private groups: Group[] = [];
  private nodes: Node[] = [];
  private edges: Edge[] = [];
  private width = 0;
  private height = 0;
  private ratio = 1;
  private columns = 0;
  private frame = 0;
  private frames = 0;
  private visible = false;
  private settled = false;
  private camera: Camera = { zoom: 1, x: 0, y: 0 };
  private target: Camera | null = null;
  /** Keep the whole scene in view until the visitor moves it. */
  private follow = true;
  private hovered: Node | null = null;
  private drag: {
    node: Node;
    x: number;
    y: number;
    offsetX: number;
    offsetY: number;
    startX: number;
    startY: number;
    moved: boolean;
  } | null = null;
  private pan: {
    x: number;
    y: number;
    startX: number;
    startY: number;
    node: Node | null;
    moved: boolean;
  } | null = null;
  private colours = {} as Record<keyof typeof COLOURS, string>;
  private readonly cleanup: (() => void)[] = [];
  onPick: ((pick: Pick | null) => void) | null = null;

  constructor(
    private readonly canvas: HTMLCanvasElement,
    private readonly animated: boolean,
  ) {
    this.context = canvas.getContext("2d");
    if (!this.context) return;
    this.listen();
    if (typeof ResizeObserver !== "undefined") {
      const resize = new ResizeObserver(() => this.resize());
      resize.observe(canvas);
      this.cleanup.push(() => resize.disconnect());
    }
    if (typeof IntersectionObserver !== "undefined") {
      const seen = new IntersectionObserver((entries) => {
        this.visible = entries[entries.length - 1].isIntersecting;
        this.run();
      });
      seen.observe(canvas);
      this.cleanup.push(() => seen.disconnect());
    }
  }

  destroy() {
    cancelAnimationFrame(this.frame);
    this.cleanup.forEach((undo) => undo());
  }

  setScene(scene: Scene) {
    const same = this.scene?.key === scene.key;
    this.scene = scene;
    if (same) {
      // Same layout, new words (the interface language changed).
      this.groups.forEach((group, i) =>
        Object.assign(group, {
          name: scene.groups[i].name,
          detail: scene.groups[i].detail,
        }),
      );
      this.nodes.forEach((node, i) => (node.label = scene.nodes[i].label));
      this.redraw();
    } else if (this.width) this.layOut();
    else this.resize();
  }

  /** Reads the palette again; called when it changes. */
  recolour() {
    const style = getComputedStyle(this.canvas);
    for (const key of Object.keys(COLOURS) as (keyof typeof COLOURS)[])
      this.colours[key] = style.getPropertyValue(COLOURS[key]).trim() || "#888";
    this.redraw();
  }

  zoomBy(factor: number) {
    const from = this.target ?? this.camera;
    this.follow = false;
    this.target = {
      zoom: clampZoom(from.zoom * factor),
      x: from.x * factor,
      y: from.y * factor,
    };
    this.redraw();
  }

  fit() {
    this.follow = true;
    this.target = null;
    this.redraw();
  }

  private get isMap() {
    return this.scene?.view === "map";
  }

  private run() {
    cancelAnimationFrame(this.frame);
    if (!this.visible || !this.animated) return;
    const tick = (time: number) => {
      this.step(time);
      this.frame = requestAnimationFrame(tick);
    };
    this.frame = requestAnimationFrame(tick);
  }

  /** Without a running clock every change is drawn at once. */
  private redraw() {
    if (!this.animated && this.width && this.scene) this.step(0);
  }

  private resize() {
    const { clientWidth, clientHeight } = this.canvas;
    if (!this.context || !clientWidth || !clientHeight) return;
    if (clientWidth !== this.width || clientHeight !== this.height) {
      this.width = clientWidth;
      this.height = clientHeight;
      this.ratio = Math.min(2, window.devicePixelRatio || 1);
      this.canvas.width = Math.round(clientWidth * this.ratio);
      this.canvas.height = Math.round(clientHeight * this.ratio);
    }
    if (!this.colours.ink) this.recolour();
    if (!this.scene) return;
    if (
      !this.nodes.length ||
      (this.isMap && this.countColumns() !== this.columns)
    )
      this.layOut();
    // Setting the size clears the canvas, so it is drawn again right away.
    this.step(this.animated ? performance.now() : 0);
  }

  private countColumns() {
    const count = this.scene?.groups.length ?? 1;
    const fill = Math.sqrt((count * this.width) / this.height) * 0.86;
    return Math.max(2, Math.round(fill));
  }

  private layOut() {
    const { scene } = this;
    if (!scene) return;
    this.hovered = this.drag = this.pan = this.target = null;
    this.follow = true;
    this.settled = false;
    this.columns = this.countColumns();
    const count = scene.groups.length;
    const rows = Math.ceil(count / this.columns);
    this.groups = scene.groups.map((group, i) => {
      const row = Math.floor(i / this.columns);
      const inRow = Math.min(this.columns, count - row * this.columns);
      const column = (i % this.columns) - (inRow - 1) / 2;
      return {
        ...group,
        // Rows are shifted and nudged, so the map does not read as a grid.
        anchorX: this.isMap ? column * CELL_WIDTH + (row % 2 ? 30 : -30) : 0,
        anchorY: this.isMap
          ? (row - (rows - 1) / 2) * CELL_HEIGHT + ((i * 37) % 17) - 8
          : 0,
        x: 0,
        y: 0,
        radius: 0,
        heat: 0,
        members: [],
      };
    });
    const groups = new Map(this.groups.map((group) => [group.id, group]));
    this.nodes = scene.nodes.map(({ group, ...node }, i) => {
      const owner = groups.get(group)!;
      const angle = i * 2.4;
      const [homeX, homeY] = node.home ?? [owner.anchorX, owner.anchorY];
      const pull = node.home ? 0.25 : 1;
      const result: Node = {
        ...node,
        owner,
        close: !this.isMap && node.kind !== "contract",
        x: homeX * pull + Math.cos(angle) * 8,
        y: homeY * pull + Math.sin(angle) * 8,
        speedX: Math.cos(angle) * 5,
        speedY: Math.sin(angle) * 5,
        homeX,
        homeY,
        phase: i * 1.7,
        heat: 1,
        grow: this.animated ? 0 : 1,
      };
      owner.members.push(result);
      return result;
    });
    const nodes = new Map(this.nodes.map((node) => [node.id, node]));
    this.edges = scene.edges.map(({ from, to, ...edge }, i) => ({
      ...edge,
      a: nodes.get(from)!,
      b: nodes.get(to)!,
      phase: (i * 0.37) % 1,
    }));
    // Without animation the layout settles before it is first shown.
    if (!this.animated) for (let i = 0; i < 400; i++) this.move(i * 16);
    this.redraw();
  }

  private move(time: number) {
    const { nodes, drag } = this;
    const sway = this.animated ? 0.055 : 0;
    for (let i = 0; i < nodes.length; i++) {
      const a = nodes[i];
      for (let j = i + 1; j < nodes.length; j++) {
        const b = nodes[j];
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const square = dx * dx + dy * dy + 0.5;
        if (square > 26000) continue;
        const distance = Math.sqrt(square);
        const both = a.close && b.close;
        const room = a.radius + b.radius + (both ? 60 : 9);
        const charge = both
          ? 5200
          : a.kind === "contract" || b.kind === "contract"
            ? 160
            : 420;
        const push =
          charge / square + (distance < room ? (room - distance) * 0.09 : 0);
        const pushX = (dx / distance) * push;
        const pushY = (dy / distance) * push;
        const shareA = a.close ? 0.5 : 1;
        const shareB = b.close ? 0.5 : 1;
        a.speedX -= pushX * shareA;
        a.speedY -= pushY * shareA;
        b.speedX += pushX * shareB;
        b.speedY += pushY * shareB;
      }
      const pull = a.close
        ? 0.006
        : a.kind === "contract"
          ? 0
          : a.hub
            ? 0.012
            : 0.004;
      a.speedX +=
        (a.homeX - a.x) * pull + Math.sin(time * 0.0007 + a.phase) * sway;
      a.speedY +=
        (a.homeY - a.y) * pull + Math.cos(time * 0.0009 + a.phase * 1.3) * sway;
    }
    for (const { a, b, length, kind } of this.edges) {
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const distance = Math.hypot(dx, dy) || 1;
      const leaf = kind === "leaf";
      const force = ((distance - length) / distance) * (leaf ? 0.05 : 0.022);
      const shareA = leaf ? 0.12 : 1;
      a.speedX += dx * force * shareA;
      a.speedY += dy * force * shareA;
      b.speedX -= dx * force;
      b.speedY -= dy * force;
    }
    for (const node of nodes) {
      if (drag?.node === node) {
        // Let go, it keeps the speed of the hand.
        node.speedX = (drag.x - node.x) * 0.9;
        node.speedY = (drag.y - node.y) * 0.9;
        node.x = drag.x;
        node.y = drag.y;
        continue;
      }
      node.speedX *= 0.86;
      node.speedY *= 0.86;
      const speed = Math.hypot(node.speedX, node.speedY);
      if (speed > 26) {
        node.speedX *= 26 / speed;
        node.speedY *= 26 / speed;
      }
      node.x += node.speedX;
      node.y += node.speedY;
    }
  }

  /** The camera that shows the whole scene. */
  private overview(): Camera {
    let left = Infinity;
    let right = -Infinity;
    let top = Infinity;
    let bottom = -Infinity;
    for (const { x, y, radius, close } of this.nodes) {
      const side = radius + (close ? 60 : 0);
      left = Math.min(left, x - side);
      right = Math.max(right, x + side);
      top = Math.min(top, y - radius);
      bottom = Math.max(bottom, y + radius + (close ? 34 : 0));
    }
    // The captions under the groups must stay on the canvas as well.
    if (this.isMap)
      for (const { x, name } of this.groups) {
        if (!x) continue;
        const half = Math.min(name.length, 30) * 4.2;
        left = Math.min(left, x - half);
        right = Math.max(right, x + half);
      }
    const padding = this.isMap ? 26 : 22;
    const captions = this.isMap ? 40 : 30;
    const zoom = Math.max(
      0.35,
      Math.min(
        this.isMap ? 1.25 : 1.3,
        (this.width - padding * 2) / (right - left),
        (this.height - padding - captions) / (bottom - top),
      ),
    );
    return {
      zoom,
      x: (-(left + right) / 2) * zoom,
      y: (-(top + bottom) / 2) * zoom - (captions - padding) / 2,
    };
  }

  private step(time: number) {
    if (!this.nodes.length) return;
    if (this.animated) this.move(time);
    const goal =
      this.target ?? (this.follow && !this.drag ? this.overview() : null);
    if (goal) {
      const ease = this.animated && this.settled ? 0.09 : 1;
      this.camera.zoom += (goal.zoom - this.camera.zoom) * ease;
      this.camera.x += (goal.x - this.camera.x) * ease;
      this.camera.y += (goal.y - this.camera.y) * ease;
    }
    this.settled = true;
    if (this.animated && ++this.frames % 30 === 0) this.recolour();
    this.draw(time);
  }

  private neighbours(focus: Node): Set<Node> {
    if (this.isMap) return new Set(focus.owner.members);
    const near = new Set([focus]);
    for (const { a, b } of this.edges) {
      if (a === focus) near.add(b);
      if (b === focus) near.add(a);
    }
    return near;
  }

  private draw(time: number) {
    const paint = this.context;
    if (!paint) return;
    const { width, height, ratio, camera, colours, isMap } = this;
    paint.setTransform(ratio, 0, 0, ratio, 0, 0);
    paint.globalAlpha = 1;
    paint.clearRect(0, 0, width, height);
    const originX = width / 2 + camera.x;
    const originY = height / 2 + camera.y;
    let cell = 24 * camera.zoom;
    while (cell < 17) cell *= 2;
    paint.fillStyle = colours.grid;
    for (let x = ((originX % cell) + cell) % cell; x < width; x += cell)
      for (let y = ((originY % cell) + cell) % cell; y < height; y += cell)
        paint.fillRect(x, y, 1.4, 1.4);
    paint.translate(originX, originY);
    paint.scale(camera.zoom, camera.zoom);

    const focus = this.hovered;
    const near = focus ? this.neighbours(focus) : null;
    const ease = this.animated ? 0.16 : 1;
    for (const node of this.nodes) {
      node.heat += ((near && !near.has(node) ? 0.22 : 1) - node.heat) * ease;
      node.grow += ((node === focus ? 1.16 : 1) - node.grow) * ease;
    }
    if (isMap) this.drawHalos(paint, focus, ease);
    paint.lineCap = "round";
    for (const edge of this.edges) this.drawEdge(paint, edge, time);
    paint.setLineDash([]);
    for (const node of this.nodes) this.drawNode(paint, node);
    this.drawLabels(paint, focus);
    paint.globalAlpha = 1;
  }

  private drawHalos(
    paint: CanvasRenderingContext2D,
    focus: Node | null,
    ease: number,
  ) {
    for (const group of this.groups) {
      const { members } = group;
      group.x = members.reduce((sum, n) => sum + n.x, 0) / members.length;
      group.y = members.reduce((sum, n) => sum + n.y, 0) / members.length;
      group.radius =
        13 +
        Math.max(
          ...members.map(
            (n) => Math.hypot(n.x - group.x, n.y - group.y) + n.radius,
          ),
        );
      group.heat += ((focus?.owner === group ? 1 : 0) - group.heat) * ease;
      paint.beginPath();
      paint.arc(group.x, group.y, group.radius + group.heat * 5, 0, 7);
      paint.globalAlpha = (group.strong ? 0.1 : 0.05) + group.heat * 0.1;
      paint.fillStyle = group.strong
        ? this.colours.primary
        : this.colours.muted;
      paint.fill();
    }
  }

  private drawEdge(paint: CanvasRenderingContext2D, edge: Edge, time: number) {
    const { a, b, kind } = edge;
    const { colours, isMap } = this;
    const heat = Math.min(a.heat, b.heat);
    const bend = kind === "leaf" ? 0 : isMap ? 0.17 : 0.13;
    const middleX = (a.x + b.x) / 2 - (b.y - a.y) * bend;
    const middleY = (a.y + b.y) / 2 + (b.x - a.x) * bend;
    const strong = kind === "strong";
    paint.globalAlpha = heat * (kind === "leaf" ? 0.55 : 0.8);
    paint.strokeStyle = strong ? colours.accent : colours.line;
    paint.lineWidth = isMap ? 1.8 : kind === "leaf" ? 1.2 : strong ? 2.6 : 2;
    paint.setLineDash(kind === "weak" ? [2, 9] : []);
    paint.beginPath();
    paint.moveTo(a.x, a.y);
    paint.quadraticCurveTo(middleX, middleY, b.x, b.y);
    paint.stroke();
    if (!this.animated || kind === "leaf" || kind === "weak") return;
    // A pulse runs along the edge.
    const at = (time * (isMap ? 0.00028 : 0.00034) + edge.phase) % 1;
    const rest = 1 - at;
    const x = rest * rest * a.x + 2 * rest * at * middleX + at * at * b.x;
    const y = rest * rest * a.y + 2 * rest * at * middleY + at * at * b.y;
    paint.globalAlpha = heat * Math.sin(at * Math.PI);
    paint.fillStyle = strong ? colours.primary : colours.muted;
    paint.beginPath();
    paint.arc(x, y, isMap ? 2.6 : 4.4, 0, 7);
    paint.fill();
  }

  private drawNode(paint: CanvasRenderingContext2D, node: Node) {
    const { colours, isMap } = this;
    const { x, y, kind, hub } = node;
    const radius = node.radius * node.grow;
    const vivid =
      Boolean(hub) && node.owner.strong && (!isMap || kind === "person");
    const outline = () => {
      paint.beginPath();
      if (hub) paint.arc(x, y, radius, 0, 7);
      else
        paint.roundRect(
          x - radius,
          y - radius,
          radius * 2,
          radius * 2,
          radius * 0.56,
        );
    };
    // An opaque base first: dimmed nodes must not let the edges through.
    paint.globalAlpha = 1;
    paint.fillStyle = colours.surface;
    outline();
    paint.fill();
    paint.globalAlpha = node.heat;
    const quiet = (hub && !vivid) || kind === "customer";
    paint.fillStyle = vivid
      ? colours.primary
      : kind === "contract"
        ? colours.line
        : quiet
          ? colours.soft
          : colours.ink;
    outline();
    paint.fill();
    if (quiet) {
      paint.strokeStyle = colours.line;
      paint.lineWidth = 1.4;
      paint.stroke();
    }
    const path = ICONS[kind];
    const large = radius * this.camera.zoom > (isMap ? 9.5 : 7);
    if (!path || !large || (isMap && !hub)) return;
    if (!this.icons.has(kind)) this.icons.set(kind, new Path2D(path));
    const scale = (radius * 0.6) / 12;
    paint.save();
    paint.translate(x - 12 * scale, y - 12 * scale);
    paint.scale(scale, scale);
    paint.strokeStyle = vivid
      ? colours.onPrimary
      : quiet
        ? colours.ink
        : colours.inverse;
    paint.lineWidth = 2;
    paint.lineJoin = "round";
    paint.stroke(this.icons.get(kind)!);
    paint.restore();
  }

  private drawLabels(paint: CanvasRenderingContext2D, focus: Node | null) {
    const { colours, camera } = this;
    paint.textAlign = "center";
    paint.textBaseline = "middle";
    paint.lineJoin = "round";
    const write = (
      text: string,
      x: number,
      y: number,
      size: number,
      weight: number,
      colour: string,
      alpha: number,
    ) => {
      paint.font = `${weight} ${size}px "Onest Variable", sans-serif`;
      paint.globalAlpha = alpha;
      paint.lineWidth = 5;
      // A name near the edge moves inwards while its group is on the canvas.
      const edge = (side: number) =>
        (side * (this.width / 2 - 6) - camera.x) / camera.zoom;
      if (this.isMap && x > edge(-1) && x < edge(1)) {
        const half = paint.measureText(text).width / 2;
        x = Math.max(edge(-1) + half, Math.min(edge(1) - half, x));
      }
      paint.strokeStyle = colours.surface;
      paint.strokeText(text, x, y);
      paint.fillStyle = colour;
      paint.fillText(text, x, y);
    };
    if (!this.isMap) {
      const size = Math.max(14, 13 / camera.zoom);
      for (const node of this.nodes)
        if (node.label)
          write(
            node.label,
            node.x,
            node.y + node.radius * node.grow + 17,
            size,
            600,
            colours.ink,
            node.heat,
          );
      return;
    }
    const size = Math.max(12.5, 12.5 / camera.zoom);
    for (const group of this.groups) {
      const lit = group.heat > 0.5;
      // Zoomed out, only the groups worth opening first keep their names.
      if (
        camera.zoom <= 0.62 &&
        group.heat <= 0.3 &&
        (group.priority ?? 0) <= 20
      )
        continue;
      write(
        lit ? (group.detail ?? group.name) : group.name,
        group.x,
        group.y + group.radius + 9 + group.heat * 5,
        size,
        lit ? 600 : 500,
        lit ? colours.ink : colours.muted,
        focus && focus.owner !== group ? 0.35 : 1,
      );
    }
  }

  private locate(event: MouseEvent): Point {
    const box = this.canvas.getBoundingClientRect();
    const screenX = event.clientX - box.left;
    const screenY = event.clientY - box.top;
    const { zoom, x, y } = this.camera;
    return {
      screenX,
      screenY,
      x: (screenX - this.width / 2 - x) / zoom,
      y: (screenY - this.height / 2 - y) / zoom,
    };
  }

  private hit(point: Point): Node | null {
    let best: Node | null = null;
    let distance = 9 / this.camera.zoom;
    for (const node of this.nodes) {
      const gap = Math.hypot(node.x - point.x, node.y - point.y) - node.radius;
      if (gap < distance) {
        best = node;
        distance = gap;
      }
    }
    if (best || !this.isMap) return best;
    const group = this.groups.find(
      ({ x, y, radius }) => Math.hypot(x - point.x, y - point.y) < radius,
    );
    return group?.members[0] ?? null;
  }

  private listen() {
    const { canvas } = this;
    const on = <K extends keyof HTMLElementEventMap>(
      name: K,
      handle: (event: HTMLElementEventMap[K]) => void,
      options?: AddEventListenerOptions,
    ) => {
      canvas.addEventListener(name, handle, options);
      this.cleanup.push(() =>
        canvas.removeEventListener(name, handle, options),
      );
    };
    const far = (point: Point, from: { startX: number; startY: number }) =>
      Math.hypot(point.screenX - from.startX, point.screenY - from.startY) > 5;
    on("pointermove", (event) => {
      const point = this.locate(event);
      const { drag, pan } = this;
      if (drag) {
        drag.x = point.x + drag.offsetX;
        drag.y = point.y + drag.offsetY;
        drag.moved ||= far(point, drag);
        if (!this.animated) {
          drag.node.x = drag.x;
          drag.node.y = drag.y;
        }
      } else if (pan) {
        this.camera.x = pan.x + point.screenX - pan.startX;
        this.camera.y = pan.y + point.screenY - pan.startY;
        if (far(point, pan)) {
          pan.moved = true;
          this.follow = false;
          this.target = null;
        }
      } else {
        this.hovered = this.hit(point);
        canvas.style.cursor = this.hovered ? "pointer" : "grab";
      }
      this.redraw();
    });
    on("pointerdown", (event) => {
      if (event.button !== 0) return;
      const point = this.locate(event);
      const node = this.hit(point);
      const start = { startX: point.screenX, startY: point.screenY };
      const held =
        node &&
        Math.hypot(node.x - point.x, node.y - point.y) < node.radius + 9;
      if (held) {
        this.drag = {
          node,
          x: node.x,
          y: node.y,
          offsetX: node.x - point.x,
          offsetY: node.y - point.y,
          moved: false,
          ...start,
        };
        this.hovered = node;
      } else
        this.pan = {
          x: this.camera.x,
          y: this.camera.y,
          node,
          moved: false,
          ...start,
        };
      canvas.setPointerCapture(event.pointerId);
      canvas.style.cursor = "grabbing";
    });
    on("pointerup", (event) => {
      const held = this.drag ?? this.pan;
      this.drag = this.pan = null;
      if (event.pointerType === "touch") this.hovered = null;
      canvas.style.cursor = "grab";
      if (held && !held.moved)
        this.onPick?.(
          held.node && { node: held.node.id, group: held.node.owner.id },
        );
      this.redraw();
    });
    on("pointercancel", () => {
      this.drag = this.pan = this.hovered = null;
      this.redraw();
    });
    on("pointerleave", () => {
      if (!this.drag) this.hovered = null;
      this.redraw();
    });
    // A plain wheel scrolls the page; Ctrl or a trackpad pinch zooms.
    on(
      "wheel",
      (event) => {
        if (!event.ctrlKey && !event.metaKey) return;
        event.preventDefault();
        const point = this.locate(event);
        const { camera } = this;
        const zoom = clampZoom(camera.zoom * Math.exp(-event.deltaY * 0.004));
        const x = point.screenX - this.width / 2;
        const y = point.screenY - this.height / 2;
        this.follow = false;
        this.target = null;
        camera.x = x - ((x - camera.x) * zoom) / camera.zoom;
        camera.y = y - ((y - camera.y) * zoom) / camera.zoom;
        camera.zoom = zoom;
        this.redraw();
      },
      { passive: false },
    );
  }
}
