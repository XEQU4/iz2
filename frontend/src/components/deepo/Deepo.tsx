import { useEffect, useRef } from "react";
import { translate as t, useI18n } from "../../i18n";
import { useAppearance } from "../../lib/appearance";
import { useMotionPreferences } from "../MotionPreferences";
import { activity, isIdle, watchActivity } from "./activity";
import "./Deepo.css";

export type DeepoAct =
  | "auto"
  | "wave"
  | "left"
  | "upleft"
  | "upright"
  | "right"
  | "hat"
  | "shrug"
  | "search"
  | "found"
  | "sleep";

const POINTING: readonly string[] = ["left", "right", "upleft", "upright"];

/** Everything that moves; each value follows its goal on a spring. */
interface Pose {
  eyeX: number;
  eyeY: number;
  tilt: number;
  y: number;
  leftX: number;
  leftY: number;
  rightX: number;
  rightY: number;
  hatY: number;
  hatTurn: number;
  open: number;
  leftFinger: number;
  rightFinger: number;
  snore: number;
  round: number;
}

interface Pointer {
  x: number;
  y: number;
  over: boolean;
}

/** What Deepo wants to look like at time `now` (seconds). */
class Mind {
  private act = "";
  private actAt = 0;
  jumpedAt = -9;
  constructor(private readonly born: number) {}

  goal(now: number, wanted: DeepoAct, pointer: Pointer | null): Pose {
    const age = now - this.born;
    const idle = wanted !== "search" && isIdle(now);
    let act: DeepoAct | "rest" = idle ? "sleep" : wanted;
    if (act === "auto") {
      const cycle = age % 15;
      if (cycle < 3) act = "wave";
      else if (cycle > 6 && cycle < 8) act = "hat";
      else if (cycle > 11 && cycle < 12.6) act = "shrug";
      else act = "rest";
    }
    const over = Boolean(pointer?.over);
    const asleep = act === "sleep" && (idle || !over);
    if (act === "sleep" && !asleep) act = "wave";
    else if (!asleep && over && act !== "search") act = "hat";
    if (act !== this.act) {
      this.act = act;
      this.actAt = now;
    }

    const breath = Math.sin(now * 2);
    const pose: Pose = {
      eyeX: 0,
      eyeY: 0,
      tilt: breath * 0.8,
      y: breath * 1.2,
      leftX: 56,
      leftY: 226 + breath * 2,
      rightX: 184,
      rightY: 226 - breath * 2,
      hatY: 0,
      hatTurn: 0,
      open: 1,
      leftFinger: 0,
      rightFinger: 0,
      snore: 0,
      round: 0,
    };
    switch (act) {
      case "rest": {
        const roam = Math.sin(now * 0.7);
        pose.eyeX = Math.abs(roam) > 0.5 ? Math.sign(roam) * 11 : 0;
        break;
      }
      case "wave":
        pose.rightX = 236 + Math.sin(now * 11) * 13;
        pose.rightY = 128 + Math.abs(Math.sin(now * 11)) * 5;
        pose.tilt = 5;
        pose.eyeX = 5;
        break;
      case "hat":
        pose.rightX = 208;
        pose.rightY = 48;
        pose.hatY = -17;
        pose.hatTurn = 9;
        pose.tilt = -4;
        break;
      case "shrug":
        pose.leftX = 14;
        pose.leftY = pose.rightY = 180;
        pose.rightX = 226;
        pose.tilt = 8;
        pose.eyeY = -7;
        pose.y = -3;
        break;
      case "left":
      case "upleft":
        pose.leftX = act === "left" ? -6 : 4;
        pose.leftY = act === "left" ? 172 : 112;
        pose.leftFinger = 1;
        pose.eyeX = -14;
        pose.eyeY = act === "left" ? 0 : -8;
        pose.tilt = -5;
        break;
      case "right":
      case "upright":
        pose.rightX = act === "right" ? 246 : 236;
        pose.rightY = act === "right" ? 172 : 112;
        pose.rightFinger = 1;
        pose.eyeX = 14;
        pose.eyeY = act === "right" ? 0 : -8;
        pose.tilt = 5;
        break;
      case "found":
        pose.round = 1;
        pose.leftX = 8;
        pose.rightX = 232;
        pose.leftY = pose.rightY = 122 + Math.sin(now * 7) * 6;
        pose.hatY = -13;
        pose.y = -Math.abs(Math.sin(now * 3.5)) * 7;
        break;
      case "search": {
        const sweep = Math.sin(now * 1.6);
        pose.rightX = 222 + sweep * 12;
        pose.rightY = 196 + Math.cos(now * 1.6) * 6;
        pose.eyeX = 12 + sweep * 4;
        pose.eyeY = 5;
        pose.tilt = 4 + sweep * 2;
        break;
      }
    }
    // A short round-eyed "O!" on each new thing he points at.
    const pointing = POINTING.includes(act);
    if (pointing && now - this.actAt < 0.9) pose.round = 1;
    if (pointer && !pointing) {
      pose.eyeX = pointer.x * 15;
      pose.eyeY = pointer.y * 9;
      pose.tilt += pointer.x * 4;
    }
    if (asleep) {
      const slow = Math.sin(now * 1.3) * 1.5;
      pose.open = 0.13;
      pose.eyeX = 0;
      pose.eyeY = 10;
      pose.tilt = 6 + slow;
      pose.y = slow + 1;
      pose.hatY = 5;
      pose.hatTurn = 4;
      pose.snore = 1;
    } else if ((age + 2) % 4.3 < 0.13) pose.open = 0.08; // A blink.
    const awake = now - activity.wokeAt;
    if (awake < 0.45) {
      pose.y = -Math.sin((awake / 0.45) * Math.PI) * 16;
      pose.hatY = -20;
      pose.leftX = 16;
      pose.rightX = 224;
      pose.leftY = pose.rightY = 176;
    }
    const jump = now - this.jumpedAt;
    if (jump < 0.62) {
      pose.y = -Math.sin((jump / 0.62) * Math.PI) * 40;
      pose.leftX = 0;
      pose.rightX = 240;
      pose.leftY = pose.rightY = 104;
      pose.hatY = -24;
      pose.hatTurn = 0;
      pose.round = 1;
    }
    return pose;
  }
}

