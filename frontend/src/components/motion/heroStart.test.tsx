import { act, cleanup, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

function stubViewport(phone: boolean) {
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

// The module caches the first-paint promise, so each test loads it afresh.
async function load() {
  vi.resetModules();
  return import("./heroStart");
}

describe("hero animation start on phones", () => {
  let idle: { callback: () => void; timeout: number }[];
  beforeEach(() => {
    vi.useFakeTimers();
    idle = [];
    vi.stubGlobal(
      "requestIdleCallback",
      (callback: () => void, options: { timeout: number }) => {
        idle.push({ callback, timeout: options.timeout });
        return idle.length;
      },
    );
    vi.stubGlobal("cancelIdleCallback", vi.fn());
    vi.stubGlobal("requestAnimationFrame", (callback: FrameRequestCallback) =>
      setTimeout(() => callback(performance.now()), 16),
    );
  });
  afterEach(() => {
    cleanup();
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it("starts at once on wider screens", async () => {
    stubViewport(false);
    const { useHeroStart, HERO_SLOT } = await load();
    const { result } = renderHook(() => useHeroStart(HERO_SLOT.sphere));
    expect(result.current).toBe(true);
    expect(idle).toHaveLength(0);
  });

  it("waits for the first paint, then starts each slot in turn after an idle moment", async () => {
    stubViewport(true);
    const { useHeroStart, HERO_SLOT } = await load();
    const heading = renderHook(() => useHeroStart(HERO_SLOT.heading));
    const sphere = renderHook(() => useHeroStart(HERO_SLOT.sphere));
    expect(heading.result.current).toBe(false);
    expect(sphere.result.current).toBe(false);
    // Two painted frames (the test document has already loaded).
    await act(async () => {
      await vi.advanceTimersByTimeAsync(40);
    });
    expect(idle).toHaveLength(1);
    await act(async () => idle[0].callback());
    expect(heading.result.current).toBe(true);
    expect(sphere.result.current).toBe(false);
    await act(async () => {
      await vi.advanceTimersByTimeAsync(450);
    });
    expect(idle).toHaveLength(2);
    expect(idle[1].timeout).toBe(800);
    await act(async () => idle[1].callback());
    expect(sphere.result.current).toBe(true);
  });

  it("keeps the sphere still on a weak device until the browser is idle", async () => {
    stubViewport(true);
    vi.stubGlobal("navigator", { ...navigator, hardwareConcurrency: 2 });
    const { useHeroStart, HERO_SLOT } = await load();
    const sphere = renderHook(() =>
      useHeroStart(HERO_SLOT.sphere, { stillOnWeak: true }),
    );
    await act(async () => {
      await vi.advanceTimersByTimeAsync(40 + 450);
    });
    expect(idle).toHaveLength(1);
    // Only a real idle period (or a long 10 s cap) releases it.
    expect(idle[0].timeout).toBe(10000);
    expect(sphere.result.current).toBe(false);
    await act(async () => idle[0].callback());
    expect(sphere.result.current).toBe(true);
  });

  it("never starts after the page has gone", async () => {
    stubViewport(true);
    const { useHeroStart, HERO_SLOT } = await load();
    const heading = renderHook(() => useHeroStart(HERO_SLOT.heading));
    heading.unmount();
    await act(async () => {
      await vi.advanceTimersByTimeAsync(2000);
    });
    expect(idle).toHaveLength(0);
  });
});
