import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  adjacency,
  GraphExplorer,
  graphStorageKey,
  restorePositions,
  safeGraphLink,
  sanitizeView,
  shortestPath,
  SAVED_VIEW_FIT_NODES,
  labelScaleFor,
  SYNC_SETTLE_NODES,
  LARGE_GRAPH_NODES,
  curvePoint,
  labelCollision,
  overlappingLabels,
  placeLabels,
  shortName,
  withContractLayer,
  wrappedLabel,
  zoomLevel,
} from "./GraphExplorer";
import type {
  ContractLayer,
  AnalysisSnapshot,
  Explanation,
  ExplanationDocument,
  GraphEdge,
  GraphNode,
  GraphResponse,
  GraphView,
  ViewPayload,
} from "../lib/types";
import { MotionPreferences, useMotionPreferences } from "./MotionPreferences";
import { setLanguage } from "../i18n";

const state = vi.hoisted(() => ({
  user: {
    id: null as number | null,
    username: null as string | null,
    role: "anonymous" as "anonymous" | "user" | "staff",
  },
  csrfToken: "synthetic-csrf",
  loading: false,
}));
vi.mock("./Session", () => ({ useSession: () => state }));
const observer = vi.fn(),
  disconnect = vi.fn();
const nodes: GraphNode[] = [
  {
    id: "company:1",
    kind: "company",
    name: "Synthetic Company One",
    bin: "000000000001",
    company_id: 1,
  },
  {
    id: "company:2",
    kind: "company",
    name: "Synthetic Company Two",
    bin: "000000000002",
    company_id: 2,
  },
  {
    id: "contact:1",
    kind: "contact",
    name: "Synthetic office",
    contact_type: "address",
  },
];
const edge = (id: string, source: string, target: string): GraphEdge => ({
  id,
  source,
  target,
  type: "address",
  value: "Synthetic office",
  company_id: 1,
  confidence: "0.5",
  valid_from: null,
  valid_until: null,
  temporal_status: "unknown",
  evidence: [],
  limitations: [],
});
const graph: GraphResponse = {
  cluster: "synthetic-cluster",
  snapshot_id: 1,
  graph_hash: "a".repeat(64),
  version: 1,
  state: "active",
  historical: false,
  graph: {
    nodes,
    links: [
      edge("a", "company:1", "contact:1"),
      edge("b", "company:2", "contact:1"),
    ],
  },
};
const json = (value: unknown, status = 200) =>
  new Response(JSON.stringify(value), {
    status,
    headers: { "content-type": "application/json" },
  });

beforeEach(() => {
  setLanguage("en");
  state.user = { id: null, username: null, role: "anonymous" };
  state.loading = false;
  localStorage.clear();
  observer.mockClear();
  disconnect.mockClear();
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe = observer;
      disconnect = disconnect;
    },
  );
});
afterEach(() => {
  cleanup();
  setLanguage("en");
  vi.unstubAllGlobals();
});

describe("graph relationship semantics", () => {
  it("keeps company paths distinct from direct edges and honours relationship filters", () => {
    const links = graph.graph.links.map((item) => ({ ...item }));
    expect(
      adjacency(nodes, links)
        .get("company:1")
        ?.map((item) => item.node),
    ).toEqual(["contact:1"]);
    expect(shortestPath(nodes, links, "company:1", "company:2")).toEqual({
      nodes: ["company:1", "contact:1", "company:2"],
      edges: ["a", "b"],
    });
    expect(
      shortestPath(nodes, links, "company:1", "company:2", ["director"]),
    ).toBeNull();
    expect(shortestPath(nodes, links, "missing", "company:2")).toBeNull();
  });

  it("preserves saved positions and places a new linked node without reusing an occupied position", () => {
    const restored = nodes.map((node) => ({
      ...node,
      x: 0,
      y: 0,
      pinned: false,
    }));
    restorePositions(restored, graph.graph.links, {
      positions: {
        "company:1": { x: 700, y: -400, pinned: true },
        "contact:1": { x: 900, y: -100, pinned: false },
      },
    });
    expect(restored[0]).toMatchObject({ x: 700, y: -400, pinned: true });
    expect(restored[2]).toMatchObject({ x: 900, y: -100, pinned: false });
    expect(
      Math.hypot(restored[1].x - 900, restored[1].y + 100),
    ).toBeGreaterThanOrEqual(250);
  });

  it("rejects corrupt browser view values and unsafe navigation without treating source values as HTML", () => {
    expect(graphStorageKey("id")).toBe("grafzakup.graph-view.v1.id");
    expect(sanitizeView([])).toBeNull();
    expect(
      sanitizeView({
        positions: {
          good: { x: 1, y: 2, pinned: true },
          infinite: { x: Infinity, y: 2 },
          coercion: { x: "3", y: 2 },
        },
        filters: ["address", "director", "address", "evil"],
        zoom: { x: 0, y: 0, k: 99 },
        selected: "company:1",
        frozen: true,
      }),
    ).toEqual({
      positions: { good: { x: 1, y: 2, pinned: true } },
      filters: ["address", "director"],
      selected: "company:1",
      frozen: true,
    });
    for (const href of [
      "javascript:alert(1)",
      "data:text/html,hi",
      "//evil.example",
      "https://user:password@example.org/",
      "/a\\b",
      "https://example.org/" + String.fromCharCode(10),
    ])
      expect(safeGraphLink(href)).toBeNull();
    expect(safeGraphLink("/app/companies/1")).toBe("/app/companies/1");
    expect(wrappedLabel("A".repeat(150), 24)).toHaveLength(3);
  });
});