/** The drawing covers more than the box, so a raised hat or hand is not cut. */
const FIELD = { x: -70, y: -70, width: 380, height: 345 };
/** Pixels drawn per screen pixel, and the largest canvas worth drawing. */
const OVERSAMPLE = 2;
const MAX_WIDTH = 1400;
const SCREEN = "#14171a";
const EYE = "#f7f9f5";
const COLOURS = {
  body: "--deepo-body",
  edge: "--deepo-edge",
  cloth: "--c-mascot",
  ring: "--c-mascot-ring",
} as const;

/**
 * Draws poses on a canvas. SVG was tried first, but Firefox on Windows left
 * stairs on every slowly turning edge. Here the picture is drawn by the
 * processor (willReadFrequently) at twice the size and scaled down, so the
 * edges are smooth whatever the graphics card does.
 */
class Puppet {
  private readonly springs: Partial<
    Record<keyof Pose, { value: number; speed: number }>
  > = {};
  private readonly paint: CanvasRenderingContext2D | null;
  private readonly colours = {} as Record<keyof typeof COLOURS, string>;
  private last = 0;
  private frames = 0;
  searching = false;

  constructor(private readonly canvas: HTMLCanvasElement) {
    this.paint = canvas.getContext("2d", { willReadFrequently: true });
    this.recolour();
  }

  /** Forget the previous frame's time after a pause, so nothing leaps. */
  rest() {
    this.last = 0;
  }

  recolour() {
    const style = getComputedStyle(this.canvas);
    for (const key of Object.keys(COLOURS) as (keyof typeof COLOURS)[])
      this.colours[key] = style.getPropertyValue(COLOURS[key]).trim() || "#888";
  }

