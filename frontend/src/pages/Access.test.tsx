import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";
import { RequireAuth, safeNext } from "./Access";

const viewer = vi.hoisted(() => ({ role: "anonymous" }));
vi.mock("../components/Session", () => ({
  useSession: () => ({ session: {}, user: { role: viewer.role } }),
}));

function Where() {
  const location = useLocation();
  return <p data-testid="where">{location.pathname + location.search}</p>;
}

function renderAt(path: string) {
  render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path="/login" element={<Where />} />
        <Route element={<RequireAuth />}>
          <Route path="/companies/:id" element={<p>company page</p>} />
        </Route>
        <Route element={<RequireAuth staff />}>
          <Route path="/clusters/candidates" element={<p>candidates</p>} />
        </Route>
      </Routes>
    </MemoryRouter>,
  );
}

afterEach(() => {
  cleanup();
  viewer.role = "anonymous";
});

describe("signed-in data routes", () => {
  it("sends a guest to sign in with the page to come back to", () => {
    renderAt("/companies/7?tab=roles");
    expect(screen.getByTestId("where")).toHaveTextContent(
      "/login?next=%2Fcompanies%2F7%3Ftab%3Droles",
    );
  });

  it("opens data pages for an account and keeps staff lists for staff", () => {
    viewer.role = "user";
    renderAt("/companies/7");
    expect(screen.getByText("company page")).toBeInTheDocument();
    cleanup();
    renderAt("/clusters/candidates");
    expect(screen.queryByText("candidates")).not.toBeInTheDocument();
    expect(screen.getByText("This list is for staff accounts.")).toBeVisible();
    cleanup();
    viewer.role = "staff";
    renderAt("/clusters/candidates");
    expect(screen.getByText("candidates")).toBeInTheDocument();
  });

  it("returns only to same-site workspace paths", () => {
    expect(safeNext("/app/companies/7?x=1")).toBe("/companies/7?x=1");
    expect(safeNext("/clusters")).toBe("/clusters");
    expect(safeNext("/app/")).toBe("/");
    for (const value of [
      null,
      "",
      "https://evil.example/",
      "//evil.example/",
      "/\\evil.example",
      "javascript:alert(1)",
    ])
      expect(safeNext(value)).toBe("/");
  });
});
