import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { lazy, Suspense, useState } from "react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import { isChunkLoadError, RouteErrorBoundary } from "./RouteErrorBoundary";

function Broken(): never {
  throw new Error("render exploded");
}

afterEach(() => vi.restoreAllMocks());

describe("RouteErrorBoundary", () => {
  it("recognises dynamic-import failures across browsers", () => {
    expect(
      isChunkLoadError(
        new TypeError("Failed to fetch dynamically imported module: /x.js"),
      ),
    ).toBe(true);
    expect(
      isChunkLoadError(new TypeError("Importing a module script failed.")),
    ).toBe(true);
    expect(isChunkLoadError(new Error("render exploded"))).toBe(false);
  });

  it("keeps a usable recovery state when a lazy chunk fails", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    const Missing = lazy(() =>
      Promise.reject(
        new TypeError("Failed to fetch dynamically imported module"),
      ),
    );
    render(
      <MemoryRouter>
        <RouteErrorBoundary resetKey="/people">
          <Suspense fallback={<span>loading</span>}>
            <Missing />
          </Suspense>
        </RouteErrorBoundary>
      </MemoryRouter>,
    );
    expect(
      await screen.findByText("This page could not be downloaded"),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: /Reload page/ }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: "Back to overview" }),
    ).toHaveAttribute("href", "/");
  });

  it("resets after the route changes", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    function Harness() {
      const [path, setPath] = useState("/broken");
      return (
        <>
          <button type="button" onClick={() => setPath("/ok")}>
            navigate
          </button>
          <RouteErrorBoundary resetKey={path}>
            {path === "/broken" ? <Broken /> : <p>healthy page</p>}
          </RouteErrorBoundary>
        </>
      );
    }
    render(
      <MemoryRouter>
        <Harness />
      </MemoryRouter>,
    );
    expect(
      screen.getByText("This page could not be displayed"),
    ).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "navigate" }));
    expect(screen.getByText("healthy page")).toBeInTheDocument();
  });
});