describe("saved graph React lifecycle", () => {
  it("loads the original anonymous storage key, saves locally and stops observers on unmount", async () => {
    const payload = {
      positions: { "company:1": { x: 123, y: 456, pinned: true } },
      filters: ["address"],
      frozen: true,
    };
    localStorage.setItem(
      graphStorageKey(graph.cluster),
      JSON.stringify(payload),
    );
    const fetcher = vi.fn();
    vi.stubGlobal("fetch", fetcher);
    const { container, unmount } = render(<GraphExplorer graph={graph} />);
    await waitFor(() =>
      expect(screen.getByRole("button", { name: "Save view" })).toBeEnabled(),
    );
    expect(
      container.querySelector(".graph-node")?.getAttribute("transform"),
    ).toBe("translate(123,456)");
    expect(screen.getByLabelText("Director")).not.toBeChecked();
    expect(screen.getByLabelText("Address")).toBeChecked();
    fireEvent.change(
      screen.getByPlaceholderText("Company, BIN, person or contact"),
      { target: { value: "000000000002" } },
    );
    expect(
      within(screen.getByLabelText("Matching nodes")).getByRole("button", {
        name: "company: Synthetic Company Two",
      }),
    ).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Save view" }));
    expect(
      JSON.parse(localStorage.getItem(graphStorageKey(graph.cluster))!),
    ).toMatchObject({
      positions: { "company:1": { x: 123, y: 456, pinned: true } },
      filters: ["address"],
      frozen: true,
    });
    expect(fetcher).not.toHaveBeenCalled();
    unmount();
    expect(disconnect).toHaveBeenCalledTimes(1);
  });

  it("uses authenticated PUT with the exact graph hash and fetched view revision; a conflict is visible", async () => {
    state.user = { id: 7, username: "synthetic-user", role: "user" };
    const fetcher = vi
      .fn()
      .mockResolvedValueOnce(json({ revision: 4, payload: { frozen: true } }))
      .mockResolvedValueOnce(
        json(
          {
            error: { code: "view_conflict", message: "Reload before saving." },
          },
          409,
        ),
      );
    vi.stubGlobal("fetch", fetcher);
    render(<GraphExplorer graph={graph} />);
    await waitFor(() =>
      expect(screen.getByRole("button", { name: "Save view" })).toBeEnabled(),
    );
    expect(fetcher.mock.calls[0][0]).toBe(
      "/api/v1/clusters/synthetic-cluster/view/?version=1",
    );
    fireEvent.click(screen.getByRole("button", { name: "Save view" }));
    await waitFor(() =>
      expect(screen.getByRole("status")).toHaveTextContent(
        "changed in another tab",
      ),
    );
    expect(fetcher.mock.calls[1][0]).toBe(
      "/api/v1/clusters/synthetic-cluster/view/",
    );
    expect(fetcher.mock.calls[1][1]).toMatchObject({
      method: "PUT",
      headers: { "X-CSRFToken": "synthetic-csrf" },
    });
    expect(JSON.parse(fetcher.mock.calls[1][1].body)).toMatchObject({
      snapshot_id: 1,
      graph_hash: "a".repeat(64),
      revision: 4,
    });
  });

  it("aborts a pending private view read and ignores its late result after unmount", async () => {
    state.user = { id: 7, username: "synthetic-user", role: "user" };
    let resolve!: (value: Response) => void;
    const fetcher = vi.fn().mockReturnValue(
      new Promise<Response>((yes) => {
        resolve = yes;
      }),
    );
    vi.stubGlobal("fetch", fetcher);
    const { unmount } = render(<GraphExplorer graph={graph} />);
    await waitFor(() => expect(fetcher).toHaveBeenCalledTimes(1));
    const signal = fetcher.mock.calls[0][1].signal as AbortSignal;
    unmount();
    expect(signal.aborted).toBe(true);
    resolve(json({ revision: 1, payload: {} }));
    await new Promise((yes) => setTimeout(yes, 5));
    expect(observer).not.toHaveBeenCalled();
  });

  it("keeps the new personal revision when an old canceled user read resolves late", async () => {
    state.user = { id: 7, username: "synthetic-first-user", role: "user" };
    let resolve!: (value: Response) => void;
    const old = new Promise<Response>((yes) => {
      resolve = yes;
    });
    const fetcher = vi
      .fn()
      .mockReturnValueOnce(old)
      .mockResolvedValueOnce(json({ revision: 9, payload: { frozen: true } }))
      .mockResolvedValueOnce(json({ revision: 10, payload: { frozen: true } }));
    vi.stubGlobal("fetch", fetcher);
    const { rerender } = render(<GraphExplorer graph={graph} />);
    await waitFor(() => expect(fetcher).toHaveBeenCalledTimes(1));
    state.user = { id: 8, username: "synthetic-current-user", role: "user" };
    rerender(<GraphExplorer graph={graph} />);
    await waitFor(() =>
      expect(screen.getByRole("button", { name: "Save view" })).toBeEnabled(),
    );
    await act(async () => {
      resolve(json({ revision: 2, payload: { frozen: true } }));
    });
    fireEvent.click(screen.getByRole("button", { name: "Save view" }));
    await waitFor(() => expect(fetcher).toHaveBeenCalledTimes(3));
    expect(JSON.parse(fetcher.mock.calls[2][1].body).revision).toBe(9);
  });

  it("folds the legend behind a toggle that names its list and reports its state", async () => {
    vi.stubGlobal("fetch", vi.fn());
    const { container } = render(<GraphExplorer graph={graph} />);
    const toggle = await screen.findByRole("button", { name: "Legend" });
    const overlay = container.querySelector(".graph-overlay-legend")!;
    const list = screen.getByRole("group", { name: "Legend" });
    expect(toggle).toHaveAttribute("aria-controls", list.id);
    expect(toggle).toHaveAttribute("aria-expanded", "false");
    expect(overlay).toHaveAttribute("data-open", "false");
    fireEvent.click(toggle);
    expect(toggle).toHaveAttribute("aria-expanded", "true");
    expect(overlay).toHaveAttribute("data-open", "true");
    expect(within(list).getByText("Verified person")).toBeInTheDocument();
    fireEvent.click(toggle);
    expect(overlay).toHaveAttribute("data-open", "false");
  });

  it("uses the Vite route base for graph company navigation during development", async () => {
    render(<GraphExplorer graph={graph} />);
    await waitFor(() =>
      expect(screen.getByRole("button", { name: "Fit" })).toBeEnabled(),
    );
    fireEvent.click(
      screen.getByRole("button", { name: "company: Synthetic Company One" }),
    );
    expect(screen.getByRole("link", { name: "Open company" })).toHaveAttribute(
      "href",
      "/companies/1",
    );
  });

  it("settles initial coordinates before Fit and keeps every node inside the viewport", async () => {
    vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockReturnValue(900);
    vi.spyOn(HTMLElement.prototype, "clientHeight", "get").mockReturnValue(650);
    const { container } = render(<GraphExplorer graph={graph} />);
    const layer = () => container.querySelector(".graph-canvas svg > g");
    await waitFor(() =>
      expect(screen.getByRole("button", { name: "Fit" })).toBeEnabled(),
    );
    await new Promise((resolve) => setTimeout(resolve, 340));
    await waitFor(() =>
      expect(layer()?.getAttribute("transform")).toMatch(/scale/),
    );
    const transform = layer()!
      .getAttribute("transform")!
      .match(/translate\(([^,]+),([^)]+)\) scale\(([^)]+)\)/)!;
    const tx = Number(transform[1]),
      ty = Number(transform[2]),
      scale = Number(transform[3]);
    const positions = Array.from(
      container.querySelectorAll(".graph-node"),
      (node) => node.getAttribute("transform"),
    );
    for (const position of positions) {
      const point = position!.match(/translate\(([^,]+),([^)]+)\)/)!;
      const x = Number(point[1]) * scale + tx,
        y = Number(point[2]) * scale + ty;
      // Node shapes stay inside, below the title and legend, above the controls.
      expect(x - 40 * scale).toBeGreaterThanOrEqual(0);
      expect(x + 40 * scale).toBeLessThanOrEqual(900);
      expect(y - 40 * scale).toBeGreaterThanOrEqual(104);
      expect(y + 40 * scale).toBeLessThanOrEqual(650 - 56);
    }
    await new Promise((resolve) => setTimeout(resolve, 60));
    expect(
      Array.from(container.querySelectorAll(".graph-node"), (node) =>
        node.getAttribute("transform"),
      ),
    ).toEqual(positions);
  });

  it("settles a large graph across frames without blocking, then fits it", async () => {
    vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockReturnValue(900);
    vi.spyOn(HTMLElement.prototype, "clientHeight", "get").mockReturnValue(650);
    const size = SYNC_SETTLE_NODES + 50;
    const companies: GraphNode[] = Array.from({ length: size }, (_, i) => ({
      id: `company:${i + 1}`,
      kind: "company",
      name: `Synthetic Company ${i + 1}`,
      bin: String(i + 1).padStart(12, "0"),
      company_id: i + 1,
    }));
    const large: GraphResponse = {
      ...graph,
      graph: {
        nodes: [...companies, nodes[2]],
        links: companies.map((node, i) =>
          edge(`large-${i}`, node.id, "contact:1"),
        ),
      },
    };
    const frames: FrameRequestCallback[] = [];
    vi.stubGlobal("requestAnimationFrame", (callback: FrameRequestCallback) => {
      frames.push(callback);
      return frames.length;
    });
    vi.stubGlobal("cancelAnimationFrame", vi.fn());
    const { container } = render(<GraphExplorer graph={large} />);
    const canvas = () =>
      container.querySelector(".graph-canvas") as HTMLElement;
    await waitFor(() => expect(canvas().dataset.layoutPending).toBe("true"));
    expect(
      screen.queryByText("No saved view. Initial layout restored."),
    ).toBeNull();
    let guard = 0;
    while (canvas().dataset.layoutPending && guard++ < 500) {
      const callback = frames.shift();
      if (!callback) break;
      act(() => callback(performance.now()));
    }
    expect(canvas().dataset.layoutPending).toBeUndefined();
    expect(guard).toBeGreaterThan(1);
    await waitFor(() =>
      expect(
        container
          .querySelector(".graph-canvas svg > g")
          ?.getAttribute("transform"),
      ).toMatch(/scale/),
    );
  });

  it("does not create HTML from company names and disables historical view writes", async () => {
    const hostile = {
      ...graph,
      historical: true,
      graph: {
        ...graph.graph,
        nodes: [
          { ...nodes[0], name: "<img src=x onerror=alert(1)>" },
          ...nodes.slice(1),
        ],
      },
    };
    const { container } = render(<GraphExplorer graph={hostile} />);
    await waitFor(() =>
      expect(screen.getByRole("button", { name: "Fit" })).toBeEnabled(),
    );
    expect(container.querySelector("img")).toBeNull();
    expect(container.querySelector("title")?.textContent).toBe(
      "<img src=x onerror=alert(1)>",
    );
    expect(screen.getByRole("button", { name: "Save view" })).toBeDisabled();
  });
});

function MotionSwitch() {
  const { enabled, toggle } = useMotionPreferences();
  return (
    <button onClick={toggle}>
      {enabled ? "Pause graph motion" : "Enable graph motion"}
    </button>
  );
}

describe("graph presentation and motion", () => {
  it("keeps the same selected node and saved positions when motion is paused; camera and reveal timers stop", async () => {
    vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockReturnValue(900);
    vi.spyOn(HTMLElement.prototype, "clientHeight", "get").mockReturnValue(650);
    localStorage.setItem(
      graphStorageKey(graph.cluster),
      JSON.stringify({
        positions: {
          "company:1": { x: 100, y: 150, pinned: true },
          "company:2": { x: 450, y: 80, pinned: false },
          "contact:1": { x: 280, y: -180, pinned: false },
        },
        zoom: { x: 300, y: 300, k: 0.6 },
        frozen: true,
      }),
    );
    const fetcher = vi.fn();
    vi.stubGlobal("fetch", fetcher);
    const { container } = render(
      <MotionPreferences>
        <MotionSwitch />
        <GraphExplorer graph={graph} />
      </MotionPreferences>,
    );
    const canvas = container.querySelector(".graph-canvas")!;
    await waitFor(() =>
      expect(canvas).toHaveAttribute("data-motion-active", "true"),
    );
    const coordinates = () =>
      Array.from(container.querySelectorAll(".graph-node"), (node) =>
        node.getAttribute("transform"),
      );
    const before = coordinates();
    fireEvent.click(
      screen.getByRole("button", { name: "company: Synthetic Company One" }),
    );
    fireEvent.click(screen.getByRole("button", { name: "Focus this node" }));
    const svg = canvas.querySelector("svg")!;
    expect("__transition" in svg).toBe(true);
    fireEvent.click(screen.getByRole("button", { name: "Pause graph motion" }));
    await waitFor(() =>
      expect(canvas).toHaveAttribute("data-motion-active", "false"),
    );
    expect("__transition" in svg).toBe(false);
    expect(
      Array.from(container.querySelectorAll(".graph-node")).some(
        (node) => "__transition" in node,
      ),
    ).toBe(false);
    expect(coordinates()).toEqual(before);
    expect(
      screen.getByRole("button", { name: "company: Synthetic Company One" }),
    ).toHaveAttribute("aria-pressed", "true");
    fireEvent.click(screen.getByRole("button", { name: "Save view" }));
    expect(
      JSON.parse(localStorage.getItem(graphStorageKey(graph.cluster))!),
    ).toMatchObject({
      frozen: true,
      selected: "company:1",
      positions: { "company:1": { x: 100, y: 150, pinned: true } },
    });
    expect(fetcher).not.toHaveBeenCalled();
  });

  it("pauses when the document or graph is hidden, removes its observer, and retains keyboard evidence inspection", async () => {
    let notify!: IntersectionObserverCallback;
    const stop = vi.fn();
    vi.stubGlobal(
      "IntersectionObserver",
      class {
        constructor(callback: IntersectionObserverCallback) {
          notify = callback;
        }
        observe(target: Element) {
          notify(
            [{ target, isIntersecting: true } as IntersectionObserverEntry],
            this as unknown as IntersectionObserver,
          );
        }
        disconnect = stop;
      },
    );
    const { container, unmount } = render(<GraphExplorer graph={graph} />);
    const canvas = container.querySelector(".graph-canvas")!;
    await waitFor(() =>
      expect(canvas).toHaveAttribute("data-motion-active", "true"),
    );
    const graphSection = container.querySelector(".graph-workspace")!;
    act(() =>
      notify(
        [
          {
            target: graphSection,
            isIntersecting: false,
          } as IntersectionObserverEntry,
        ],
        {} as IntersectionObserver,
      ),
    );
    expect(canvas).toHaveAttribute("data-motion-active", "false");
    fireEvent.keyDown(
      screen.getAllByRole("button", { name: "address: Synthetic office" })[0],
      { key: "Enter" },
    );
    expect(
      within(container.querySelector(".graph-inspector")!).getByText(
        "Recorded value",
      ),
    ).toBeInTheDocument();
    expect(
      within(container.querySelector(".graph-inspector")!).getByText(
        "Saved relationship",
      ),
    ).toBeInTheDocument();
    const hidden = vi.spyOn(document, "hidden", "get").mockReturnValue(true);
    act(() => {
      notify(
        [
          {
            target: graphSection,
            isIntersecting: true,
          } as IntersectionObserverEntry,
        ],
        {} as IntersectionObserver,
      );
      document.dispatchEvent(new Event("visibilitychange"));
    });
    expect(canvas).toHaveAttribute("data-motion-active", "false");
    expect("__transition" in canvas.querySelector("svg")!).toBe(false);
    hidden.mockReturnValue(false);
    act(() => document.dispatchEvent(new Event("visibilitychange")));
    expect(canvas).toHaveAttribute("data-motion-active", "true");
    unmount();
    expect(stop).toHaveBeenCalled();
    expect(canvas.childElementCount).toBe(0);
    hidden.mockRestore();
  });

  it("shows neutral selected-edge accents only for visible evidence and clears them with selection", async () => {
    const { container } = render(<GraphExplorer graph={graph} />);
    await waitFor(() =>
      expect(screen.getByRole("button", { name: "Fit" })).toBeEnabled(),
    );
    const accents = () =>
      Array.from(
        container.querySelectorAll<SVGPathElement>(".graph-link-glint"),
      ).filter((edge) => edge.style.display !== "none");
    expect(accents()).toHaveLength(0);
    fireEvent.keyDown(
      screen.getByRole("button", { name: "company: Synthetic Company One" }),
      { key: "Enter" },
    );
    expect(accents()).toHaveLength(1);
    expect(container.querySelectorAll("marker")).toHaveLength(0);
    fireEvent.click(screen.getByLabelText("Address"));
    expect(accents()).toHaveLength(0);
    expect(
      Array.from(
        container.querySelectorAll<SVGPathElement>(".graph-link-hit"),
      ).every((edge) => edge.style.display === "none"),
    ).toBe(true);
    fireEvent.click(screen.getByRole("button", { name: "Clear selection" }));
    expect(accents()).toHaveLength(0);
    expect(
      screen.getByRole("button", { name: "company: Synthetic Company One" }),
    ).toHaveAttribute("aria-pressed", "false");
  });
});

