import { act, cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { EvidenceMeter } from "./EvidenceMeter";
import { setLanguage } from "../../i18n";

afterEach(() => {
  cleanup();
  setLanguage("en");
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  localStorage.clear();
  delete document.documentElement.dataset.motion;
});

describe("saved evidence coverage", () => {
  it("updates localized accessible counts and empty states while retaining the saved denominator", () => {
    const { rerender } = render(
      <EvidenceMeter label="Identity verification" value={2} total={1100} />,
    );
    const meter = screen.getByRole("meter");
    act(() => setLanguage("ru"));
    expect(screen.getByRole("meter")).toBe(meter);
    expect(meter).toHaveAttribute("aria-valuetext", "2 из 1\u00a0100 записей");
    expect(meter).toHaveAttribute("aria-valuemax", "1100");
    expect(meter).toHaveAttribute("aria-valuenow", "2");
    rerender(
      <EvidenceMeter label="Identity verification" value={0} total={0} />,
    );
    expect(
      screen.getByText("Нет сохранённых записей для оценки"),
    ).toBeInTheDocument();
    expect(screen.queryByRole("meter")).not.toBeInTheDocument();
    act(() => setLanguage("en"));
    expect(screen.getByText("No saved records to assess")).toBeInTheDocument();
  });
  it("represents confirmed zero coverage as a meter with the saved denominator", () => {
    render(
      <EvidenceMeter label="Identity verification" value={0} total={768} />,
    );
    expect(
      screen.getByRole("meter", { name: "Identity verification" }),
    ).toHaveAttribute("aria-valuenow", "0");
    expect(screen.getByRole("meter")).toHaveAttribute("aria-valuemax", "768");
    expect(screen.getByRole("meter")).toHaveAttribute(
      "aria-valuetext",
      "0 of 768 records",
    );
  });

  it("distinguishes unavailable coverage and an empty denominator from a measured zero", () => {
    const { rerender } = render(
      <EvidenceMeter label="Identity verification" value={null} total={null} />,
    );
    expect(screen.queryByRole("meter")).not.toBeInTheDocument();
    expect(screen.getByText("Not available")).toBeInTheDocument();
    rerender(
      <EvidenceMeter label="Identity verification" value={0} total={0} />,
    );
    expect(screen.queryByRole("meter")).not.toBeInTheDocument();
    expect(screen.getByText("No saved records to assess")).toBeInTheDocument();
  });
});
