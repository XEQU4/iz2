import { useEffect, useRef, type ReactNode } from "react";
import "./controls.css";

/** A button that opens a small panel; it closes on Escape or a press outside. */
export function Popover({
  label,
  className,
  children,
}: {
  /** What the button shows. */
  label: ReactNode;
  className?: string;
  children: ReactNode;
}) {
  const root = useRef<HTMLDetailsElement>(null);
  useEffect(() => {
    const close = (event: PointerEvent) => {
      const target = event.target as Element;
      // The list of a dropdown inside the panel is drawn on <body>.
      if (target.closest?.(".iz2-dropdown__list")) return;
      if (root.current && !root.current.contains(target))
        root.current.open = false;
    };
    document.addEventListener("pointerdown", close);
    return () => document.removeEventListener("pointerdown", close);
  }, []);
  return (
    <details
      ref={root}
      className={"popover" + (className ? " " + className : "")}
      onKeyDown={(event) => {
        if (event.key !== "Escape" || !root.current?.open) return;
        event.preventDefault();
        event.stopPropagation();
        root.current.open = false;
        root.current.querySelector("summary")?.focus();
      }}
    >
      <summary>{label}</summary>
      <div className="popover-panel">{children}</div>
    </details>
  );
}
