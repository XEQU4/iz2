// React Bits Particles, Copyright (c) 2026 David Haz. MIT + Commons Clause.
// Source, license and IZ2 adaptations: frontend/licenses/particles-sources.txt.
import { Camera, Geometry, Mesh, Program, Renderer } from "ogl";
import { useEffect, useMemo, useRef, useState } from "react";
import { useDecorationActive } from "../motion/useDecorationActive";
import { useMotionPreferences } from "../MotionPreferences";
import { StarCanvas, type StarPoint } from "./StarCanvas";
import {
  mountCosmicScene,
  type CosmicScene,
} from "../../../../static/js/cosmic-scene.js";
import "./Particles.css";

const defaultColors = ["#eeeeea", "#cececa", "#a5a5a2"];
const vertex = /* glsl */ `
  precision highp float;
  attribute vec3 position;
  attribute vec4 random;
  attribute vec3 color;
  uniform mat4 modelMatrix;
  uniform mat4 viewMatrix;
  uniform mat4 projectionMatrix;
  uniform vec2 uBounds;
  uniform float uTime;
  uniform float uDepth;
  uniform float uDistance;
  uniform float uBaseSize;
  uniform float uSizeRandomness;
  uniform float uDpr;
  uniform vec2 uParallax;
  uniform float uScroll;
  varying vec4 vRandom;
  varying vec3 vColor;
  varying float vTier;
  void main() {
    vRandom = random;
    vColor = color;
    // Three layers: many tiny crisp far stars, fewer mid stars, a few bright ones.
    float nearness = random.w;
    float tier = nearness < 0.75 ? 0.0 : (nearness < 0.95 ? 1.0 : 2.0);
    vTier = tier;
    // Nearer layers move more with the pointer and the page scroll (parallax).
    float depth = 0.2 + 0.8 * nearness;
    vec2 p = position.xy;
    p.y = mod(p.y + uScroll * depth * 0.22 + 1.0, 2.0) - 1.0;
    p += uParallax * depth * 0.03;
    float z = position.z * uDepth;
    float perspectiveScale = (uDistance - z) / uDistance;
    vec3 pos = vec3(p * uBounds * perspectiveScale, z);
    // Stars stay fixed in the sky; only parallax moves them.
    vec4 mPos = modelMatrix * vec4(pos, 1.0);
    vec4 mvPos = viewMatrix * mPos;
    float spread = uSizeRandomness * random.x;
    float size = tier < 0.5 ? 1.0 + 0.6 * spread : (tier < 1.5 ? 1.6 + 0.6 * spread : 2.2 + 0.7 * spread);
    // Bright stars get a little room for a faint glow around a crisp core.
    gl_PointSize = size * (tier > 1.5 ? 2.6 : 1.0) * (uBaseSize / 70.0) * uDpr;
    gl_Position = projectionMatrix * mvPos;
  }
`;
const fragment = /* glsl */ `
  precision highp float;
  uniform float uTwinkleTime;
  uniform float uAlphaParticles;
  varying vec4 vRandom;
  varying vec3 vColor;
  varying float vTier;
  void main() {
    float d = length(gl_PointCoord.xy - vec2(0.5));
    if (d > 0.5) discard;
    // Crisp points: only the outermost rim is antialiased.
    float circle = uAlphaParticles > 0.5 ? 1.0 - smoothstep(0.4, 0.5, d) : 1.0;
    if (vTier > 1.5) {
      float core = 1.0 - smoothstep(0.14, 0.2, d);
      float glow = exp(-d * 12.0) * 0.35;
      circle = max(core, glow);
    }
    float period = 4.0 + vRandom.z * 6.0;
    float wave = 0.5 + 0.5 * sin(uTwinkleTime * 6.283185 / period + vRandom.y * 6.283185);
    // Only bright stars (and a few mid ones) twinkle, and gently.
    float twinkle = vTier > 1.5 || (vTier > 0.5 && vRandom.x < 0.2) ? 0.7 + 0.3 * wave : 1.0;
    float brightness = vTier < 0.5 ? 0.42 + vRandom.y * 0.3 : (vTier < 1.5 ? 0.72 + vRandom.y * 0.2 : 1.0);
    gl_FragColor = vec4(vColor, circle * brightness * twinkle);
  }
`;

interface ParticlesProps {
  enabled?: boolean;
  /** false draws the same star field with the DOM layer instead of WebGL. */
  webgl?: boolean;
  particleCount?: number;
  particleColors?: readonly string[];
  particleSpread?: number;
  speed?: number;
  particleBaseSize?: number;
  sizeRandomness?: number;
  cameraDistance?: number;
  alphaParticles?: boolean;
  disableRotation?: boolean;
  moveParticlesOnHover?: boolean;
  particleHoverFactor?: number;
  pixelRatio?: number;
  className?: string;
}

