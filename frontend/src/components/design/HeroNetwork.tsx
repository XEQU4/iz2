import { Building2Icon, FileTextIcon, UserIcon } from "lucide-react";
import { translate as t, useI18n } from "../../i18n";
import { useEffect, useId, useRef } from "react";
import { useDecorationActive } from "../motion/useDecorationActive";
import "./HeroNetwork.css";

/**
 * Decorative illustration for the Overview hero: a slowly turning sphere of
 * network nodes; three fixed anchor nodes on its face link to aligned cards for
 * companies, people and contracts and connect to whichever nodes pass nearby. It carries no data and is hidden from assistive
 * technology. Positions come from a fixed seed, so every static frame is the
 * same; the loop runs only while motion is allowed and the hero is visible.
 */

// SVG coordinates; the HTML cards use the same box through percentages.
const WIDTH = 560;
const HEIGHT = 430;
const CENTRE = { x: 196, y: 215 };
const RADIUS = 128;
const FOCAL = 620;
const CARD_X = 358;
const CARD_W = 194;
const CARD_H = 58;
const CARD_Y = [96, 215, 334];

type Point = { x: number; y: number; z: number };

const toRadians = (degrees: number) => (degrees * Math.PI) / 180;
const onSphere = (lat: number, lon: number): Point => ({
  x: RADIUS * Math.cos(toRadians(lat)) * Math.sin(toRadians(lon)),
  y: RADIUS * Math.sin(toRadians(lat)),
  z: RADIUS * Math.cos(toRadians(lat)) * Math.cos(toRadians(lon)),
});

// Anchors face the cards: upper right, right and lower right of the sphere.
const ANCHORS: Point[] = [onSphere(34, 52), onSphere(0, 64), onSphere(-34, 52)];

function buildNetwork() {
  const nodes: Point[] = [...ANCHORS];
  const count = 30;
  const golden = Math.PI * (3 - Math.sqrt(5));
  for (let i = 0; i < count; i++) {
    const y = 1 - ((i + 0.5) / count) * 2;
    const ring = Math.sqrt(1 - y * y);
    const point = {
      x: Math.cos(golden * i) * ring * RADIUS,
      y: y * RADIUS,
      z: Math.sin(golden * i) * ring * RADIUS,
    };
    // Keep ordinary nodes clear of the anchors.
    if (
      ANCHORS.every(
        (anchor) =>
          Math.hypot(
            anchor.x - point.x,
            anchor.y - point.y,
            anchor.z - point.z,
          ) >
          RADIUS * 0.34,
      )
    )
      nodes.push(point);
  }
  const edges: [number, number][] = [];
  const seen = new Set<string>();
  nodes.forEach((node, i) => {
    nodes
      .map((other, j) => ({
        j,
        d: Math.hypot(node.x - other.x, node.y - other.y, node.z - other.z),
      }))
      .filter(({ j }) => j !== i)
      .sort((a, b) => a.d - b.d)
      .slice(0, 3)
      .forEach(({ j }) => {
        const key = i < j ? i + "-" + j : j + "-" + i;
        if (!seen.has(key)) {
          seen.add(key);
          edges.push(i < j ? [i, j] : [j, i]);
        }
      });
  });
  return { nodes, edges };
}

const NETWORK = buildNetwork();
// Anchors stay fixed while the sphere turns, so only node-to-node edges are
// fixed; anchor links are drawn to whichever nodes pass close by.
const EDGES = NETWORK.edges.filter(
  ([a, b]) => a >= ANCHORS.length && b >= ANCHORS.length,
);
const OTHERS = NETWORK.nodes.length - ANCHORS.length;
const NEAR = RADIUS * 0.8;
const PULSES_PER_LINK = 2;

function project(point: Point, yaw: number, pitch: number) {
  // Turn around the vertical axis, then tilt toward the viewer.
  const x1 = point.x * Math.cos(yaw) + point.z * Math.sin(yaw);
  const z1 = -point.x * Math.sin(yaw) + point.z * Math.cos(yaw);
  const y2 = point.y * Math.cos(pitch) - z1 * Math.sin(pitch);
  const z2 = point.y * Math.sin(pitch) + z1 * Math.cos(pitch);
  const scale = FOCAL / (FOCAL - z2);
  return {
    x: CENTRE.x + x1 * scale,
    y: CENTRE.y - y2 * scale,
    depth: (z2 / RADIUS + 1) / 2,
    scale,
  };
}