  draw(now: number, goal: Pose, snap: boolean) {
    const step = Math.min(0.05, this.last ? now - this.last : 0.016);
    this.last = now;
    const pose = {} as Pose;
    for (const key of Object.keys(goal) as (keyof Pose)[]) {
      const spring = (this.springs[key] ??= { value: goal[key], speed: 0 });
      if (snap) {
        spring.value = goal[key];
        spring.speed = 0;
      } else {
        const stiffness = key === "open" ? 1400 : 190;
        const damping = key === "open" ? 70 : 17;
        spring.speed +=
          (((goal[key] - spring.value) * stiffness - spring.speed * damping) *
            step) /
          (1 + damping * step * 0.5);
        spring.value += spring.speed * step;
      }
      pose[key] = spring.value;
    }
    // The palette may change while he moves.
    if (++this.frames % 20 === 0) this.recolour();
    this.render(pose, now, snap);
  }

  private render(pose: Pose, now: number, still: boolean) {
    const { paint, canvas, colours } = this;
    const { clientWidth } = canvas;
    if (!paint || !clientWidth) return;
    const width = Math.min(
      MAX_WIDTH,
      Math.round(clientWidth * (window.devicePixelRatio || 1) * OVERSAMPLE),
    );
    const scale = width / FIELD.width;
    const height = Math.round(FIELD.height * scale);
    if (canvas.width !== width || canvas.height !== height) {
      canvas.width = width;
      canvas.height = height;
    }
    paint.setTransform(1, 0, 0, 1, 0, 0);
    paint.clearRect(0, 0, width, height);
    paint.setTransform(scale, 0, 0, scale, -FIELD.x * scale, -FIELD.y * scale);
    paint.lineCap = paint.lineJoin = "round";

    paint.globalAlpha = Math.max(0, 0.18 + Math.min(0, pose.y) * 0.003);
    paint.fillStyle = colours.body;
    this.oval(120, 267, 46, 3);
    paint.globalAlpha = 1;
    paint.translate(0, pose.y - 1.5);

    this.box(86, 226, 25, 42, 11);
    this.box(129, 226, 25, 42, 11);
    this.box(84, 180, 72, 68, 18);
    paint.save();
    paint.translate(120, 184);
    paint.transform(
      1,
      0,
      Math.tan((-pose.tilt * 1.1 * Math.PI) / 180),
      1,
      0,
      0,
    );
    paint.translate(-120, -184);
    paint.fillStyle = colours.cloth;
    paint.fill(shape("M88 184H120L104 246Q74 252 50 240Q72 218 88 184Z"));
    paint.fill(shape("M152 184H120L136 246Q166 252 190 240Q168 218 152 184Z"));
    paint.restore();
    this.arm(-1, 90, pose.leftX, pose.leftY);
    this.arm(1, 150, pose.rightX, pose.rightY);
    this.head(pose);
    this.hand(-1, pose.leftX, pose.leftY, pose.leftFinger);
    this.hand(1, pose.rightX, pose.rightY, pose.rightFinger);
    if (pose.snore > 0.01) this.snore(now, still, Math.min(1, pose.snore));
  }

  private box(x: number, y: number, w: number, h: number, r: number) {
    this.paint!.beginPath();
    this.paint!.roundRect(x, y, w, h, r);
    this.paint!.fill();
  }

