import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";
import {
  LoginPage,
  RequireAuth,
  ResetPasswordPage,
  safeNext,
  serverNext,
} from "./Access";

const viewer = vi.hoisted(() => ({
  role: "anonymous",
  requestPasswordReset: vi.fn(),
  resetPassword: vi.fn(),
}));
vi.mock("../components/Session", () => ({
  useSession: () => ({
    session: {},
    user: { role: viewer.role },
    requestPasswordReset: viewer.requestPasswordReset,
    resetPassword: viewer.resetPassword,
  }),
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

describe("API docs after sign-in", () => {
  it("accepts only the docs and schema as server pages", () => {
    expect(serverNext("/api/v1/docs/")).toBe("/api/v1/docs/");
    expect(serverNext("/api/v1/schema/")).toBe("/api/v1/schema/");
    for (const value of [
      null,
      "/api/v1/companies/",
      "/clusters",
      "//evil.example/",
    ])
      expect(serverNext(value)).toBeNull();
  });

  it("loads the docs page in full once signed in", () => {
    viewer.role = "user";
    const replace = vi.fn();
    vi.stubGlobal("location", { ...window.location, replace });
    render(
      <MemoryRouter initialEntries={["/login?next=%2Fapi%2Fv1%2Fdocs%2F"]}>
        <Routes>
          <Route path="/login" element={<LoginPage />} />
        </Routes>
      </MemoryRouter>,
    );
    expect(replace).toHaveBeenCalledWith("/api/v1/docs/");
    vi.unstubAllGlobals();
  });
});

describe("password reset page", () => {
  it("asks for an email and shows the same answer for any address", async () => {
    viewer.requestPasswordReset.mockResolvedValue(
      "If an account uses this address, we have sent it a link.",
    );
    render(
      <MemoryRouter initialEntries={["/reset-password"]}>
        <ResetPasswordPage />
      </MemoryRouter>,
    );
    fireEvent.change(screen.getByLabelText("Email"), {
      target: { value: " reader@example.test " },
    });
    fireEvent.click(screen.getByRole("button", { name: /Send the link/ }));
    expect(
      await screen.findByText(
        "If an account uses this address, we have sent it a link.",
      ),
    ).toBeVisible();
    expect(viewer.requestPasswordReset).toHaveBeenCalledWith(
      "reader@example.test",
    );
  });

  it("sets a new password from the emailed link", async () => {
    viewer.resetPassword.mockResolvedValue(undefined);
    render(
      <MemoryRouter initialEntries={["/reset-password?uid=MTM&token=abc-123"]}>
        <ResetPasswordPage />
      </MemoryRouter>,
    );
    fireEvent.change(screen.getByLabelText("New password"), {
      target: { value: "Saffron!94Kelp-Harbour" },
    });
    fireEvent.click(screen.getByRole("button", { name: /Save new password/ }));
    expect(await screen.findByText("Your password is changed.")).toBeVisible();
    expect(viewer.resetPassword).toHaveBeenCalledWith(
      "MTM",
      "abc-123",
      "Saffron!94Kelp-Harbour",
    );
  });
});
