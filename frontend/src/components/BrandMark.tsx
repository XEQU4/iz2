import { Link } from "react-router-dom";
import { translate as t, useI18n } from "../i18n";

/**
 * Deepo's face in the current palette, the same picture as the tab icon, alone
 * or next to the name. `templates/api/deepo_mark.html` is a copy for the API page.
 */
export function BrandMark({ compact = false }: { compact?: boolean }) {
  const mark = (
    <svg
      className="brand-artwork"
      viewBox="0 0 200 200"
      width="36"
      height="36"
      aria-hidden="true"
      focusable="false"
    >
      <rect width="200" height="200" rx="44" fill="var(--c-soft)" />
      <g fill="var(--c-mascot)">
        <path d="M-6 172 0 160Q4 148 16 154L98 199H-6Z" />
        <path d="M206 172 197 164Q194 152 182 157L100 199H206Z" />
      </g>
      <g transform="rotate(6 98 198)">
        <rect
          x="12"
          y="75"
          width="172"
          height="118"
          rx="38"
          fill="var(--c-ink)"
        />
        <rect x="23" y="86" width="150" height="96" rx="28" fill="#121517" />
        <g fill="#fbfbf5">
          <path d="M51.5 121 82.5 130V148.5A15.5 15.5 0 0 1 51.5 148.5Z" />
          <path d="M117.5 115 148.5 109.8V146.5A15.5 15.5 0 0 1 117.5 146.5Z" />
        </g>
        <g transform="rotate(5 98 77)">
          <path
            fill="var(--c-mascot)"
            d="M54 71 62 33Q65 19 79 20 90 21 98 28 106 21 117 20 131 19 134 33L142 71Z"
          />
          <path fill="var(--c-ink)" d="M57 56Q98 63 139 56L143 75H53Z" />
          <rect
            x="22"
            y="68"
            width="152"
            height="17"
            rx="8.5"
            fill="var(--c-mascot)"
          />
        </g>
      </g>
    </svg>
  );
  if (compact) return mark;
  return (
    <span className="brand-lockup" aria-hidden="true">
      {mark}
      <strong>IZ2</strong>
    </span>
  );
}

/** The logo as a link to the overview. */
export function BrandLink({
  compact = false,
  className = "brand",
}: {
  compact?: boolean;
  className?: string;
}) {
  useI18n();
  return (
    <Link to="/" className={className} aria-label={t("IZ2 overview")}>
      <BrandMark compact={compact} />
    </Link>
  );
}