describe("graph Save View contract", () => {
  it("removes a browser view without moving nodes and allows saving it again", async () => {
    const { container } = render(<GraphExplorer graph={graph} />);
    await waitFor(() =>
      expect(screen.getByRole("button", { name: "Save view" })).toBeEnabled(),
    );
    fireEvent.click(screen.getByRole("button", { name: "Save view" }));
    const before = container
      .querySelector(".graph-node")
      ?.getAttribute("transform");
    expect(localStorage.getItem(graphStorageKey(graph.cluster))).not.toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Remove saved view" }));
    expect(localStorage.getItem(graphStorageKey(graph.cluster))).toBeNull();
    expect(
      screen.queryByRole("button", { name: "Remove saved view" }),
    ).not.toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Restore saved view" }),
    ).toBeDisabled();
    expect(
      container.querySelector(".graph-node")?.getAttribute("transform"),
    ).toEqual(before);
    fireEvent.click(screen.getByRole("button", { name: "Save view" }));
    expect(localStorage.getItem(graphStorageKey(graph.cluster))).not.toBeNull();
  });

  it("removes an account view with CSRF and uses the returned revision for re-save", async () => {
    state.user = { id: 7, username: "synthetic-user", role: "user" };
    const fetcher = vi.fn(async (_url: string, options: RequestInit) => {
      if (options.method === "DELETE") {
        expect(JSON.parse(String(options.body))).toEqual({ revision: 4 });
        expect(options.headers).toMatchObject({
          "X-CSRFToken": "synthetic-csrf",
        });
        return json({ revision: 5, payload: null });
      }
      if (options.method === "PUT") {
        const body = JSON.parse(String(options.body));
        expect(body.revision).toBe(5);
        return json({ revision: 6, payload: body.payload });
      }
      return json({ revision: 4, payload: { frozen: true, positions: {} } });
    });
    vi.stubGlobal("fetch", fetcher);
    render(<GraphExplorer graph={graph} />);
    fireEvent.click(
      await screen.findByRole("button", { name: "Remove saved view" }),
    );
    await waitFor(() =>
      expect(
        screen.queryByRole("button", { name: "Remove saved view" }),
      ).not.toBeInTheDocument(),
    );
    fireEvent.click(screen.getByRole("button", { name: "Save view" }));
    await screen.findByRole("button", { name: "Remove saved view" });
    expect(fetcher.mock.calls.map(([, options]) => options.method)).toEqual([
      "GET",
      "DELETE",
      "PUT",
    ]);
  });

  it("does not reload an old guest layout after an account view was removed", async () => {
    state.user = { id: 7, username: "synthetic-user", role: "user" };
    localStorage.setItem(
      graphStorageKey(graph.cluster),
      JSON.stringify({ frozen: true, selected: "company:1", positions: {} }),
    );
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => json({ revision: 5, payload: null })),
    );
    render(<GraphExplorer graph={graph} />);
    await waitFor(() =>
      expect(screen.getByRole("button", { name: "Save view" })).toBeEnabled(),
    );
    expect(
      screen.queryByRole("button", { name: "Remove saved view" }),
    ).not.toBeInTheDocument();
    expect(screen.queryByText(/Browser view loaded/)).not.toBeInTheDocument();
  });

  it("retains the saved view and blocks stale writes if removal conflicts", async () => {
    state.user = { id: 7, username: "synthetic-user", role: "user" };
    vi.stubGlobal(
      "fetch",
      vi.fn(async (_url: string, options: RequestInit) =>
        options.method === "DELETE"
          ? json(
              {
                error: {
                  code: "view_conflict",
                  message: "View changed in another tab.",
                },
              },
              409,
            )
          : json({ revision: 2, payload: { frozen: true, positions: {} } }),
      ),
    );
    render(<GraphExplorer graph={graph} />);
    fireEvent.click(
      await screen.findByRole("button", { name: "Remove saved view" }),
    );
    await waitFor(() =>
      expect(
        screen.getByRole("button", { name: "Reload saved account view" }),
      ).toBeEnabled(),
    );
    expect(screen.getByRole("button", { name: "Save view" })).toBeDisabled();
    expect(
      screen.getByRole("button", { name: "Remove saved view" }),
    ).toBeDisabled();
  });

  it("saves the final focus camera to the account and restores its coordinates, filters and selection after a fresh mount", async () => {
    state.user = { id: 7, username: "synthetic-user", role: "user" };
    vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockReturnValue(900);
    vi.spyOn(HTMLElement.prototype, "clientHeight", "get").mockReturnValue(650);
    let saved: GraphView = {
      revision: 4,
      payload: {
        positions: {
          "company:1": { x: 100, y: 150, pinned: true },
          "company:2": { x: 450, y: 80, pinned: false },
          "contact:1": { x: 280, y: -180, pinned: false },
        },
        // A small graph opens fitted whatever camera was saved.
        zoom: { x: 100, y: 330, k: 1 },
        filters: ["address"],
        selected: null,
        frozen: true,
      },
    };
    const fetcher = vi.fn(async (_url: string, options: RequestInit) => {
      if (options.method !== "PUT") return json(saved);
      const body = JSON.parse(String(options.body));
      expect(Object.keys(body).sort()).toEqual([
        "graph_hash",
        "payload",
        "revision",
        "snapshot_id",
      ]);
      expect(body).toMatchObject({
        graph_hash: graph.graph_hash,
        snapshot_id: graph.snapshot_id,
        revision: saved.revision,
      });
      saved = { revision: saved.revision + 1, payload: body.payload };
      return json(saved);
    });
    vi.stubGlobal("fetch", fetcher);
    const first = render(<GraphExplorer graph={graph} />);
    await waitFor(() =>
      expect(screen.getByRole("button", { name: "Save view" })).toBeEnabled(),
    );
    fireEvent.click(
      screen.getByRole("button", { name: "company: Synthetic Company One" }),
    );
    fireEvent.click(screen.getByRole("button", { name: "Focus this node" }));
    expect(
      "__transition" in first.container.querySelector(".graph-canvas > svg")!,
    ).toBe(true);
    fireEvent.click(screen.getByRole("button", { name: "Save view" }));
    await waitFor(() =>
      expect(
        first.container.querySelector(".graph-save-feedback"),
      ).toHaveAttribute("data-state", "success"),
    );
    // Focus centres the node at the fitted scale.
    const k = saved.payload!.zoom!.k;
    expect(saved.payload!.zoom!.x).toBeCloseTo(450 - 100 * k, 6);
    expect(saved.payload!.zoom!.y).toBeCloseTo(325 - 150 * k, 6);
    expect(saved.payload).toMatchObject({
      positions: { "company:1": { x: 100, y: 150, pinned: true } },
      filters: ["address"],
      selected: "company:1",
      frozen: true,
    });
    expect(fetcher.mock.calls[1][0]).toBe(
      "/api/v1/clusters/synthetic-cluster/view/",
    );
    expect(fetcher.mock.calls[1][1]).toMatchObject({
      method: "PUT",
      credentials: "same-origin",
      headers: { "X-CSRFToken": "synthetic-csrf" },
    });
    expect(localStorage.getItem(graphStorageKey(graph.cluster))).toBeNull();
    first.unmount();
    const second = render(<GraphExplorer graph={graph} />);
    await waitFor(() =>
      expect(screen.getByRole("button", { name: "Save view" })).toBeEnabled(),
    );
    expect(
      second.container.querySelector('[data-node-id="company:1"]'),
    ).toHaveAttribute("transform", "translate(100,150)");
    expect(
      screen.getByRole("button", { name: "company: Synthetic Company One" }),
    ).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByLabelText("Director")).not.toBeChecked();
    expect(
      screen.getByText("Saved view restored and fitted to the screen."),
    ).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Save view" }));
    await waitFor(() => expect(fetcher).toHaveBeenCalledTimes(4));
    expect(JSON.parse(String(fetcher.mock.calls[3][1].body)).revision).toBe(5);
  });

  it("does not issue a revision-zero PUT after a private-view read fails and recovers without resetting the current arrangement", async () => {
    state.user = { id: 7, username: "synthetic-user", role: "user" };
    const fetcher = vi
      .fn()
      .mockResolvedValueOnce(
        json(
          {
            error: {
              code: "request_error",
              message: "Synthetic view temporarily unavailable.",
            },
          },
          503,
        ),
      )
      .mockResolvedValueOnce(json({ revision: 0, payload: null }))
      .mockImplementationOnce(async (_url: string, options: RequestInit) =>
        json({
          revision: 1,
          payload: JSON.parse(String(options.body)).payload,
        }),
      );
    vi.stubGlobal("fetch", fetcher);
    const { container } = render(<GraphExplorer graph={graph} />);
    await waitFor(() =>
      expect(screen.getByRole("button", { name: "Fit" })).toBeEnabled(),
    );
    expect(screen.getByRole("button", { name: "Save view" })).toBeDisabled();
    expect(screen.getByRole("alert")).toHaveTextContent("Try again later");
    fireEvent.click(
      screen.getByRole("button", { name: "company: Synthetic Company One" }),
    );
    const node = container.querySelector('[data-node-id="company:1"]')!;
    const before = node.getAttribute("transform");
    fireEvent.click(screen.getByRole("button", { name: "Save view" }));
    expect(fetcher).toHaveBeenCalledTimes(1);
    fireEvent.click(
      screen.getByRole("button", { name: "Reload saved account view" }),
    );
    await waitFor(() =>
      expect(screen.getByRole("button", { name: "Save view" })).toBeEnabled(),
    );
    expect(container.querySelector('[data-node-id="company:1"]')).toBe(node);
    expect(node.getAttribute("transform")).toBe(before);
    expect(node).toHaveAttribute("aria-pressed", "true");
    fireEvent.click(screen.getByRole("button", { name: "Save view" }));
    await waitFor(() =>
      expect(container.querySelector(".graph-save-feedback")).toHaveAttribute(
        "data-state",
        "success",
      ),
    );
    expect(JSON.parse(String(fetcher.mock.calls[2][1].body))).toMatchObject({
      revision: 0,
      snapshot_id: graph.snapshot_id,
      payload: { selected: "company:1" },
    });
  });

  it("keeps keyboard panning and zooming when saving or pausing after a completed camera transition", async () => {
    vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockReturnValue(900);
    vi.spyOn(HTMLElement.prototype, "clientHeight", "get").mockReturnValue(650);
    localStorage.setItem(
      graphStorageKey(graph.cluster),
      JSON.stringify({
        positions: { "company:1": { x: 100, y: 150, pinned: true } },
        zoom: { x: 0, y: 0, k: 1 },
        frozen: true,
      }),
    );
    const { container } = render(
      <MotionPreferences>
        <MotionSwitch />
        <GraphExplorer graph={graph} />
      </MotionPreferences>,
    );
    await waitFor(() =>
      expect(screen.getByRole("button", { name: "Save view" })).toBeEnabled(),
    );
    fireEvent.click(
      screen.getByRole("button", { name: "company: Synthetic Company One" }),
    );
    fireEvent.click(screen.getByRole("button", { name: "Focus this node" }));
    const canvas = container.querySelector<HTMLDivElement>(".graph-canvas")!,
      svg = canvas.querySelector("svg")!;
    await waitFor(() => expect("__transition" in svg).toBe(false));
    const focused = Number(
      /scale\(([\d.]+)\)/.exec(
        container
          .querySelector(".graph-canvas > svg > g")!
          .getAttribute("transform")!,
      )![1],
    );
    fireEvent.keyDown(canvas, { key: "ArrowRight" });
    fireEvent.keyDown(canvas, { key: "+" });
    const manual = container
      .querySelector(".graph-canvas > svg > g")!
      .getAttribute("transform");
    fireEvent.click(screen.getByRole("button", { name: "Pause graph motion" }));
    expect(container.querySelector(".graph-canvas > svg > g")).toHaveAttribute(
      "transform",
      manual!,
    );
    fireEvent.click(screen.getByRole("button", { name: "Save view" }));
    expect(container.querySelector(".graph-canvas > svg > g")).toHaveAttribute(
      "transform",
      manual!,
    );
    expect(
      JSON.parse(localStorage.getItem(graphStorageKey(graph.cluster))!).zoom.k,
    ).toBeCloseTo(focused * 1.25, 6);
  });

  it("collects API-valid minimum zoom after fitting an extremely wide saved layout", async () => {
    vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockReturnValue(900);
    vi.spyOn(HTMLElement.prototype, "clientHeight", "get").mockReturnValue(650);
    localStorage.setItem(
      graphStorageKey(graph.cluster),
      JSON.stringify({
        positions: {
          "company:1": { x: -999999, y: 0, pinned: true },
          "company:2": { x: 999999, y: 0, pinned: true },
          "contact:1": { x: 0, y: 0, pinned: true },
        },
        frozen: true,
      }),
    );
    render(<GraphExplorer graph={graph} />);
    await waitFor(() =>
      expect(screen.getByRole("button", { name: "Save view" })).toBeEnabled(),
    );
    fireEvent.click(screen.getByRole("button", { name: "Fit" }));
    fireEvent.click(screen.getByRole("button", { name: "Save view" }));
    const payload = JSON.parse(
      localStorage.getItem(graphStorageKey(graph.cluster))!,
    ) as ViewPayload;
    expect(payload.zoom?.k).toBe(0.05);
    expect(payload.positions?.["company:1"].x).toBe(-999999);
    expect(payload.positions?.["company:2"].x).toBe(999999);
  });
});

