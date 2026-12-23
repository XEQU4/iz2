import { act, render } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  StarCanvas,
  easeInOut,
  shownOn,
  twinkleOpacity,
  twinkles,
  type StarPoint,
} from "./StarCanvas";

const star = (index: number): StarPoint => ({
  x: (index % 20) / 10 - 1,
  y: Math.floor(index / 20) / 10 - 1,
  size: 1.5,
  color: "#eeeeea",
  opacity: 0.8,
  period: 4,
  offset: 1,
});
const field = Array.from({ length: 400 }, (_, index) => star(index));

let draws: number[];
let frames: Map<number, FrameRequestCallback>;
let nextFrame: number;

function stubPhone(phone: boolean) {
  vi.stubGlobal(
    "matchMedia",
    vi.fn((query: string) => ({
      matches: phone && query.includes("max-width"),
      media: query,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    })),
  );
}

beforeEach(() => {
  draws = [];
  frames = new Map();
  nextFrame = 1;
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockImplementation(
    function (this: HTMLCanvasElement) {
      const context = {
        globalAlpha: 1,
        clearRect: vi.fn(),
        drawImage: vi.fn(() => draws.push(context.globalAlpha)),
        beginPath: vi.fn(),
        arc: vi.fn(),
        ellipse: vi.fn(),
        fill: vi.fn(),
      };
      return context as unknown as CanvasRenderingContext2D;
    } as unknown as typeof HTMLCanvasElement.prototype.getContext,
  );
  vi.stubGlobal("requestAnimationFrame", (callback: FrameRequestCallback) => {
    const id = nextFrame++;
    frames.set(id, callback);
    return id;
  });
  vi.stubGlobal("cancelAnimationFrame", (id: number) => frames.delete(id));
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

function step(time: number) {
  act(() => {
    const pending = [...frames.values()];
    frames.clear();
    pending.forEach((callback) => callback(time));
  });
}

describe("canvas star field", () => {
  it("follows the CSS twinkle keyframes and ease-in-out timing", () => {
    expect(easeInOut(0)).toBe(0);
    expect(easeInOut(0.5)).toBeCloseTo(0.5, 5);
    expect(easeInOut(1)).toBe(1);
    // cubic-bezier(0.42, 0, 0.58, 1) at x = 0.25.
    expect(easeInOut(0.25)).toBeCloseTo(0.1291, 3);
    const point = { ...star(0), offset: 0 };
    expect(twinkleOpacity(point, 0)).toBeCloseTo(0.8 * 0.14);
    expect(twinkleOpacity(point, 2)).toBeCloseTo(0.8);
    expect(twinkleOpacity(point, 4)).toBeCloseTo(0.8 * 0.14);
    // The negative CSS delay is a phase offset.
    expect(twinkleOpacity({ ...point, offset: 2 }, 0)).toBeCloseTo(0.8);
  });

  it("keeps every third star twinkling and every second one hidden on phones", () => {
    expect([0, 1, 2, 3, 4, 5].map(twinkles)).toEqual([
      false,
      false,
      true,
      false,
      false,
      true,
    ]);
    expect([0, 1, 2, 3].map((index) => shownOn(index, true))).toEqual([
      true,
      false,
      true,
      false,
    ]);
    expect(shownOn(1, false)).toBe(true);
  });

  it("draws a phone field once, then redraws only the 67 twinkling stars at most 20 times a second", () => {
    stubPhone(true);
    render(<StarCanvas stars={field} active still={false} />);
    expect(draws).toHaveLength(200);
    draws = [];
    step(0);
    step(16);
    expect(draws).toHaveLength(67);
    step(32);
    expect(draws).toHaveLength(67);
    step(70);
    expect(draws).toHaveLength(134);
  });

  it("holds the frame while paused and rests the twinkles when motion is off", () => {
    stubPhone(false);
    const view = render(
      <StarCanvas stars={field} active={false} still={false} />,
    );
    expect(draws).toHaveLength(400);
    expect(frames.size).toBe(0);
    draws = [];
    view.rerender(<StarCanvas stars={field} active still />);
    expect(frames.size).toBe(0);
    expect(draws).toHaveLength(133);
    expect(new Set(draws)).toEqual(new Set([0.8 * 0.6]));
  });
});
