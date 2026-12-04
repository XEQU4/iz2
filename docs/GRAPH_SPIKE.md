# Spike: react-force-graph-2d for the group graph

Status: spike on branch `spike/force-graph-2d`, 4 December 2026. Not for
master until a decision is made. The dependency `react-force-graph-2d@1.29.3`
(MIT) exists only on this branch.

## What the spike contains

- `frontend/src/components/spike/ForceGraphSpike.tsx`: the saved group graph
  on a canvas, from the same `GraphPayload` as `GraphExplorer`.
  - Data-driven style: companies are hexagons, people and contacts circles;
    radius grows with degree; contacts take their relationship colour;
    verified people get an outer ring (not colour alone); roles are solid
    lines and shared contacts dashed, as in the D3 legend.
  - Particles flow along edges in the relationship colour. They stop under
    reduced motion and the workspace motion switch.
  - Hovering a node highlights it, its neighbours and their edges, and dims
    the rest; labels appear for the hovered neighbourhood or when zoomed in.
- `frontend/src/pages/GraphSpike.tsx`, two routes:
  - `/app/spike/graph/<group uuid>?engine=d3|force|both`: one real group in
    either engine.
  - `/app/spike/bench?n=500&engine=d3|force`: a deterministic synthetic
    graph (60 % companies, 15 % people, 25 % shared contacts) for timing.

Nothing else changes: `GraphExplorer` and the group page are untouched.

## Measurements

Production build served by Django, headless Chromium on the development
laptop, 1440×1000 viewport, synthetic graph of 500 nodes and 585 edges, three
runs per cell, medians. CPU slow-down is Chrome DevTools throttling. Phases:
layout is the first 5 s after the graph appears; idle is 12–16 s; interaction
is 5 s of alternating wheel zoom and drag pan. Raw runs are in the private
`artifacts/graph-spike-20261204/bench-prod.json`.

| Engine | CPU | First graph (ms) | Layout fps | Main thread blocked in layout (ms over 50 ms tasks) | Idle fps | Zoom/pan fps |
| --- | --- | --- | --- | --- | --- | --- |
| D3 (current) | 1× | 1345 | 6.6 | 2963 | 26.2 | 2.9 |
| react-force-graph-2d | 1× | 509 | 121.7 | 0 | 126.2 | 116.9 |
| D3 (current) | 4× | 15719 | 1.3 | 6536 | 1.5 | 1.1 |
| react-force-graph-2d | 4× | 2153 | 31.2 | 0 | 63.5 | 55.4 |

Limits: one machine, headless rendering, a synthetic graph; the largest real
group today has 4 companies and 9 nodes, where both engines are smooth. Idle fps
for the canvas includes running particles; D3 has no idle animation but still
redraws hundreds of SVG elements. The frame cap is the display's, so 120+ means
"not the bottleneck". A dev-server run gave the same picture.

Why D3 is slow at 500 nodes: every node and edge is a focusable SVG element
with halo, aura, label and hit area, and labels use a collision force. That is
also what gives it keyboard and screen-reader access (see below).

Bundle: the spike chunk is 161 kB (56 kB gzip), loaded only on its route.

## Screenshots

Private, under `artifacts/graph-spike-20261204/`: `d3-rest.png`,
`d3-hover.png`, `force-rest.png`, `force-hover.png` (a real 9-node group) and
`bench500-d3.png`, `bench500-force.png` (synthetic 500 nodes).

At 9 nodes the canvas version reads more clearly when hovering. At 500 nodes it
stays smooth but the fitted view is small: isolated nodes widen the frame and
labels only appear after zooming. D3 at 500 nodes is denser but labelled.

## What a switch would require

Canvas draws pixels, not elements, so every DOM-based feature of
`GraphExplorer` must be rebuilt rather than ported.

| Feature in `GraphExplorer` | Effort | Notes |
| --- | --- | --- |
| Keyboard: Tab to each node and edge, Enter/Space to select, `P` to pin, arrows to pan, `+`/`-` to zoom, `F` to fit, Escape | High | Canvas has no focusable nodes. Needs a hidden, synchronised list of buttons (or a listbox with roving focus) that drives selection and camera, plus a drawn focus ring. This is the largest item and an accessibility requirement. |
| Screen-reader names, `aria-pressed`, live status messages | High | Same off-canvas list; `report()` messages can stay. |
| Saved personal views (positions, pins, revision and ownership checks, local fallback key) | Medium | Storage, API and `sanitizeView`/`restorePositions` are reusable; positions must be read from and written to force-graph node objects (`x`, `y`, `fx`, `fy`). Keep the storage key. |
| Pins (double-click, `P`, freeze layout) | Low–medium | `fx`/`fy` exist in force-graph; the freeze toggle maps to `cooldownTicks`/`d3Force` settings. |
| Relationship filters and counts | Low | Filter `graphData` or use `nodeVisibility`/`linkVisibility`. |
| Search and shortest path highlight | Low–medium | `shortestPath` and `adjacency` are pure and reusable; highlight becomes paint logic. |
| Inspector panel, edge details, safe source links | Low | Stays React; triggered from canvas clicks. |
| Tooltips | Low | `nodeLabel`/`linkLabel` set HTML: pass escaped text only (the current graph writes literal text, and `tests/frontend_regressions.cjs` checks this). |
| Export SVG and PNG | Medium | PNG from the canvas is simple. SVG export (`graphSvgMarkup`) depends on the SVG DOM and would need its own SVG serialiser or be dropped. |
| Register-listed company flags, verified rings, weak-contact dashes | Low | Paint logic; the spike already draws rings and dashes. |
| Zoom-level labels and label collision | Medium | Canvas labels must be culled by hand. |
| Expanded overlay, fullscreen, reduced motion | Low | Container stays React; the spike already stops particles under reduced motion. |
| Tests | Medium | jsdom has no canvas: `GraphExplorer.test.tsx` (about 1,460 lines) asserts DOM nodes and would be rewritten around the off-canvas list and pure helpers. |

## Options

1. Keep D3 and fix the scale problem in place (cheaper): skip halo/aura and
   label collision above a node threshold, set `tabindex` only on the visible
   neighbourhood, and stop re-rendering all elements per tick. This keeps all
   features and accessibility.
2. Adopt react-force-graph-2d with the work in the table, the keyboard layer
   first. Estimated at several days including tests.
3. Hybrid: keep D3 for groups up to a few hundred nodes and add the canvas
   engine as a read-only overview for very large graphs.

Today every real group is small, so the performance gain does not yet show up
for users; the visual effects (particles, hover neighbourhood) can also be
added to D3.