describe("guest layout handoff to an account", () => {
  const browserLayout: ViewPayload = {
    positions: { "company:1": { x: 420, y: -180, pinned: true } },
    zoom: { x: 80, y: 240, k: 0.75 },
    filters: ["address"],
    selected: "company:1",
    frozen: true,
  };
  it("keeps a guest view after sign-in when the account has no view and requires explicit Save view to copy it", async () => {
    localStorage.setItem(
      graphStorageKey(graph.cluster),
      JSON.stringify(browserLayout),
    );
    const fetcher = vi
      .fn()
      .mockResolvedValueOnce(json({ revision: 0, payload: null }))
      .mockImplementationOnce(async (_url: string, options: RequestInit) =>
        json({
          revision: 1,
          payload: JSON.parse(String(options.body)).payload,
        }),
      );
    vi.stubGlobal("fetch", fetcher);
    const { container, rerender } = render(<GraphExplorer graph={graph} />);
    await waitFor(() =>
      expect(screen.getByRole("button", { name: "Save view" })).toBeEnabled(),
    );
    expect(
      container.querySelector('[data-node-id="company:1"]'),
    ).toHaveAttribute("transform", "translate(420,-180)");
    expect(fetcher).not.toHaveBeenCalled();
    state.user = { id: 7, username: "synthetic-user", role: "user" };
    rerender(<GraphExplorer graph={graph} />);
    await waitFor(() =>
      expect(container.querySelector(".graph-save-feedback")).toHaveTextContent(
        "Save view to copy it to your account",
      ),
    );
    expect(
      container.querySelector('[data-node-id="company:1"]'),
    ).toHaveAttribute("transform", "translate(420,-180)");
    expect(
      screen.getByRole("button", { name: "company: Synthetic Company One" }),
    ).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByLabelText("Director")).not.toBeChecked();
    expect(fetcher).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole("button", { name: "Save view" }));
    await waitFor(() =>
      expect(container.querySelector(".graph-save-feedback")).toHaveAttribute(
        "data-state",
        "success",
      ),
    );
    expect(JSON.parse(String(fetcher.mock.calls[1][1].body))).toMatchObject({
      revision: 0,
      payload: browserLayout,
    });
    expect(
      JSON.parse(localStorage.getItem(graphStorageKey(graph.cluster))!),
    ).toEqual(browserLayout);
  });

  it.each(["existing", "failed"] as const)(
    "does not import a browser view over an %s account response",
    async (scenario) => {
      localStorage.setItem(
        graphStorageKey(graph.cluster),
        JSON.stringify(browserLayout),
      );
      state.user = { id: 7, username: "synthetic-user", role: "user" };
      const fetcher = vi.fn().mockResolvedValue(
        scenario === "existing"
          ? json({
              revision: 3,
              payload: {
                positions: { "company:1": { x: -250, y: 600, pinned: true } },
                frozen: true,
              },
            })
          : json(
              {
                error: {
                  code: "request_error",
                  message: "Synthetic read failed.",
                },
              },
              503,
            ),
      );
      vi.stubGlobal("fetch", fetcher);
      const { container } = render(<GraphExplorer graph={graph} />);
      await waitFor(() =>
        expect(screen.getByRole("button", { name: "Fit" })).toBeEnabled(),
      );
      expect(
        container.querySelector('[data-node-id="company:1"]'),
      ).not.toHaveAttribute("transform", "translate(420,-180)");
      if (scenario === "existing")
        expect(
          container.querySelector('[data-node-id="company:1"]'),
        ).toHaveAttribute("transform", "translate(-250,600)");
      else
        expect(
          screen.getByRole("button", { name: "Save view" }),
        ).toBeDisabled();
      expect(
        container.querySelector(".graph-save-feedback")?.textContent ?? "",
      ).not.toContain("Browser view loaded");
      expect(fetcher).toHaveBeenCalledTimes(1);
    },
  );
});