interface ParticlePoint {
  x: number;
  y: number;
  z: number;
  random: number[];
  color: string;
}
interface Runtime {
  start: () => void;
  stop: () => void;
}

const bounded = (value: number, min: number, max: number, fallback: number) =>
  Number.isFinite(value) ? Math.min(Math.max(value, min), max) : fallback;

function createPoints(count: number, palette: string[]): ParticlePoint[] {
  let seed = 160640020;
  const random = () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  const columns = Math.ceil(Math.sqrt(count));
  const rows = Math.ceil(count / columns);
  return Array.from({ length: count }, (_, index) => ({
    x: ((((index % columns) + 0.15 + random() * 0.7) / columns) * 2 - 1) * 0.96,
    y:
      (((Math.floor(index / columns) + 0.15 + random() * 0.7) / rows) * 2 - 1) *
      0.96,
    z: random() * 2 - 1,
    random: [random(), random(), random(), random()],
    color: palette[Math.floor(random() * palette.length)],
  }));
}

function hexToRgb(value: string) {
  let hex = value.slice(1);
  if (hex.length === 3) hex = [...hex].map((part) => part + part).join("");
  const integer = Number.parseInt(hex, 16);
  return [
    ((integer >> 16) & 255) / 255,
    ((integer >> 8) & 255) / 255,
    (integer & 255) / 255,
  ];
}

const fallbackSize = (point: ParticlePoint) =>
  (point.random[3] < 0.75 ? 1 : point.random[3] < 0.95 ? 1.6 : 2.2) +
  point.random[0] * 0.6;