  private oval(x: number, y: number, rx: number, ry: number) {
    this.paint!.beginPath();
    this.paint!.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2);
    this.paint!.fill();
  }

  private turn(degrees: number, x: number, y: number) {
    this.paint!.translate(x, y);
    this.paint!.rotate((degrees * Math.PI) / 180);
    this.paint!.translate(-x, -y);
  }

  private head(pose: Pose) {
    const paint = this.paint!;
    const { body, cloth, ring } = this.colours;
    paint.save();
    this.turn(pose.tilt, 120, 190);
    paint.fillStyle = body;
    this.box(34, 66, 172, 124, 38);
    paint.fillStyle = SCREEN;
    this.box(45, 77, 150, 102, 28);

    paint.save();
    paint.translate(pose.eyeX, pose.eyeY);
    const open = Math.max(0.08, pose.open);
    const round = Math.min(1.1, Math.max(0, pose.round)) * Math.min(1, open);
    const height = Math.max(7, 46 * open - 6 * round);
    const width = 17 + (1 - Math.min(1, open)) * 9 + 15 * round;
    for (const x of [90.5, 149.5]) {
      paint.fillStyle = EYE;
      const corner = Math.min(width, height) / 2;
      this.box(x - width / 2, 129 - height / 2, width, height, corner);
      if (round <= 0.05) continue;
      paint.fillStyle = SCREEN;
      this.oval(x, 129, 8.5 * round, 12 * round);
    }
    paint.strokeStyle = ring;
    paint.lineWidth = 5;
    paint.beginPath();
    paint.arc(149.5, 129, 31, 0, Math.PI * 2);
    paint.stroke();
    paint.restore();

    paint.translate(0, pose.hatY);
    this.turn(pose.hatTurn, 120, 68);
    paint.fillStyle = cloth;
    paint.fill(
      shape(
        "M76 62L84 24Q87 10 101 11Q112 12 120 19Q128 12 139 11Q153 10 156 24L164 62Z",
      ),
    );
    paint.fillStyle = body;
    paint.fill(shape("M79 47Q120 54 161 47L165 66H75Z"));
    paint.fillStyle = cloth;
    this.box(44, 59, 152, 17, 8.5);
    paint.restore();
  }

  private arm(out: -1 | 1, shoulder: number, x: number, y: number) {
    const paint = this.paint!;
    const raised = Math.max(0, (210 - y) / 100);
    paint.strokeStyle = this.colours.body;
    paint.lineWidth = 11;
    paint.beginPath();
    paint.moveTo(shoulder, 202);
    paint.quadraticCurveTo(
      (shoulder + x) / 2 + out * (4 + raised * 30),
      Math.max(206, y) + raised * 8,
      x,
      y,
    );
    paint.stroke();
  }

  private hand(out: -1 | 1, x: number, y: number, finger: number) {
    const paint = this.paint!;
    const { body, edge, cloth } = this.colours;
    const line = (colour: string, thickness: number, path: string) => {
      paint.strokeStyle = colour;
      paint.lineWidth = thickness;
      paint.stroke(shape(path));
    };
    paint.save();
    paint.translate(x, y);
    if (out === 1 && this.searching) {
      line(body, 8, "M0 6V-22");
      const lens = "M-24 -46a24 24 0 1 0 48 0a24 24 0 1 0 -48 0Z";
      paint.fillStyle = edge;
      paint.globalAlpha = 0.25;
      paint.fill(shape(lens));
      paint.globalAlpha = 1;
      line(edge, 14, lens);
      line(body, 8, lens);
    }
    if (y < 140) this.turn(-28 * out * Math.min(1, Math.max(0, finger)), 0, 0);
    if (finger > 0.5) line(cloth, 9, `M0 0H${17 * out}`);
    paint.fillStyle = cloth;
    this.oval(0, 0, 11, 11);
    line(edge, 3, "M-11 0a11 11 0 1 0 22 0a11 11 0 1 0 -22 0Z");
    paint.restore();
  }

  private snore(now: number, still: boolean, strength: number) {
    const paint = this.paint!;
    [11, 15].forEach((size, i) => {
      const drift = still ? 0.4 + i * 0.3 : (now * 0.38 + i * 0.5) % 1;
      paint.save();
      paint.translate(
        212 + drift * 22 + Math.sin(drift * 7) * 4,
        88 - drift * 62,
      );
      paint.globalAlpha = strength * Math.sin(drift * Math.PI);
      paint.strokeStyle = this.colours.cloth;
      paint.lineWidth = 4.5 + i * 0.5;
      const down = size * 1.2;
      paint.stroke(shape(`M0 0H${size}L0 ${down}H${size}`));
      paint.restore();
    });
  }
}