function cubic(a: number, b: number, c: number, d: number, t: number) {
  const u = 1 - t;
  return u * u * u * a + 3 * u * u * t * b + 3 * u * t * t * c + t * t * t * d;
}

const CARDS = [
  { caption: "THE ORGANISATIONS", label: "Companies", icon: Building2Icon },
  { caption: "THE CONNECTIONS", label: "People", icon: UserIcon },
  { caption: "THE CONTEXT", label: "Contracts", icon: FileTextIcon },
];

export function HeroNetwork({
  enabled,
  start = true,
}: {
  enabled: boolean;
  /** False keeps the still frame until the animation's turn. */
  start?: boolean;
}) {
  useI18n();
  const { ref, active } = useDecorationActive<HTMLDivElement>(enabled, start);
  const id = useId().replace(/:/g, "");
  const nodeRefs = useRef<(SVGGElement | null)[]>([]);
  const edgeRefs = useRef<(SVGLineElement | null)[]>([]);
  const nearRefs = useRef<(SVGLineElement | null)[]>([]);
  const linkRefs = useRef<(SVGPathElement | null)[]>([]);
  const pulseRefs = useRef<(SVGCircleElement | null)[]>([]);
  const walkerRef = useRef<SVGCircleElement | null>(null);
  const cardRefs = useRef<(HTMLDivElement | null)[]>([]);
  // Elapsed animation time survives pauses, so motion resumes where it stopped.
  const pausedAt = useRef<number | null>(null);

  useEffect(() => {
    // A pulse walks the network edge by edge; the walk is seeded for repeatability.
    let seed = 7;
    const random = () => {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      return seed / 4294967296;
    };
    const neighbours = NETWORK.nodes.map((_, i) =>
      EDGES.filter(([a, b]) => a === i || b === i).map(([a, b]) =>
        a === i ? b : a,
      ),
    );
    const first = neighbours.findIndex((list) => list.length > 0);
    let walk = { from: first, to: neighbours[first][0], start: 0 };
    let frame: number | null = null;
    let origin: number | null = null;

    const draw = (elapsed: number) => {
      const seconds = elapsed / 1000;
      // One turn every 80 s; the tilt sways a little and the whole figure floats.
      const yaw = toRadians(-18) + (seconds / 80) * Math.PI * 2;
      const pitch =
        toRadians(14) + Math.sin((seconds / 31) * Math.PI * 2) * 0.05;
      const bob = Math.sin((seconds / 9) * Math.PI * 2) * 4;
      const rotated: Point[] = [];
      const points = NETWORK.nodes.map((node, i) => {
        const turn = i < ANCHORS.length ? toRadians(-18) : yaw;
        // Keep the turned 3D position for distance checks to the anchors.
        rotated.push({
          x: node.x * Math.cos(turn) + node.z * Math.sin(turn),
          y: node.y,
          z: -node.x * Math.sin(turn) + node.z * Math.cos(turn),
        });
        const p = project(node, turn, pitch);
        return { ...p, y: p.y + bob };
      });
      // Anchor links fade in and out as nodes turn past them.
      ANCHORS.forEach((_, a) => {
        for (let k = 0; k < OTHERS; k++) {
          const line = nearRefs.current[a * OTHERS + k];
          if (!line) continue;
          const j = ANCHORS.length + k;
          const d = Math.hypot(
            rotated[a].x - rotated[j].x,
            rotated[a].y - rotated[j].y,
            rotated[a].z - rotated[j].z,
          );
          const strength = Math.max(0, 1 - d / NEAR);
          if (strength <= 0) {
            line.style.opacity = "0";
            continue;
          }
          line.setAttribute("x1", points[a].x.toFixed(1));
          line.setAttribute("y1", points[a].y.toFixed(1));
          line.setAttribute("x2", points[j].x.toFixed(1));
          line.setAttribute("y2", points[j].y.toFixed(1));
          line.style.opacity = (
            strength ** 1.5 *
            (0.2 + points[j].depth * 0.6)
          ).toFixed(3);
        }
      });
      EDGES.forEach(([a, b], i) => {
        const line = edgeRefs.current[i];
        if (!line) return;
        const depth = (points[a].depth + points[b].depth) / 2;
        line.setAttribute("x1", points[a].x.toFixed(1));
        line.setAttribute("y1", points[a].y.toFixed(1));
        line.setAttribute("x2", points[b].x.toFixed(1));
        line.setAttribute("y2", points[b].y.toFixed(1));
        line.style.opacity = (0.08 + depth * 0.42).toFixed(3);
      });
      points.forEach((point, i) => {
        const node = nodeRefs.current[i];
        if (!node) return;
        const anchor = i < ANCHORS.length;
        const size = (anchor ? 1 : 0.55 + point.depth * 0.6) * point.scale;
        node.setAttribute(
          "transform",
          `translate(${point.x.toFixed(1)} ${point.y.toFixed(1)}) scale(${size.toFixed(3)})`,
        );
        node.style.opacity = anchor
          ? "1"
          : (0.25 + point.depth * 0.75).toFixed(3);
      });
      // Links from each anchor node to its card, with a pulse travelling along.
      ANCHORS.forEach((_, i) => {
        const start = points[i];
        const endX = CARD_X;
        const endY = CARD_Y[i] + Math.sin((seconds / 7 + i) * Math.PI) * 2;
        const c1x = start.x + 56;
        const c2x = endX - 64;
        const path = linkRefs.current[i];
        path?.setAttribute(
          "d",
          `M${start.x.toFixed(1)} ${start.y.toFixed(1)} C${c1x.toFixed(1)} ${start.y.toFixed(1)} ${c2x.toFixed(1)} ${endY.toFixed(1)} ${endX} ${endY.toFixed(1)}`,
        );
        let arrival = 0;
        for (let p = 0; p < PULSES_PER_LINK; p++) {
          const phase = (seconds / 2.6 + i / 3 + p / PULSES_PER_LINK) % 1;
          const pulse = pulseRefs.current[i * PULSES_PER_LINK + p];
          if (pulse) {
            pulse.setAttribute(
              "cx",
              cubic(start.x, c1x, c2x, endX, phase).toFixed(1),
            );
            pulse.setAttribute(
              "cy",
              cubic(start.y, start.y, endY, endY, phase).toFixed(1),
            );
            pulse.style.opacity = Math.sin(phase * Math.PI).toFixed(3);
          }
          arrival = Math.max(arrival, 1 - Math.abs(phase - 0.97) * 6);
        }
        const card = cardRefs.current[i];
        if (card) {
          card.style.transform = `translateY(calc(-50% + ${(endY - CARD_Y[i]).toFixed(2)}px))`;
          // The card's dot brightens as a pulse arrives.
          card.style.setProperty(
            "--hero-arrival",
            Math.max(0, arrival).toFixed(3),
          );
        }
      });
      // Advance the walking pulse; 1.1 s per edge.
      let progress = (seconds - walk.start) / 1.1;
      if (progress >= 1) {
        const options = neighbours[walk.to].filter((n) => n !== walk.from);
        walk = {
          from: walk.to,
          to: options[Math.floor(random() * options.length)] ?? walk.from,
          start: seconds,
        };
        progress = 0;
      }
      const walker = walkerRef.current;
      if (walker) {
        const a = points[walk.from];
        const b = points[walk.to];
        walker.setAttribute("cx", (a.x + (b.x - a.x) * progress).toFixed(1));
        walker.setAttribute("cy", (a.y + (b.y - a.y) * progress).toFixed(1));
        walker.style.opacity = (
          (0.35 + ((a.depth + b.depth) / 2) * 0.65) *
          Math.sin(Math.min(progress, 1) * Math.PI) ** 0.4
        ).toFixed(3);
      }
    };

    const tick = (time: number) => {
      if (origin === null) origin = time - (pausedAt.current ?? 0);
      pausedAt.current = time - origin;
      draw(pausedAt.current);
      frame = requestAnimationFrame(tick);
    };
    if (active) frame = requestAnimationFrame(tick);
    else draw(pausedAt.current ?? 0);
    return () => {
      if (frame !== null) cancelAnimationFrame(frame);
    };
  }, [active]);

  return (
    <div
      ref={ref}
      className="hero-network"
      data-active={active}
      aria-hidden="true"
    >
      <svg
        className="hero-network__art"
        viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
        fill="none"
        focusable="false"
      >
        <defs>
          <radialGradient id={id + "-node"} cx="35%" cy="30%" r="75%">
            <stop stopColor="#f6f6f3" />
            <stop offset=".45" stopColor="#9da2a8" />
            <stop offset="1" stopColor="#2b2e33" />
          </radialGradient>
          <radialGradient id={id + "-anchor"} cx="35%" cy="30%" r="75%">
            <stop stopColor="#ffffff" />
            <stop offset=".5" stopColor="#c4c8cd" />
            <stop offset="1" stopColor="#4a4e55" />
          </radialGradient>
          <radialGradient id={id + "-globe"} cx="62%" cy="34%" r="70%">
            <stop stopColor="#d9dce0" stopOpacity=".1" />
            <stop offset=".6" stopColor="#8e939a" stopOpacity=".04" />
            <stop offset="1" stopColor="#000" stopOpacity=".25" />
          </radialGradient>
          <radialGradient id={id + "-glow"}>
            <stop stopColor="#ffffff" stopOpacity=".55" />
            <stop offset="1" stopColor="#ffffff" stopOpacity="0" />
          </radialGradient>
        </defs>
        <circle
          className="hero-network__globe"
          cx={CENTRE.x}
          cy={CENTRE.y}
          r={RADIUS + 6}
          fill={`url(#${id}-globe)`}
        />
        <ellipse
          className="hero-network__orbit"
          cx={CENTRE.x}
          cy={CENTRE.y}
          rx={RADIUS + 34}
          ry={(RADIUS + 34) * 0.32}
          transform={`rotate(-14 ${CENTRE.x} ${CENTRE.y})`}
        />
        <g className="hero-network__near">
          {Array.from({ length: ANCHORS.length * OTHERS }, (_, i) => (
            <line
              key={i}
              ref={(node) => {
                nearRefs.current[i] = node;
              }}
            />
          ))}
        </g>
        <g className="hero-network__edges">
          {EDGES.map((_, i) => (
            <line
              key={i}
              ref={(node) => {
                edgeRefs.current[i] = node;
              }}
            />
          ))}
        </g>
        <g className="hero-network__links">
          {ANCHORS.map((_, i) => (
            <path
              key={i}
              ref={(node) => {
                linkRefs.current[i] = node;
              }}
            />
          ))}
        </g>
        <g className="hero-network__nodes">
          {NETWORK.nodes.map((_, i) => (
            <g
              key={i}
              ref={(node) => {
                nodeRefs.current[i] = node;
              }}
              className={i < ANCHORS.length ? "is-anchor" : undefined}
            >
              {i < ANCHORS.length && (
                <>
                  <circle r="16" fill={`url(#${id}-glow)`} />
                  <circle className="hero-network__ring" r="10.5" />
                </>
              )}
              <circle
                r={i < ANCHORS.length ? 6.5 : 4}
                fill={`url(#${id}-${i < ANCHORS.length ? "anchor" : "node"})`}
              />
            </g>
          ))}
        </g>
        <circle
          className="hero-network__pulse"
          r="2.6"
          ref={walkerRef}
          fill="#ffffff"
        />
        {Array.from({ length: ANCHORS.length * PULSES_PER_LINK }, (_, i) => (
          <circle
            key={i}
            className="hero-network__pulse"
            r="2.6"
            fill="#ffffff"
            ref={(node) => {
              pulseRefs.current[i] = node;
            }}
          />
        ))}
      </svg>
      {CARDS.map(({ caption, label, icon: Icon }, i) => (
        <div
          key={label}
          className="hero-network__card"
          ref={(node) => {
            cardRefs.current[i] = node;
          }}
          style={{
            left: (CARD_X / WIDTH) * 100 + "%",
            top: (CARD_Y[i] / HEIGHT) * 100 + "%",
            width: (CARD_W / WIDTH) * 100 + "%",
            minHeight: (CARD_H / HEIGHT) * 100 + "%",
          }}
        >
          <span className="hero-network__icon">
            <Icon />
          </span>
          <span className="hero-network__text">
            <small>{t(caption)}</small>
            <strong>{t(label)}</strong>
          </span>
          <i className="hero-network__dot" />
        </div>
      ))}
    </div>
  );
}