describe("personal graph save conflicts", () => {
  it("requires a graph reload for a snapshot conflict and does not pretend a view-only retry can resolve it", async () => {
    state.user = { id: 7, username: "synthetic-user", role: "user" };
    const fetcher = vi
      .fn()
      .mockResolvedValueOnce(json({ revision: 0, payload: null }))
      .mockResolvedValueOnce(
        json(
          {
            error: {
              code: "view_conflict",
              message: "The current graph changed. Reload before saving.",
            },
          },
          409,
        ),
      );
    vi.stubGlobal("fetch", fetcher);
    const { container } = render(<GraphExplorer graph={graph} />);
    await waitFor(() =>
      expect(screen.getByRole("button", { name: "Save view" })).toBeEnabled(),
    );
    fireEvent.click(screen.getByRole("button", { name: "Save view" }));
    await waitFor(() =>
      expect(screen.getByRole("alert")).toHaveTextContent(
        "open the latest graph",
      ),
    );
    expect(screen.getByRole("button", { name: "Save view" })).toBeDisabled();
    expect(
      screen.queryByRole("button", { name: "Reload saved account view" }),
    ).not.toBeInTheDocument();
    expect(container.querySelectorAll(".graph-node")).toHaveLength(3);
    expect(fetcher).toHaveBeenCalledTimes(2);
  });
});

describe("graph language switching", () => {
  it("updates D3 labels while preserving unsaved positions, pins, camera, filters, selection and browser storage", async () => {
    const saved = {
      positions: {
        "company:1": { x: 420, y: -180, pinned: false },
        "company:2": { x: -100, y: 250, pinned: true },
        "contact:1": { x: 40, y: 50, pinned: false },
      },
      zoom: { x: 90, y: 70, k: 0.9 },
      frozen: true,
      filters: ["address", "director"],
    };
    const original = JSON.stringify(saved);
    localStorage.setItem(graphStorageKey(graph.cluster), original);
    const fetcher = vi.fn();
    vi.stubGlobal("fetch", fetcher);
    const { container } = render(<GraphExplorer graph={graph} />);
    await waitFor(() =>
      expect(screen.getByRole("button", { name: "Save view" })).toBeEnabled(),
    );
    const canvas = container.querySelector(".graph-canvas")!;
    const svg = canvas.querySelector("svg")!;
    const node = container.querySelector('[data-node-id="company:1"]')!;
    fireEvent.keyDown(node, { key: "p" });
    fireEvent.keyDown(canvas, { key: "ArrowRight" });
    fireEvent.keyDown(canvas, { key: "+" });
    fireEvent.click(screen.getByLabelText("Director"));
    fireEvent.change(
      screen.getByPlaceholderText("Company, BIN, person or contact"),
      { target: { value: "000000000002" } },
    );
    const camera = svg.querySelector("g")!.getAttribute("transform");
    const positions = [...container.querySelectorAll(".graph-node")].map(
      (item) => item.getAttribute("transform"),
    );
    act(() => setLanguage("ru"));
    expect(canvas.querySelector("svg")).toBe(svg);
    expect(container.querySelector('[data-node-id="company:1"]')).toBe(node);
    expect(svg.querySelector("g")).toHaveAttribute("transform", camera);
    expect(
      [...container.querySelectorAll(".graph-node")].map((item) =>
        item.getAttribute("transform"),
      ),
    ).toEqual(positions);
    expect(node).toHaveClass("pinned");
    expect(node).toHaveAttribute("aria-pressed", "true");
    expect(node).toHaveAttribute(
      "aria-label",
      "компания: Synthetic Company One",
    );
    expect(
      screen.getByRole("button", { name: "Открепить узел" }),
    ).toBeInTheDocument();
    expect(screen.getByLabelText("Адрес")).toBeChecked();
    expect(screen.getByLabelText("Руководитель")).not.toBeChecked();
    expect(
      screen.getByRole("button", { name: "Продолжить раскладку" }),
    ).toHaveAttribute("aria-pressed", "true");
    expect(
      screen.getByPlaceholderText("Компания, БИН, человек или контакт"),
    ).toHaveValue("000000000002");
    expect(localStorage.getItem(graphStorageKey(graph.cluster))).toBe(original);
    expect(fetcher).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Сохранить вид" }));
    const updated = JSON.parse(
      localStorage.getItem(graphStorageKey(graph.cluster))!,
    );
    expect(updated).toMatchObject({
      positions: { "company:1": { x: 420, y: -180, pinned: true } },
      selected: "company:1",
      frozen: true,
      filters: ["address"],
    });
    expect(updated.zoom).not.toEqual(saved.zoom);
    act(() => setLanguage("en"));
    expect(canvas.querySelector("svg")).toBe(svg);
    expect(node).toHaveAttribute(
      "aria-label",
      "company: Synthetic Company One",
    );
    expect(screen.getByRole("button", { name: "Save view" })).toBeEnabled();
    expect(screen.getByRole("status")).toHaveTextContent(
      "Selected Synthetic Company One",
    );
  });

  it("keeps private revision fencing through locale changes and does not refetch or save automatically", async () => {
    state.user = { id: 7, username: "synthetic-user", role: "user" };
    const fetcher = vi
      .fn()
      .mockResolvedValueOnce(json({ revision: 4, payload: { frozen: true } }))
      .mockResolvedValueOnce(
        json(
          {
            error: { code: "view_conflict", message: "Reload before saving." },
          },
          409,
        ),
      );
    vi.stubGlobal("fetch", fetcher);
    const { container } = render(<GraphExplorer graph={graph} />);
    await waitFor(() =>
      expect(screen.getByRole("button", { name: "Save view" })).toBeEnabled(),
    );
    const svg = container.querySelector(".graph-canvas svg");
    act(() => setLanguage("ru"));
    expect(fetcher).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole("button", { name: "Сохранить вид" }));
    await waitFor(() =>
      expect(screen.getByRole("alert")).toHaveTextContent("другой вкладке"),
    );
    expect(JSON.parse(String(fetcher.mock.calls[1][1].body)).revision).toBe(4);
    expect(
      screen.getByRole("button", { name: "Сохранить вид" }),
    ).toBeDisabled();
    act(() => setLanguage("en"));
    expect(screen.getByRole("button", { name: "Save view" })).toBeDisabled();
    expect(screen.getByRole("alert")).toHaveTextContent("another tab");
    expect(container.querySelector(".graph-canvas svg")).toBe(svg);
    expect(fetcher).toHaveBeenCalledTimes(2);
  });
});