const shapes = new Map<string, Path2D>();
function shape(path: string): Path2D {
  let known = shapes.get(path);
  if (!known) shapes.set(path, (known = new Path2D(path)));
  return known;
}

/**
 * Deepo, the IZ2 mascot: a small robot detective. He follows the pointer, tips
 * his hat on hover, jumps on a click and naps when nobody moves for a while.
 * With animations off he stands still. Decorative unless `labelled` is set.
 */
export function Deepo({
  act = "auto",
  labelled = false,
}: {
  act?: DeepoAct;
  labelled?: boolean;
}) {
  useI18n();
  const { enabled } = useMotionPreferences();
  const { palette, resolved } = useAppearance();
  const root = useRef<HTMLSpanElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const wanted = useRef(act);
  wanted.current = act;

  useEffect(() => {
    if (enabled || !canvas.current) return;
    const puppet = new Puppet(canvas.current);
    puppet.searching = act === "search";
    // A pose from the middle of the act, without a running clock.
    const pose = new Mind(0).goal(4, act === "auto" ? "wave" : act, null);
    const draw = () => puppet.draw(4, pose, true);
    draw();
    if (typeof ResizeObserver === "undefined") return;
    const resize = new ResizeObserver(draw);
    resize.observe(canvas.current);
    return () => resize.disconnect();
  }, [act, enabled, palette, resolved]);

  useEffect(() => {
    const box = root.current;
    if (!box || !canvas.current || !enabled) return;
    const puppet = new Puppet(canvas.current);
    const born = performance.now() / 1000;
    const mind = new Mind(born);
    let frame = 0;
    const pointer = (now: number): Pointer | null => {
      const at = activity.pointer;
      if (!at) return null;
      const area = box.getBoundingClientRect();
      const dx = at.x - (area.left + area.width / 2);
      const dy = at.y - (area.top + area.height * 0.48);
      const distance = Math.hypot(dx, dy) || 1;
      const reach = Math.min(1, distance / (area.width * 0.8 || 1));
      const over =
        Math.abs(dx) < area.width * 0.3 &&
        at.y > area.top &&
        at.y < area.bottom;
      // A resting pointer holds his gaze for a few seconds only.
      if (!over && now - at.at > 4) return null;
      return { x: (dx / distance) * reach, y: (dy / distance) * reach, over };
    };
    const show = (now: number, snap: boolean) => {
      puppet.searching = wanted.current === "search";
      const seen = snap ? null : pointer(now);
      puppet.draw(now, mind.goal(now, wanted.current, seen), snap);
    };
    const tick = (ms: number) => {
      show(ms / 1000, false);
      frame = requestAnimationFrame(tick);
    };
    show(born, true);
    const release = watchActivity();
    const jump = () => {
      const now = performance.now() / 1000;
      if (pointer(now)?.over) mind.jumpedAt = now;
    };
    box.addEventListener("pointerdown", jump);
    const observer =
      typeof IntersectionObserver === "undefined"
        ? null
        : new IntersectionObserver((entries) => {
            cancelAnimationFrame(frame);
            if (!entries[entries.length - 1].isIntersecting) return;
            puppet.rest();
            puppet.recolour();
            frame = requestAnimationFrame(tick);
          });
    observer?.observe(box);
    return () => {
      cancelAnimationFrame(frame);
      observer?.disconnect();
      box.removeEventListener("pointerdown", jump);
      release();
    };
  }, [enabled]);

  return (
    <span
      ref={root}
      className="deepo"
      {...(labelled
        ? { role: "img", "aria-label": t("Deepo, the IZ2 robot detective") }
        : { "aria-hidden": true })}
    >
      <canvas ref={canvas} />
    </span>
  );
}
