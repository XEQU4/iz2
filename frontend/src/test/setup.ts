import "@testing-library/jest-dom/vitest";
import { cleanup, configure } from "@testing-library/react";
import { afterEach } from "vitest";
// Parallel jsdom workers on a busy machine can exceed the 1 s default for async
// UI assertions; a longer ceiling removes flakiness without weakening them.
configure({ asyncUtilTimeout: 5000 });
afterEach(cleanup);
Object.defineProperty(window, "matchMedia", {
  writable: true,
  value: (query: string) => ({
    matches: false,
    media: query,
    onchange: null,
    addListener() {},
    removeListener() {},
    addEventListener() {},
    removeEventListener() {},
    dispatchEvent() {
      return false;
    },
  }),
});
// jsdom has no canvas: graphs draw nothing, as in a browser that refuses one.
HTMLCanvasElement.prototype.getContext = (() => null) as never;
