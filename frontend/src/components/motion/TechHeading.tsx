// Interaction inspired by React Bits Tech Text supplied by the user.
// HTML glyphs preserve heading semantics, selection and responsive wrapping.
// Source/license: frontend/licenses/text-motion-sources.txt.
import { useEffect, useState, type CSSProperties, type RefObject } from "react";
import { useMotionPreferences } from "../MotionPreferences";
import { useDecorationActive } from "./useDecorationActive";
import "./TechHeading.css";

interface TechHeadingProps {
  text: string | string[];
  as?: "h1" | "h2" | "h3" | "span";
  id?: string;
  className?: string;
  enabled?: boolean;
  accentLine?: number;
  /** A word or phrase shown in the accent colour (its first occurrence). */
  accent?: string;
  /** False holds the letter effect back (the heading stays readable). */
  start?: boolean;
}

interface GlyphSelection {
  index: number;
  label: string;
  width: number;
  height: number;
  baseline: number;
  labelLeft: number;
}

export function TechHeading({
  text,
  as: Tag = "h2",
  id,
  className = "",
  enabled = true,
  accentLine,
  accent,
  start = true,
}: TechHeadingProps) {
  const lines = Array.isArray(text) ? text : [text];
  const { enabled: allowed } = useMotionPreferences();
  const canAnimate = enabled && allowed;
  const { ref, active } = useDecorationActive<HTMLHeadingElement>(
    enabled,
    start,
  );
  const [revealed, setRevealed] = useState(!canAnimate);
  const [selected, setSelected] = useState<GlyphSelection | null>(null);
  // Keep measured outlines mounted: the previous glyph fades away while the next
  // becomes active, without a timeout or a moving pointer target.
  const [measurements, setMeasurements] = useState<
    Record<number, GlyphSelection>
  >({});
  useEffect(() => {
    if (!canAnimate) setRevealed(true);
    if (!active) setSelected(null);
  }, [canAnimate, active]);
  const totalGlyphs = Array.from(lines.join("")).filter(
    (character) => !/\s/.test(character),
  ).length;
  // Hover can cancel the final glyph animation, so completion also has a bounded fallback.
  useEffect(() => {
    if (!active || !canAnimate || revealed) return;
    const completion = window.setTimeout(
      () => setRevealed(true),
      Math.min(Math.max(totalGlyphs - 1, 0) * 23, 1150) + 620,
    );
    return () => window.clearTimeout(completion);
  }, [active, canAnimate, revealed, totalGlyphs]);
  const accentLineIndex =
    accentLine ?? (lines.length > 1 ? lines.length - 1 : -1);
  // Character range of the accent phrase: the first line that contains it.
  const accentAt = accent
    ? lines.findIndex((line) => line.includes(accent))
    : -1;
  const accentStart = accentAt >= 0 ? lines[accentAt].indexOf(accent!) : -1;
  let index = 0;

  return (
    <Tag
      ref={ref as RefObject<HTMLHeadingElement & HTMLSpanElement>}
      id={id}
      aria-label={lines.join(" ")}
      className={`tech-heading ${className}`}
      data-active={active}
      data-enabled={canAnimate}
      data-revealed={revealed}
      onPointerLeave={() => setSelected(null)}
      onPointerCancel={() => setSelected(null)}
    >
      {lines.map((line, lineIndex) => (
        <span
          key={lineIndex}
          aria-hidden="true"
          className={`tech-heading__line ${lineIndex === accentLineIndex ? "tech-heading__line--accent" : ""}`}
        >
          {line.split(/(\s+)/).map((word, wordIndex, words) => {
            // Offset of this word within the line, in UTF-16 units.
            const wordOffset = words
              .slice(0, wordIndex)
              .reduce((sum, part) => sum + part.length, 0);
            let charOffset = wordOffset;
            return /^\s+$/.test(word) ? (
              word
            ) : (
              <span className="tech-heading__word" key={wordIndex}>
                {Array.from(word).map((character) => {
                  const glyph = index++;
                  const at = charOffset;
                  charOffset += character.length;
                  const accented =
                    lineIndex === accentAt &&
                    at >= accentStart &&
                    at < accentStart + accent!.length;
                  const selection =
                    active && selected?.index === glyph ? selected : null;
                  const measurement = measurements[glyph];
                  return (
                    <span
                      key={glyph}
                      className={
                        "tech-heading__glyph" +
                        (accented ? " tech-heading__glyph--accent" : "")
                      }
                      data-selected={Boolean(selection)}
                      style={
                        {
                          "--tech-delay": `${Math.min(glyph * 23, 1150)}ms`,
                        } as CSSProperties
                      }
                      onPointerEnter={(event) => {
                        if (!active || event.pointerType === "touch") return;
                        const box = event.currentTarget.getBoundingClientRect();
                        const heading = event.currentTarget
                          .closest(".tech-heading")!
                          .getBoundingClientRect();
                        const label = `${character} / ${Math.round(box.width)} × ${Math.round(box.height)}`;
                        const labelWidth = label.length * 5 + 12;
                        const baseline =
                          event.currentTarget
                            .querySelector(".tech-heading__baseline")
                            ?.getBoundingClientRect().top ?? box.bottom;
                        const measured = {
                          index: glyph,
                          label,
                          width: box.width,
                          height: box.height,
                          baseline: baseline - box.top,
                          labelLeft: Math.max(
                            heading.left - box.left,
                            Math.min(-3, heading.right - box.left - labelWidth),
                          ),
                        };
                        setMeasurements((previous) => ({
                          ...previous,
                          [glyph]: measured,
                        }));
                        setSelected(measured);
                      }}
                      onPointerLeave={() =>
                        setSelected((previous) =>
                          previous?.index === glyph ? null : previous,
                        )
                      }
                      onAnimationEnd={(event) => {
                        if (
                          event.animationName === "iz2-tech-reveal" &&
                          glyph === totalGlyphs - 1
                        )
                          setRevealed(true);
                      }}
                    >
                      {character}
                      <span
                        className="tech-heading__baseline"
                        aria-hidden="true"
                      />
                      <svg
                        className="tech-heading__outline"
                        width={measurement?.width ?? "100%"}
                        height={measurement?.height ?? "100%"}
                        viewBox={
                          measurement
                            ? `0 0 ${measurement.width} ${measurement.height}`
                            : undefined
                        }
                        aria-hidden="true"
                        focusable="false"
                      >
                        <text x="0" y={measurement?.baseline ?? 0}>
                          {character}
                        </text>
                      </svg>
                      {selection && (
                        <span
                          className="tech-heading__measure"
                          style={{ left: selection.labelLeft }}
                          aria-hidden="true"
                        >
                          {selection.label}
                        </span>
                      )}
                    </span>
                  );
                })}
              </span>
            );
          })}
        </span>
      ))}
    </Tag>
  );
}