describe("graph canvas controls", () => {
  const saved = {
    positions: { "company:1": { x: 100, y: 150, pinned: true } },
    zoom: { x: 0, y: 0, k: 1 },
    frozen: true,
  };
  const mount = async () => {
    vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockReturnValue(900);
    vi.spyOn(HTMLElement.prototype, "clientHeight", "get").mockReturnValue(650);
    localStorage.setItem(graphStorageKey(graph.cluster), JSON.stringify(saved));
    const view = render(<GraphExplorer graph={graph} />);
    await waitFor(() =>
      expect(screen.getByRole("button", { name: "Save view" })).toBeEnabled(),
    );
    const canvas =
      view.container.querySelector<HTMLDivElement>(".graph-canvas")!;
    const layer = () =>
      view.container
        .querySelector(".graph-canvas > svg > g")!
        .getAttribute("transform");
    return { ...view, canvas, layer };
  };

  it("moves an edge label to a free point on its edge before hiding it", () => {
    const card = { id: "card", x: 0, y: 0, w: 120, h: 40, priority: 0 };
    const label = (id: string, priority: number, xs: number[]) => ({
      id,
      x: xs[0],
      y: 0,
      w: 60,
      h: 20,
      priority,
      candidates: xs.map((x) => [x, 0] as [number, number]),
    });
    // The midpoint covers the card; the second stop along the edge is free.
    const moved = placeLabels([card], [label("role", 1, [10, 200])]);
    expect(moved.hidden.size).toBe(0);
    expect(moved.chosen.get("role")).toBe(1);
    // Every stop covered: the label is hidden rather than drawn over the card.
    const blocked = placeLabels([card], [label("role", 1, [0, 20, -20])]);
    expect([...blocked.hidden]).toEqual(["role"]);
    // A placed label is an obstacle too: the higher priority keeps the spot.
    const both = placeLabels(
      [],
      [label("contact", 0, [300]), label("role", 1, [300, 500])],
    );
    expect([...both.hidden]).toEqual(["contact"]);
    expect(both.chosen.get("role")).toBe(0);
  });

  it("hides only the lower-priority label of an overlapping pair, independent of order", () => {
    const box = (id: string, x: number, priority: number) => ({
      id,
      x,
      y: 0,
      w: 64,
      h: 22,
      priority,
    });
    const items = [
      box("contact", 0, 0),
      box("role", 30, 1),
      box("far", 400, 0),
    ];
    expect([...overlappingLabels(items)]).toEqual(["contact"]);
    expect([...overlappingLabels([...items].reverse())]).toEqual(["contact"]);
    // Boxes that only touch are both kept; labels across bucket borders still clash.
    expect(overlappingLabels([box("a", 0, 0), box("b", 64, 0)]).size).toBe(0);
    expect([...overlappingLabels([box("a", 95, 1), box("b", 100, 0)])]).toEqual(
      ["b"],
    );
    expect(overlappingLabels([]).size).toBe(0);
    // Node cards are fixed obstacles: an edge label on top of one is hidden,
    // even with a higher priority, and overlapping cards both stay.
    const card = { ...box("card:1", 10, 0), priority: 0, fixed: true };
    expect([
      ...overlappingLabels([
        box("edge", 0, 3),
        card,
        { ...card, id: "card:2" },
      ]),
    ]).toEqual(["edge"]);
  });

  it("pushes a label card off a neighbouring node and leaves fixed nodes in place", () => {
    const a = { x: 0, y: 0 },
      b = { x: 60, y: 4 },
      far = { x: 900, y: 0 };
    const force = labelCollision([a, b, far], () => [20, 180, 20]);
    force.initialize([a, b, far]);
    for (let step = 0; step < 30; step++) force(1);
    // Cards 200 wide and 40 high no longer overlap; they stack vertically.
    expect(Math.abs(b.y - a.y)).toBeGreaterThanOrEqual(40);
    expect(far).toEqual({ x: 900, y: 0 });
    // A name under its node reaches further down than up.
    const upper = { x: 0, y: 0 },
      lower = { x: 0, y: 30 };
    const under = labelCollision([upper, lower], () => [50, 50, 20, 45]);
    under.initialize([upper, lower]);
    for (let step = 0; step < 30; step++) under(1);
    expect(lower.y - upper.y).toBeGreaterThanOrEqual(65);
    const pinned = { x: 0, y: 0, fx: 0, fy: 0 },
      free = { x: 10, y: 0 };
    const fixed = labelCollision([pinned, free], () => [20, 180, 20]);
    fixed.initialize([pinned, free]);
    fixed(1);
    expect(pinned).toMatchObject({ x: 0, y: 0 });
    expect(free.y).not.toBe(0);
  });

  it("shortens long names to one line with an ellipsis", () => {
    expect(shortName("Short")).toBe("Short");
    expect(Array.from(shortName("Я".repeat(80)))).toHaveLength(30);
    expect(shortName("A".repeat(80)).endsWith("…")).toBe(true);
  });

  it("bands zoom levels so far views can hide secondary labels", () => {
    expect(zoomLevel(0.2)).toBe("far");
    expect(zoomLevel(0.6)).toBe("mid");
    expect(zoomLevel(1)).toBe("near");
  });

  it("counts relationships per filter without changing the checkbox names", async () => {
    const { container } = await mount();
    const address = screen.getByLabelText("Address");
    expect(address).toBeChecked();
    expect(
      address.closest("label")!.querySelector(".graph-filter-count"),
    ).toHaveTextContent("2");
    expect(
      screen
        .getByLabelText("Director")
        .closest("label")!
        .querySelector(".graph-filter-count"),
    ).toHaveTextContent("0");
    expect(container.querySelectorAll(".graph-filter-count")).toHaveLength(5);
  });

  it("keeps shown labels readable when zoomed out without enlarging close views", () => {
    expect(labelScaleFor(1)).toBe(1);
    expect(labelScaleFor(0.75)).toBe(1);
    expect(labelScaleFor(0.5)).toBe(1.5);
    expect(labelScaleFor(0.05)).toBe(3);
  });

  it("refits a saved camera that shrinks the graph into a corner", async () => {
    vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockReturnValue(900);
    vi.spyOn(HTMLElement.prototype, "clientHeight", "get").mockReturnValue(650);
    localStorage.setItem(
      graphStorageKey(graph.cluster),
      JSON.stringify({ ...saved, zoom: { x: 0, y: 0, k: 0.2 } }),
    );
    const view = render(<GraphExplorer graph={graph} />);
    await waitFor(() =>
      expect(screen.getByRole("button", { name: "Save view" })).toBeEnabled(),
    );
    const transform = view.container
      .querySelector(".graph-canvas > svg > g")!
      .getAttribute("transform")!;
    expect(Number(/scale\(([\d.]+)\)/.exec(transform)![1])).toBeGreaterThan(
      0.5,
    );
    expect(
      screen.getByText("Saved view restored and fitted to the screen."),
    ).toBeInTheDocument();
  });

  it("keeps a saved camera that shows a larger graph below the legend", async () => {
    vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockReturnValue(900);
    vi.spyOn(HTMLElement.prototype, "clientHeight", "get").mockReturnValue(650);
    const size = SAVED_VIEW_FIT_NODES + 4;
    const companies: GraphNode[] = Array.from({ length: size }, (_, i) => ({
      id: `company:${i + 1}`,
      kind: "company",
      name: `Synthetic Company ${i + 1}`,
      bin: String(i + 1).padStart(12, "0"),
      company_id: i + 1,
    }));
    const larger: GraphResponse = {
      ...graph,
      graph: {
        nodes: [...companies, nodes[2]],
        links: companies.map((node, i) =>
          edge(`ring-${i}`, node.id, "contact:1"),
        ),
      },
    };
    const positions = Object.fromEntries(
      [...companies, nodes[2]].map((node, i) => [
        node.id,
        {
          x: i < size ? 220 * Math.cos((2 * Math.PI * i) / size) : 0,
          y: i < size ? 160 * Math.sin((2 * Math.PI * i) / size) : 0,
          pinned: true,
        },
      ]),
    );
    localStorage.setItem(
      graphStorageKey(larger.cluster),
      JSON.stringify({
        positions,
        zoom: { x: 450, y: 380, k: 1 },
        frozen: true,
      }),
    );
    const view = render(<GraphExplorer graph={larger} />);
    await waitFor(() =>
      expect(screen.getByRole("button", { name: "Save view" })).toBeEnabled(),
    );
    expect(
      view.container.querySelector(".graph-canvas > svg > g"),
    ).toHaveAttribute("transform", "translate(450,380) scale(1)");
  });

  it("zooms with the canvas buttons, records the zoom band and fits with F", async () => {
    const { canvas, layer } = await mount();
    expect(canvas.dataset.zoomLevel).toBe("near");
    const start = Number(/scale\(([\d.]+)\)/.exec(layer()!)![1]);
    fireEvent.click(screen.getByRole("button", { name: "Zoom out" }));
    fireEvent.click(screen.getByRole("button", { name: "Zoom out" }));
    fireEvent.click(screen.getByRole("button", { name: "Zoom out" }));
    fireEvent.click(screen.getByRole("button", { name: "Zoom out" }));
    fireEvent.click(screen.getByRole("button", { name: "Zoom out" }));
    expect(Number(/scale\(([\d.]+)\)/.exec(layer()!)![1])).toBeCloseTo(
      start * 0.32768,
      6,
    );
    expect(canvas.dataset.zoomLevel).toBe("far");
    fireEvent.click(screen.getByRole("button", { name: "Zoom in" }));
    expect(canvas.dataset.zoomLevel).toBe("mid");
    const before = layer();
    fireEvent.keyDown(canvas, { key: "f" });
    await waitFor(() => expect(layer()).not.toBe(before));
  });

  it("clears a selection with Escape on the canvas", async () => {
    const { canvas } = await mount();
    fireEvent.click(
      screen.getByRole("button", { name: "company: Synthetic Company One" }),
    );
    expect(
      screen.getByRole("button", { name: "Focus this node" }),
    ).toBeInTheDocument();
    fireEvent.keyDown(canvas, { key: "Escape" });
    expect(
      screen.queryByRole("button", { name: "Focus this node" }),
    ).toBeNull();
    expect(screen.getByRole("status")).toHaveTextContent("Selection cleared.");
  });

  it("expands the stage as a temporary overlay that Escape closes", async () => {
    const { container } = await mount();
    const section = container.querySelector(".graph-workspace")!;
    fireEvent.click(screen.getByRole("button", { name: "Expand graph" }));
    expect(section).toHaveClass("graph-workspace-expanded");
    expect(document.body.style.overflow).toBe("hidden");
    fireEvent.keyDown(document, { key: "Escape" });
    expect(section).not.toHaveClass("graph-workspace-expanded");
    expect(document.body.style.overflow).toBe("");
    expect(
      screen.getByRole("button", { name: "Expand graph" }),
    ).toHaveAttribute("aria-pressed", "false");
  });

  it("downloads a standalone SVG of the view with the evidence caveat and no hidden elements", async () => {
    const blobs: Blob[] = [];
    const create = vi.fn((blob: Blob) => {
      blobs.push(blob);
      return "blob:synthetic";
    });
    vi.stubGlobal(
      "URL",
      Object.assign(URL, { createObjectURL: create, revokeObjectURL: vi.fn() }),
    );
    const click = vi
      .spyOn(HTMLAnchorElement.prototype, "click")
      .mockImplementation(() => {});
    await mount();
    fireEvent.click(screen.getByLabelText("Address"));
    fireEvent.click(
      screen.getByRole("button", { name: "Download view as SVG" }),
    );
    expect(click).toHaveBeenCalledTimes(1);
    const markup = await blobs[0].text();
    expect(markup).toContain('xmlns="http://www.w3.org/2000/svg"');
    expect(markup).toContain("Saved network · version 1");
    expect(markup).toContain("They do not establish wrongdoing.");
    expect(markup).toContain("Synthetic Company One");
    // Filtered-out relationships and transparent hit targets are not exported.
    expect(markup).not.toContain("Synthetic office");
    expect(markup).not.toContain("class=");
    expect(screen.getByRole("status")).toHaveTextContent(
      "Graph image downloaded.",
    );
  });

  it("marks register-listed companies from the saved analysis with text and a dated inspector fact", async () => {
    vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockReturnValue(900);
    vi.spyOn(HTMLElement.prototype, "clientHeight", "get").mockReturnValue(650);
    const flags = { registerListed: [1], asOf: "2026-12-03" };
    const view = render(<GraphExplorer graph={graph} companyFlags={flags} />);
    const listed = await screen.findByRole("button", {
      name: "company: Synthetic Company One · listed in the register of unscrupulous participants",
    });
    expect(listed).toHaveClass("flag-register");
    // The mark sits inside the card's meta line, so it cannot cover other labels.
    expect(listed.querySelector(".node-meta .node-flag")).toHaveTextContent(
      "REGISTER",
    );
    expect(
      screen.getByRole("button", { name: "company: Synthetic Company Two" }),
    ).not.toHaveClass("flag-register");
    fireEvent.click(listed);
    expect(
      screen.getByText("Listed in the saved analysis of 2026-12-03"),
    ).toBeInTheDocument();
    view.rerender(<GraphExplorer graph={graph} companyFlags={null} />);
    await waitFor(() =>
      expect(
        screen.getByRole("button", { name: "company: Synthetic Company One" }),
      ).not.toHaveClass("flag-register"),
    );
    expect(
      screen.queryByText("Listed in the saved analysis of 2026-12-03"),
    ).toBeNull();
  });
});

