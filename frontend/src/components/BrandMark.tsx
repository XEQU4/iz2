import { Link } from "react-router-dom";
import { translate as t, useI18n } from "../i18n";
import logo from "../assets/branding/iz2-logo.png";

/**
 * The one place the logo artwork is chosen: the sidebar, the mobile header and
 * the footer all render it through this component, so a new logo changes here.
 * Original transparent PNG; the containing link supplies its accessible name.
 */
export function BrandMark({ compact = false }: { compact?: boolean }) {
  return (
    <img
      className={`brand-artwork${compact ? " brand-artwork--compact" : ""}`}
      src={logo}
      alt=""
      width={1254}
      height={1254}
    />
  );
}

/** The logo as a link to the overview, with an optional mono caption. */
export function BrandLink({
  compact = false,
  caption,
  className = "brand",
}: {
  compact?: boolean;
  caption?: string;
  className?: string;
}) {
  useI18n();
  return (
    <Link to="/" className={className} aria-label={t("IZ2 overview")}>
      <BrandMark compact={compact} />
      {caption && <span className="brand-caption">{caption}</span>}
    </Link>
  );
}
