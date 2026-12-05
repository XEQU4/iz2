import { Link } from "react-router-dom";
import { translate as t, useI18n } from "../i18n";
import wordmarkDark from "../assets/branding/iz2-wordmark-dark.svg";
import wordmarkLight from "../assets/branding/iz2-wordmark-light.svg";
import markDark from "../assets/branding/iz2-mark-dark.svg";
import markLight from "../assets/branding/iz2-mark-light.svg";

/**
 * The one place the IZ² logo artwork is chosen. The expanded sidebar and the
 * footer show the wordmark; compact places (the mobile header) show the square
 * mark. `background` names the surface behind the logo: "dark" (the workspace)
 * uses the light-stroke artwork, "light" the dark-stroke artwork.
 */
const ARTWORK = {
  wordmark: {
    dark: wordmarkDark,
    light: wordmarkLight,
    width: 100,
    height: 64,
  },
  mark: { dark: markDark, light: markLight, width: 64, height: 64 },
} as const;

export function BrandMark({
  compact = false,
  background = "dark",
}: {
  compact?: boolean;
  background?: "dark" | "light";
}) {
  const art = ARTWORK[compact ? "mark" : "wordmark"];
  return (
    <img
      className={`brand-artwork${compact ? " brand-artwork--compact" : ""}`}
      src={art[background]}
      alt=""
      width={art.width}
      height={art.height}
    />
  );
}

/** The logo as a link to the overview, with an optional mono caption. */
export function BrandLink({
  compact = false,
  caption,
  className = "brand",
  background = "dark",
}: {
  compact?: boolean;
  caption?: string;
  className?: string;
  background?: "dark" | "light";
}) {
  useI18n();
  return (
    <Link to="/" className={className} aria-label={t("IZ2 overview")}>
      <BrandMark compact={compact} background={background} />
      {caption && <span className="brand-caption">{caption}</span>}
    </Link>
  );
}