describe("graph visual layer", () => {
  const ready = async () =>
    waitFor(() =>
      expect(screen.getByRole("button", { name: "Fit" })).toBeEnabled(),
    );
  const nodeButton = (name: string) =>
    screen.getByRole("button", { name: new RegExp(`^company: ${name}`) });

  it("moves particles along visible relationships only while motion is allowed", async () => {
    const { container } = render(
      <MotionPreferences>
        <MotionSwitch />
        <GraphExplorer graph={graph} />
      </MotionPreferences>,
    );
    const canvas = container.querySelector(".graph-canvas") as HTMLElement;
    await waitFor(() => expect(canvas.dataset.particles).toBe("on"));
    const particles = () =>
      Array.from(
        container.querySelectorAll<SVGCircleElement>(".graph-particle"),
      );
    expect(particles()).toHaveLength(2);
    expect(
      particles().every((item) => item.classList.contains("edge-address")),
    ).toBe(true);
    expect(particles().every((item) => item.style.display === "")).toBe(true);
    expect(particles()[0].closest("g")).toHaveAttribute("aria-hidden", "true");
    // A hidden relationship type carries no particle.
    fireEvent.click(screen.getByLabelText("Address"));
    expect(particles().every((item) => item.style.display === "none")).toBe(
      true,
    );
    fireEvent.click(screen.getByLabelText("Address"));
    fireEvent.click(screen.getByRole("button", { name: "Pause graph motion" }));
    await waitFor(() => expect(canvas.dataset.particles).toBe("off"));
    expect(particles().every((item) => item.style.display === "none")).toBe(
      true,
    );
  });

  it("keeps particles and the intro off under reduced motion", async () => {
    const animate = vi.fn();
    Object.defineProperty(Element.prototype, "animate", {
      configurable: true,
      value: animate,
    });
    const original = window.matchMedia;
    window.matchMedia = ((query: string) => ({
      ...original(query),
      matches: query.includes("reduce"),
    })) as typeof window.matchMedia;
    try {
      const { container } = render(<GraphExplorer graph={graph} />);
      await ready();
      const canvas = container.querySelector(".graph-canvas") as HTMLElement;
      expect(canvas.dataset.motionActive).toBe("false");
      expect(canvas.dataset.particles).toBe("off");
      expect(animate).not.toHaveBeenCalled();
    } finally {
      window.matchMedia = original;
      delete (Element.prototype as { animate?: unknown }).animate;
    }
  });

  it("plays the intro once on inner elements without changing saved coordinates; input finishes it", async () => {
    const finish = vi.fn();
    const animations: { target: Element }[] = [];
    Object.defineProperty(Element.prototype, "animate", {
      configurable: true,
      value(this: Element) {
        animations.push({ target: this });
        return {
          finished: new Promise(() => undefined),
          finish,
          cancel: vi.fn(),
        };
      },
    });
    try {
      const { container } = render(<GraphExplorer graph={graph} />);
      await ready();
      const canvas = container.querySelector(".graph-canvas") as HTMLElement;
      const bodies = animations.filter((item) =>
        item.target.classList.contains("node-body"),
      );
      expect(bodies).toHaveLength(nodes.length);
      expect(
        animations.some((item) => item.target.classList.contains("graph-link")),
      ).toBe(true);
      // Node groups keep their translate() position; only the inner body animates.
      for (const node of container.querySelectorAll(".graph-node"))
        expect(node.getAttribute("transform")).toMatch(/^translate\(/);
      // Particles wait for the intro to end.
      expect(canvas.dataset.particles).toBe("off");
      fireEvent.pointerDown(canvas);
      expect(finish).toHaveBeenCalled();
      expect(canvas.dataset.particles).toBe("on");
      const count = animations.length;
      fireEvent.click(screen.getByRole("button", { name: "Reset layout" }));
      expect(animations).toHaveLength(count);
    } finally {
      delete (Element.prototype as { animate?: unknown }).animate;
    }
  });

  it("lights the hovered or focused node, its neighbours and their lines, and dims the rest", async () => {
    const extra: GraphNode = {
      id: "company:3",
      kind: "company",
      name: "Synthetic Company Three",
      company_id: 3,
    };
    const phone = { ...edge("c", "company:3", "company:2"), type: "phone" };
    const { container } = render(
      <GraphExplorer
        graph={{
          ...graph,
          graph: {
            nodes: [...nodes, extra],
            links: [...graph.graph.links, phone],
          },
        }}
      />,
    );
    await ready();
    const canvas = container.querySelector(".graph-canvas")!;
    const group = (id: string) =>
      container.querySelector(`.graph-node[data-node-id="${id}"]`)!;
    const lines = Array.from(container.querySelectorAll(".graph-link"));
    group("company:1").dispatchEvent(new MouseEvent("mouseenter"));
    expect(canvas).toHaveClass("graph-hovering");
    expect(group("company:1")).toHaveClass("hover-near");
    expect(group("contact:1")).toHaveClass("hover-near");
    expect(group("company:2")).toHaveClass("hover-dim");
    expect(group("company:3")).toHaveClass("hover-dim");
    expect(lines[0]).toHaveClass("hover-edge");
    expect(lines[1]).toHaveClass("hover-dim");
    expect(lines[2]).toHaveClass("hover-dim");
    group("company:1").dispatchEvent(new MouseEvent("mouseleave"));
    expect(canvas).not.toHaveClass("graph-hovering");
    expect(container.querySelectorAll(".hover-dim, .hover-near")).toHaveLength(
      0,
    );
    // Keyboard focus gives the same neighbourhood under the current filters.
    fireEvent.click(screen.getByLabelText("Phone"));
    fireEvent.focus(group("company:2"));
    expect(group("contact:1")).toHaveClass("hover-near");
    expect(group("company:3")).toHaveClass("hover-dim");
    fireEvent.blur(group("company:2"));
    expect(canvas).not.toHaveClass("graph-hovering");
  });

  it("sizes nodes by relationships, enlarges hubs and marks register and KGD listings with rings and text", async () => {
    const contacts: GraphNode[] = [1, 2, 3, 4].map((i) => ({
      id: `contact:${i}`,
      kind: "contact",
      name: `Synthetic contact ${i}`,
      contact_type: "address",
    }));
    const star: GraphResponse = {
      ...graph,
      graph: {
        nodes: [nodes[0], nodes[1], ...contacts],
        links: [
          ...contacts.map((item, i) => edge(`s${i}`, "company:1", item.id)),
          edge("t", "company:2", "contact:1"),
        ],
      },
    };
    const flags = { registerListed: [1], kgdListed: [2], asOf: "2026-12-03" };
    const { container } = render(
      <GraphExplorer graph={star} companyFlags={flags} />,
    );
    await ready();
    const one = nodeButton("Synthetic Company One");
    const two = nodeButton("Synthetic Company Two");
    const size = (element: Element) =>
      Math.abs(
        Number(
          element
            .querySelector(".node-shape")!
            .getAttribute("d")!
            .match(/^M[-\d.]+,([-\d.]+)/)![1],
        ),
      );
    expect(one).toHaveAttribute("data-degree", "4");
    expect(one).toHaveClass("node-hub");
    expect(two).not.toHaveClass("node-hub");
    expect(size(one)).toBeGreaterThan(size(two) + 5);
    expect(one).toHaveClass("flag-register");
    expect(one.querySelector(".ring-register")).not.toBeNull();
    expect(two).toHaveClass("flag-kgd");
    expect(two).toHaveAccessibleName(
      "company: Synthetic Company Two · listed in KGD lists of unreliable taxpayers",
    );
    expect(two.querySelector(".node-meta .node-flag-kgd")).toHaveTextContent(
      "KGD",
    );
    expect(two.querySelector(".ring-kgd")).not.toBeNull();
    expect(screen.getByText("Flagged company")).toBeInTheDocument();
    // Counts live in the group summary beside the graph, not on the canvas.
    expect(container.querySelector(".graph-insights")).toBeNull();
    fireEvent.click(two);
    expect(
      within(container.querySelector(".graph-inspector")!).getByText(
        "KGD lists of unreliable taxpayers",
      ),
    ).toBeInTheDocument();
    // Edges take the colour class of their filter.
    expect(container.querySelector(".graph-link")).toHaveClass("edge-address");
  });

  it("mutes relationship filters that have no relationships in this version", async () => {
    render(<GraphExplorer graph={graph} />);
    await ready();
    const director = screen.getByLabelText("Director").closest("label")!;
    expect(director).toHaveClass("graph-filter-empty");
    expect(director).toHaveAttribute(
      "title",
      "No relationships of this type in this version",
    );
    expect(screen.getByLabelText("Director")).toBeEnabled();
    expect(screen.getByLabelText("Address").closest("label")).not.toHaveClass(
      "graph-filter-empty",
    );
  });

  it("drops halos and the label force on large graphs and limits particles to the focused neighbourhood", async () => {
    vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockReturnValue(900);
    vi.spyOn(HTMLElement.prototype, "clientHeight", "get").mockReturnValue(650);
    const size = LARGE_GRAPH_NODES + 10;
    const companies: GraphNode[] = Array.from({ length: size }, (_, i) => ({
      id: `company:${i + 1}`,
      kind: "company",
      name: `Synthetic Company ${i + 1}`,
      company_id: i + 1,
    }));
    const large: GraphResponse = {
      ...graph,
      graph: {
        nodes: [...companies, nodes[2]],
        links: companies.map((node, i) =>
          edge(`large-${i}`, node.id, "contact:1"),
        ),
      },
    };
    const frames: FrameRequestCallback[] = [];
    vi.stubGlobal("requestAnimationFrame", (callback: FrameRequestCallback) => {
      frames.push(callback);
      return frames.length;
    });
    vi.stubGlobal("cancelAnimationFrame", vi.fn());
    const { container } = render(<GraphExplorer graph={large} />);
    const canvas = () =>
      container.querySelector(".graph-canvas") as HTMLElement;
    await waitFor(() => expect(canvas().dataset.graphScale).toBe("large"));
    let guard = 0;
    while (canvas().dataset.layoutPending !== undefined && guard++ < 500) {
      const callback = frames.shift();
      if (!callback) break;
      act(() => callback(performance.now()));
    }
    await ready();
    expect(container.querySelector(".node-halo")).toBeNull();
    expect(container.querySelector(".node-aura")).toBeNull();
    const visible = () =>
      Array.from(
        container.querySelectorAll<SVGCircleElement>(".graph-particle"),
      ).filter((item) => item.style.display !== "none");
    expect(visible()).toHaveLength(0);
    container
      .querySelector('.graph-node[data-node-id="company:5"]')!
      .dispatchEvent(new MouseEvent("mouseenter"));
    expect(visible()).toHaveLength(1);
  });

  it("returns points on the drawn relationship curve", () => {
    const curve = [0, 0, 50, -50, 100, 0];
    expect(curvePoint(curve, 0)).toEqual([0, 0]);
    expect(curvePoint(curve, 1)).toEqual([100, 0]);
    expect(curvePoint(curve, 0.5)).toEqual([50, -25]);
  });
});

describe("evidence panel overview", () => {
  const analysis = {
    id: 2,
    version: 2,
    graph_snapshot_id: 1,
    graph_version: 1,
    as_of: "2026-12-03",
    findings: [],
    limitations: [],
    metrics: {
      review_priority: 27,
      score_breakdown: [
        { finding_id: "f-address", points: 2 },
        { finding_id: "f-register", points: 25 },
      ],
    },
  } as unknown as AnalysisSnapshot;
  const document = (language: string, opening: string, label: string) =>
    ({
      version: "readable-explanation-5.7",
      language,
      grounding_policy: "prepared-claims-1",
      summary: "Summary.",
      narrative: {
        paragraphs: [{ text: opening, finding_ids: ["f-register"] }],
        checks: [],
      },
      findings: [],
      additional_findings: 0,
      checks: [],
      coverage: [],
      score: {
        value: 27,
        items: [
          { finding_id: "f-register", label, points: 25 },
          { finding_id: "f-address", label: "Shared address", points: 2 },
        ],
        meaning: "",
      },
      conclusion: "",
    }) as ExplanationDocument;
  const explanation: Explanation = {
    id: 5,
    analysis_id: 2,
    text: "",
    language: "en",
    provider: "ollama",
    model: "qwen3:4b",
    prompt_version: "evidence-presentation-5.8",
    status: "ready",
    created_at: "2026-12-04T10:00:00Z",
    document: document("en", "The register listed one company.", "Register"),
    translations: {
      ru: document("ru", "Реестр содержал одну компанию.", "Реестр"),
    },
  };

  it("shows the saved summary and explanation opening until something is selected", async () => {
    const fetcher = vi.fn();
    vi.stubGlobal("fetch", fetcher);
    const target = window.document.createElement("article");
    target.id = "saved-explanation";
    target.tabIndex = -1;
    const scroll = vi.fn();
    target.scrollIntoView = scroll;
    window.document.body.append(target);
    const { container } = render(
      <GraphExplorer graph={graph} overview={{ analysis, explanation }} />,
    );
    await waitFor(() =>
      expect(
        screen.getByRole("heading", { name: "Review priority" }),
      ).toBeVisible(),
    );
    const panel = within(
      container.querySelector(".graph-inspector") as HTMLElement,
    );
    expect(panel.getByText("27")).toBeInTheDocument();
    expect(
      panel.getByText("The register listed one company."),
    ).toBeInTheDocument();
    // The largest credit comes first, labelled from the saved document.
    expect(
      Array.from(
        container.querySelectorAll(".graph-overview-credits li span"),
        (item) => item.textContent,
      ),
    ).toEqual(["Register", "Shared address"]);
    act(() => setLanguage("ru"));
    expect(
      panel.getByText("Реестр содержал одну компанию."),
    ).toBeInTheDocument();
    expect(panel.getByText("Реестр")).toBeInTheDocument();
    expect(panel.queryByText("Доступно только на английском")).toBeNull();
    act(() => setLanguage("en"));
    fireEvent.click(
      panel.getByRole("button", { name: "Read the full explanation" }),
    );
    await waitFor(() => expect(scroll).toHaveBeenCalled());
    expect(window.document.activeElement).toBe(target);
    fireEvent.click(
      screen.getByRole("button", { name: "company: Synthetic Company One" }),
    );
    expect(
      screen.queryByRole("heading", { name: "Review priority" }),
    ).toBeNull();
    expect(panel.getByText("Company record")).toBeInTheDocument();
    fireEvent.keyDown(container.querySelector(".graph-canvas")!, {
      key: "Escape",
    });
    expect(
      screen.getByRole("heading", { name: "Review priority" }),
    ).toBeVisible();
    expect(fetcher).not.toHaveBeenCalled();
    target.remove();
  });

  it("notes an English-only explanation in the Russian interface and keeps hints without an analysis", async () => {
    const { container, rerender } = render(
      <GraphExplorer
        graph={graph}
        overview={{
          analysis,
          explanation: { ...explanation, translations: {} },
        }}
      />,
    );
    await waitFor(() =>
      expect(
        screen.getByRole("heading", { name: "Review priority" }),
      ).toBeVisible(),
    );
    act(() => setLanguage("ru"));
    expect(
      screen.getByText("Доступно только на английском"),
    ).toBeInTheDocument();
    expect(
      screen.getByText("The register listed one company."),
    ).toBeInTheDocument();
    act(() => setLanguage("en"));
    rerender(<GraphExplorer graph={graph} overview={null} />);
    expect(
      within(
        container.querySelector(".graph-inspector") as HTMLElement,
      ).getByText("Follow the connections"),
    ).toBeInTheDocument();
  });
});

const layer: ContractLayer = {
  cluster: "synthetic-cluster",
  version: 1,
  customers: [
    {
      id: "customer:9",
      customer_id: 9,
      name: "Synthetic Akimat",
      bin: "000000000009",
      member: false,
      contracts: 3,
      amount: "400.00",
    },
    {
      id: "company:2",
      customer_id: 2,
      name: "Synthetic Company Two",
      bin: "000000000002",
      member: true,
      contracts: 1,
      amount: "100.00",
    },
  ],
  links: [
    {
      id: "contract:1:9",
      source: "company:1",
      target: "customer:9",
      supplier_id: 1,
      customer_id: 9,
      contracts: 1,
      amount: "400.00",
    },
    {
      id: "contract:1:2",
      source: "company:1",
      target: "company:2",
      supplier_id: 1,
      customer_id: 2,
      contracts: 4,
      amount: "100.00",
    },
  ],
  totals: { customers: 2, shown_customers: 2, contracts: 5, amount: "500.00" },
  limitation:
    "A shared customer is ordinary procurement. Contract links are not relationships between suppliers and do not form groups.",
};

describe("contract layer", () => {
  it("adds customers and width-scaled contract lines without touching the saved graph", () => {
    expect(withContractLayer(graph, layer, "off")).toBe(graph);
    const byAmount = withContractLayer(graph, layer, "amount");
    expect(byAmount.graph.nodes.map((node) => node.id)).toEqual([
      "company:1",
      "company:2",
      "contact:1",
      "customer:9",
    ]);
    const width = (response: GraphResponse, id: string) =>
      response.graph.links.find((item) => item.id === id)!.weight!;
    expect(width(byAmount, "contract:1:9")).toBeCloseTo(8);
    expect(width(byAmount, "contract:1:2")).toBeCloseTo(1.5 + 6.5 * 0.5);
    const byCount = withContractLayer(graph, layer, "count");
    expect(width(byCount, "contract:1:2")).toBeCloseTo(8);
    expect(width(byCount, "contract:1:9")).toBeLessThan(
      width(byCount, "contract:1:2"),
    );
    expect(graph.graph.links).toHaveLength(2);
    // Contract lines never connect suppliers in paths or neighbourhoods.
    const contractLinks = byAmount.graph.links.filter(
      (item) => item.type === "contract",
    );
    expect(contractLinks).toHaveLength(2);
    expect(
      adjacency(byAmount.graph.nodes as never, byAmount.graph.links as never, [
        "director",
        "owner",
        "address",
        "phone",
        "email",
      ])
        .get("company:1")
        ?.some((item) => item.edge.type === "contract"),
    ).toBe(false);
  });

  it("is off by default, reads the layer on demand and keeps the arrangement", async () => {
    const payload = {
      positions: { "company:1": { x: 123, y: 456, pinned: true } },
      frozen: true,
    };
    localStorage.setItem(
      graphStorageKey(graph.cluster),
      JSON.stringify(payload),
    );
    const fetcher = vi.fn(async (_url: RequestInfo | URL) => json(layer));
    vi.stubGlobal("fetch", fetcher);
    const { container } = render(<GraphExplorer graph={graph} />);
    const toggle = await screen.findByLabelText(
      "Contracts: supplier — customer",
    );
    await waitFor(() => expect(toggle).toBeEnabled());
    expect(toggle).not.toBeChecked();
    expect(container.querySelector(".edge-contract")).toBeNull();
    fireEvent.click(toggle);
    await waitFor(() =>
      expect(
        container.querySelectorAll("path.graph-link.edge-contract"),
      ).toHaveLength(2),
    );
    expect(String(fetcher.mock.calls[0][0])).toContain(
      "clusters/synthetic-cluster/contracts/",
    );
    expect(container.querySelector(".node-customer")).not.toBeNull();
    expect(
      container
        .querySelector('[data-node-id="company:1"]')
        ?.getAttribute("transform"),
    ).toBe("translate(123,456)");
    expect(
      screen.getByText(/2 of 2 customers · 5 contracts/),
    ).toBeInTheDocument();
    fireEvent.click(screen.getByLabelText("Line width: number of contracts"));
    await waitFor(() =>
      expect(
        screen.getByLabelText("Line width: number of contracts"),
      ).toBeChecked(),
    );
    fireEvent.click(screen.getByLabelText("Contracts: supplier — customer"));
    await waitFor(() =>
      expect(container.querySelector(".edge-contract.graph-link")).toBeNull(),
    );
    expect(container.querySelector(".node-customer")).toBeNull();
    expect(fetcher).toHaveBeenCalledTimes(1);
  });
});