export function Particles({
  enabled = true,
  webgl = true,
  particleCount = 400,
  particleColors,
  particleSpread = 10,
  speed = 0.14,
  particleBaseSize = 70,
  sizeRandomness = 0.85,
  cameraDistance = 20,
  alphaParticles = true,
  disableRotation = true,
  moveParticlesOnHover = true,
  particleHoverFactor = 0.12,
  pixelRatio = 1.25,
  className = "",
}: ParticlesProps) {
  const count = Math.round(bounded(particleCount, 120, 480, 400));
  const paletteKey =
    (
      particleColors?.filter((color) =>
        /^#[0-9a-f]{3}(?:[0-9a-f]{3})?$/i.test(color),
      ) ?? []
    ).join(",") || defaultColors.join(",");
  const points = useMemo(
    () =>
      createPoints(count, paletteKey.split(",")).sort(
        (a, b) => a.random[0] - b.random[0],
      ),
    [count, paletteKey],
  );
  const { ref, active } = useDecorationActive<HTMLDivElement>(enabled);
  const { enabled: motion } = useMotionPreferences();
  const stars = useMemo<StarPoint[]>(
    () =>
      points.map((point) => ({
        x: point.x,
        y: point.y,
        // The same three depth layers as the WebGL stars.
        size: fallbackSize(point),
        color: point.color,
        opacity: 0.64 + point.random[3] * 0.3,
        period: 3 + point.random[2] * 4,
        offset: point.random[1] * 7,
      })),
    [points],
  );
  const cosmicHost = useRef<HTMLDivElement>(null);
  const cosmic = useRef<CosmicScene | null>(null);
  const runtime = useRef<Runtime | null>(null);
  const activeRef = useRef(false);
  const [mode, setMode] = useState<"pending" | "webgl" | "fallback">(
    webgl ? "pending" : "fallback",
  );

  useEffect(() => {
    if (!cosmicHost.current) return;
    const scene = mountCosmicScene(cosmicHost.current);
    cosmic.current = scene;
    return () => {
      scene.destroy();
      cosmic.current = null;
    };
  }, []);

  useEffect(() => {
    cosmic.current?.setActive(active);
  }, [active]);

  useEffect(() => {
    const container = ref.current;
    if (!container || !webgl) return;
    const canvas = document.createElement("canvas");
    canvas.setAttribute("aria-hidden", "true");
    const contextOptions: WebGLContextAttributes = {
      alpha: true,
      depth: false,
      stencil: false,
      antialias: false,
      premultipliedAlpha: false,
      preserveDrawingBuffer: false,
      powerPreference: "low-power",
    };
    let renderer: Renderer | undefined;
    let ownedContext: WebGLRenderingContext | WebGL2RenderingContext | null =
      null;
    let geometry: Geometry | undefined;
    let program: Program | undefined;
    let frame: number | null = null;
    let disposed = false;
    let elapsed = 0;
    let twinkleElapsed = 0;
    let previousTime: number | null = null;
    let previousRender: number | null = null;
    const pointer = { x: 0, y: 0 };
    const stop = () => {
      if (frame !== null) cancelAnimationFrame(frame);
      frame = null;
      previousTime = null;
      previousRender = null;
    };
    const pointerMove = (event: PointerEvent) => {
      if (!activeRef.current || event.pointerType === "touch") return;
      pointer.x = (event.clientX / Math.max(window.innerWidth, 1)) * 2 - 1;
      pointer.y = 1 - (event.clientY / Math.max(window.innerHeight, 1)) * 2;
    };
    const pointerLeave = (event: PointerEvent) => {
      if (event.relatedTarget !== null) return;
      pointer.x = 0;
      pointer.y = 0;
    };
    let resize = () => {};
    const dispose = () => {
      if (disposed) return;
      disposed = true;
      stop();
      window.removeEventListener("resize", resize);
      window.removeEventListener("pointermove", pointerMove);
      window.removeEventListener("pointerout", pointerLeave);
      canvas.removeEventListener("webglcontextlost", contextLost);
      runtime.current = null;
      try {
        geometry?.remove();
      } catch {
        /* Context may already be lost. */
      }
      try {
        program?.remove();
      } catch {
        /* Context may already be lost. */
      }
      try {
        (renderer?.gl ?? ownedContext)
          ?.getExtension("WEBGL_lose_context")
          ?.loseContext();
      } catch {
        /* Optional extension. */
      }
      canvas.remove();
    };
    const contextLost = (event: Event) => {
      event.preventDefault();
      dispose();
      setMode("fallback");
    };
    const fail = () => {
      dispose();
      setMode("fallback");
    };

    try {
      const webgl2 = canvas.getContext("webgl2", contextOptions);
      const context = webgl2 || canvas.getContext("webgl", contextOptions);
      ownedContext = context;
      if (!context) {
        fail();
        return dispose;
      }
      const dpr = Math.min(
        bounded(pixelRatio, 0.5, 1.5, 1.25),
        window.devicePixelRatio || 1,
      );
      renderer = new Renderer({
        canvas,
        dpr,
        depth: false,
        alpha: true,
        antialias: false,
        powerPreference: "low-power",
        webgl: webgl2 ? 2 : 1,
      });
      const gl = renderer.gl;
      gl.clearColor(0, 0, 0, 0);
      const distance = bounded(cameraDistance, 12, 40, 20);
      const camera = new Camera(gl, { fov: 42 });
      camera.position.set(0, 0, distance);
      const positions = new Float32Array(count * 3);
      const randoms = new Float32Array(count * 4);
      const colors = new Float32Array(count * 3);
      points.forEach((point, index) => {
        positions.set([point.x, point.y, point.z], index * 3);
        randoms.set(point.random, index * 4);
        colors.set(hexToRgb(point.color), index * 3);
      });
      geometry = new Geometry(gl, {
        position: { size: 3, data: positions },
        random: { size: 4, data: randoms },
        color: { size: 3, data: colors },
      });
      program = new Program(gl, {
        vertex,
        fragment,
        uniforms: {
          uTime: { value: 0 },
          uTwinkleTime: { value: 0 },
          uBounds: { value: [1, 1] },
          uDepth: { value: bounded(particleSpread, 2, 16, 10) * 0.35 },
          uDistance: { value: distance },
          uBaseSize: { value: bounded(particleBaseSize, 24, 90, 70) },
          uSizeRandomness: { value: bounded(sizeRandomness, 0, 1, 0.85) },
          uAlphaParticles: { value: alphaParticles ? 1 : 0 },
          uDpr: { value: dpr },
          uParallax: { value: [0, 0] },
          uScroll: { value: 0 },
        },
        transparent: true,
        depthTest: false,
      });
      const particles = new Mesh(gl, { mode: gl.POINTS, geometry, program });
      const draw = () => {
        if (disposed) return;
        renderer!.render({ scene: particles, camera });
      };
      resize = () => {
        if (disposed) return;
        try {
          const width = Math.max(container.clientWidth || window.innerWidth, 1);
          const height = Math.max(
            container.clientHeight || window.innerHeight,
            1,
          );
          renderer!.dpr = Math.min(
            bounded(pixelRatio, 0.5, 1.5, 1.25),
            window.devicePixelRatio || 1,
          );
          geometry!.setDrawRange(
            0,
            width < 768 ? Math.ceil(count * 0.55) : count,
          );
          renderer!.setSize(width, height);
          camera.perspective({ aspect: width / height });
          const halfHeight = Math.tan((21 * Math.PI) / 180) * distance;
          program!.uniforms.uBounds.value = [
            (halfHeight * width) / height,
            halfHeight,
          ];
          program!.uniforms.uDpr.value = renderer!.dpr;
          if (!document.hidden) draw();
        } catch {
          fail();
        }
      };
      const parallax = { x: 0, y: 0, scroll: window.scrollY / innerHeight };
      const update = (time: number) => {
        frame = null;
        if (disposed || !activeRef.current) return;
        // Parallax eases toward the pointer and scroll; while it moves, draw every
        // frame for smoothness, otherwise at 30 frames per second.
        const hover = moveParticlesOnHover
          ? bounded(particleHoverFactor, 0, 0.4, 0.12) / 0.12
          : 0;
        const targetX = -pointer.x * hover;
        const targetY = -pointer.y * hover;
        const targetScroll = window.scrollY / Math.max(window.innerHeight, 1);
        const moving =
          Math.abs(targetX - parallax.x) +
            Math.abs(targetY - parallax.y) +
            Math.abs(targetScroll - parallax.scroll) >
          0.002;
        if (
          moving ||
          previousRender === null ||
          time - previousRender >= 1000 / 30
        ) {
          parallax.x += (targetX - parallax.x) * 0.06;
          parallax.y += (targetY - parallax.y) * 0.06;
          parallax.scroll += (targetScroll - parallax.scroll) * 0.18;
          program!.uniforms.uParallax.value = [parallax.x, parallax.y];
          program!.uniforms.uScroll.value = parallax.scroll;
          const delta =
            previousTime === null ? 0 : Math.min(time - previousTime, 100);
          previousTime = time;
          previousRender = time;
          elapsed += delta * bounded(speed, 0, 0.4, 0.14);
          twinkleElapsed += delta;
          program!.uniforms.uTime.value = elapsed * 0.001;
          program!.uniforms.uTwinkleTime.value = twinkleElapsed * 0.001;
          if (!disableRotation) {
            particles.rotation.x = Math.sin(elapsed * 0.0002) * 0.006;
            particles.rotation.y = Math.cos(elapsed * 0.00015) * 0.006;
            particles.rotation.z = Math.sin(elapsed * 0.0001) * 0.012;
          }
          try {
            draw();
          } catch {
            fail();
            return;
          }
        }
        frame = requestAnimationFrame(update);
      };
      runtime.current = {
        start: () => {
          if (!disposed && frame === null)
            frame = requestAnimationFrame(update);
        },
        stop,
      };
      canvas.addEventListener("webglcontextlost", contextLost);
      window.addEventListener("resize", resize, { passive: true });
      if (moveParticlesOnHover) {
        window.addEventListener("pointermove", pointerMove, { passive: true });
        window.addEventListener("pointerout", pointerLeave, { passive: true });
      }
      // Behind the moon and the rest of the sky decoration.
      container.insertBefore(canvas, container.firstChild);
      resize();
      if (!disposed) {
        setMode("webgl");
        if (activeRef.current) runtime.current?.start();
      }
    } catch {
      fail();
    }
    return dispose;
  }, [
    points,
    count,
    particleSpread,
    speed,
    particleBaseSize,
    sizeRandomness,
    cameraDistance,
    alphaParticles,
    disableRotation,
    moveParticlesOnHover,
    particleHoverFactor,
    pixelRatio,
    ref,
    webgl,
  ]);

  useEffect(() => {
    activeRef.current = active;
    if (active) runtime.current?.start();
    else runtime.current?.stop();
  }, [active, mode]);

  return (
    <div
      className={`iz2-particles ${className}`}
      ref={ref}
      aria-hidden="true"
      data-mode={mode}
      data-active={active}
    >
      {/* DOM stars only when WebGL is unavailable: with WebGL they are hidden
          anyway, and rendering 400 of them blocked the main thread on mount. */}
      {/* Without WebGL (phones, weak devices) the same field is drawn on one
          canvas; 400 DOM stars blocked the main thread on mount, and their
          CSS twinkles restyled the page every frame. */}
      {mode === "fallback" && (
        <StarCanvas stars={stars} active={active} still={!motion} />
      )}
      <div className="iz2-cosmic-host" ref={cosmicHost} />
    </div>
  );
}

export default Particles;
