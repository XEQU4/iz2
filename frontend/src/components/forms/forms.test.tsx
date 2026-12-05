import { fireEvent, render, screen } from "@testing-library/react";
import { useState } from "react";
import { describe, expect, it, vi } from "vitest";
import { Dropdown } from "./Dropdown";
import { SearchField } from "./SearchField";

const options = [
  { value: "", label: "Any connection" },
  { value: "director", label: "Shared director" },
  { value: "owner", label: "Shared owner" },
  { value: "address", label: "Shared address" },
  { value: "phone", label: "Shared phone" },
  { value: "email", label: "Shared email" },
];

function Harness({ onChange }: { onChange?: (value: string) => void }) {
  const [value, setValue] = useState("");
  return (
    <>
      <Dropdown
        label="Connection"
        value={value}
        options={options}
        onChange={(next) => {
          onChange?.(next);
          setValue(next);
        }}
      />
      <button type="button">Outside</button>
    </>
  );
}

function combobox() {
  return screen.getByRole("combobox", { name: "Connection" });
}

describe("Dropdown", () => {
  it("exposes a labelled select-only combobox with a hidden listbox", () => {
    render(<Harness />);
    const button = combobox();
    expect(button).toHaveAttribute("aria-haspopup", "listbox");
    expect(button).toHaveAttribute("aria-expanded", "false");
    expect(button).toHaveTextContent("Any connection");
    expect(screen.queryByRole("listbox")).toBeNull();
  });

  it("opens on ArrowDown, moves the active option and selects on Enter", () => {
    const onChange = vi.fn();
    render(<Harness onChange={onChange} />);
    const button = combobox();
    fireEvent.keyDown(button, { key: "ArrowDown" });
    expect(button).toHaveAttribute("aria-expanded", "true");
    const list = screen.getByRole("listbox", { name: "Connection" });
    expect(list).toBeVisible();
    // The menu renders on <body>, so no clipping container can cut it off.
    expect(list.parentElement).toBe(document.body);
    const first = screen.getByRole("option", { name: "Any connection" });
    expect(button).toHaveAttribute("aria-activedescendant", first.id);
    expect(first).toHaveAttribute("aria-selected", "true");
    fireEvent.keyDown(button, { key: "ArrowDown" });
    fireEvent.keyDown(button, { key: "ArrowDown" });
    expect(button).toHaveAttribute(
      "aria-activedescendant",
      screen.getByRole("option", { name: "Shared owner" }).id,
    );
    fireEvent.keyDown(button, { key: "Enter" });
    expect(onChange).toHaveBeenCalledWith("owner");
    expect(button).toHaveAttribute("aria-expanded", "false");
    expect(button).toHaveTextContent("Shared owner");
  });

  it("closes on Escape without changing the value", () => {
    const onChange = vi.fn();
    render(<Harness onChange={onChange} />);
    const button = combobox();
    fireEvent.keyDown(button, { key: "End" });
    expect(button).toHaveAttribute(
      "aria-activedescendant",
      screen.getByRole("option", { name: "Shared email" }).id,
    );
    fireEvent.keyDown(button, { key: "Escape" });
    expect(button).toHaveAttribute("aria-expanded", "false");
    expect(onChange).not.toHaveBeenCalled();
    expect(button).toHaveTextContent("Any connection");
  });

  it("supports type-ahead, cycling through options with one repeated letter", () => {
    render(<Harness />);
    const button = combobox();
    fireEvent.keyDown(button, { key: "s" });
    expect(button).toHaveAttribute("aria-expanded", "true");
    expect(button).toHaveAttribute(
      "aria-activedescendant",
      screen.getByRole("option", { name: "Shared director" }).id,
    );
    fireEvent.keyDown(button, { key: "s" });
    expect(button).toHaveAttribute(
      "aria-activedescendant",
      screen.getByRole("option", { name: "Shared owner" }).id,
    );
    fireEvent.keyDown(button, { key: "Escape" });
    fireEvent.keyDown(button, { key: "a" });
    expect(button).toHaveAttribute(
      "aria-activedescendant",
      screen.getByRole("option", { name: "Any connection" }).id,
    );
  });

  it("selects with a click and closes on an outside press", () => {
    render(<Harness />);
    const button = combobox();
    fireEvent.click(button);
    fireEvent.click(screen.getByRole("option", { name: "Shared phone" }));
    expect(button).toHaveTextContent("Shared phone");
    fireEvent.click(button);
    expect(button).toHaveAttribute("aria-expanded", "true");
    fireEvent.pointerDown(screen.getByRole("button", { name: "Outside" }));
    expect(button).toHaveAttribute("aria-expanded", "false");
  });

  it("commits the active option on Tab", () => {
    const onChange = vi.fn();
    render(<Harness onChange={onChange} />);
    const button = combobox();
    fireEvent.keyDown(button, { key: "Home" });
    fireEvent.keyDown(button, { key: "ArrowDown" });
    fireEvent.keyDown(button, { key: "Tab" });
    expect(onChange).toHaveBeenCalledWith("director");
  });
});

describe("SearchField", () => {
  function Search({ onSubmit }: { onSubmit: (value: string) => void }) {
    const [value, setValue] = useState("");
    return (
      <SearchField
        label="Search companies"
        value={value}
        onChange={setValue}
        onSubmit={onSubmit}
        placeholder="Company or BIN"
        buttonLabel="Search"
      />
    );
  }

  it("renders one labelled search box with a submit button and submits the draft", () => {
    const onSubmit = vi.fn();
    render(<Search onSubmit={onSubmit} />);
    const box = screen.getByRole("searchbox", { name: "Search companies" });
    expect(screen.getByRole("search")).toBeInTheDocument();
    fireEvent.change(box, { target: { value: " Riverstone " } });
    fireEvent.click(screen.getByRole("button", { name: "Search" }));
    expect(onSubmit).toHaveBeenCalledWith(" Riverstone ");
  });

  it("offers a clear button only when there is text", () => {
    render(<Search onSubmit={() => {}} />);
    expect(
      screen.queryByRole("button", { name: "Clear search text" }),
    ).toBeNull();
    const box = screen.getByRole("searchbox");
    fireEvent.change(box, { target: { value: "000000000002" } });
    fireEvent.click(screen.getByRole("button", { name: "Clear search text" }));
    expect(box).toHaveValue("");
  });
});
