import "./NetworkField.css";

/**
 * Decorative relationship network for the Overview hero.
 *
 * Nodes come from a fixed seed, so every render (and every screenshot) is the
 * same. Three depth layers differ in size, blur and opacity; each drifts on a
 * slow loop that stops under reduced motion or the workspace motion switch.
 * It carries no data and is hidden from assistive technology.
 */
type Node = { x: number; y: number; r: number };
type Layer = { name: string; nodes: Node[]; edges: [number, number][] };

const WIDTH = 900;
const HEIGHT = 640;

function seeded(seed: number) {
  let state = seed;
  return () => {
    state = (state * 1664525 + 1013904223) % 4294967296;
    return state / 4294967296;
  };
}

function layer(
  name: string,
  count: number,
  seed: number,
  radius: [number, number],
  links: number,
): Layer {
  const random = seeded(seed);
  const nodes = Array.from({ length: count }, () => ({
    x: 40 + random() * (WIDTH - 80),
    y: 40 + random() * (HEIGHT - 80),
    r: radius[0] + random() * (radius[1] - radius[0]),
  }));
  const edges = new Set<string>();
  nodes.forEach((node, index) => {
    nodes
      .map((other, j) => ({
        j,
        d: Math.hypot(other.x - node.x, other.y - node.y),
      }))
      .filter(({ j }) => j !== index)
      .sort((a, b) => a.d - b.d)
      .slice(0, links)
      .forEach(({ j }) =>
        edges.add(index < j ? `${index}-${j}` : `${j}-${index}`),
      );
  });
  return {
    name,
    nodes,
    edges: [...edges].map(
      (key) => key.split("-").map(Number) as [number, number],
    ),
  };
}

const LAYERS = [
  layer("back", 30, 11, [1.2, 2.4], 2),
  layer("mid", 18, 29, [2.4, 4], 2),
  layer("front", 9, 47, [4.5, 7], 2),
];
// Hubs of the front layer carry the accent: a few saved groups in focus.
const HUBS = new Set([1, 4, 7]);

export function NetworkField() {
  return (
    <div className="network-field" aria-hidden="true">
      <svg
        viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
        preserveAspectRatio="xMidYMid slice"
        focusable="false"
      >
        <defs>
          <radialGradient id="network-hub" cx="50%" cy="50%" r="50%">
            <stop
              offset="0%"
              stopColor="var(--ov-accent, #6ea8ff)"
              stopOpacity="0.55"
            />
            <stop
              offset="100%"
              stopColor="var(--ov-accent, #6ea8ff)"
              stopOpacity="0"
            />
          </radialGradient>
        </defs>
        {LAYERS.map((item) => (
          <g key={item.name} className={`network-layer network-${item.name}`}>
            {item.edges.map(([a, b]) => (
              <line
                key={`${a}-${b}`}
                x1={item.nodes[a].x}
                y1={item.nodes[a].y}
                x2={item.nodes[b].x}
                y2={item.nodes[b].y}
                className={
                  item.name === "front" && HUBS.has(a) && HUBS.has(b)
                    ? "network-edge network-edge-hub"
                    : "network-edge"
                }
              />
            ))}
            {item.nodes.map((node, index) => {
              const hub = item.name === "front" && HUBS.has(index);
              return (
                <g key={index}>
                  {hub && (
                    <circle
                      cx={node.x}
                      cy={node.y}
                      r={node.r * 5}
                      fill="url(#network-hub)"
                    />
                  )}
                  <circle
                    cx={node.x}
                    cy={node.y}
                    r={node.r}
                    className={
                      hub ? "network-node network-node-hub" : "network-node"
                    }
                  />
                </g>
              );
            })}
          </g>
        ))}
      </svg>
    </div>
  );
}
