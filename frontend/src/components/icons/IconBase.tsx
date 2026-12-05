import type { ReactNode, SVGProps } from "react";
import "./icons.css";

/** Props shared by every IZ2 icon. `size` sets width and height (16/20/24). */
export type IconProps = SVGProps<SVGSVGElement> & { size?: number };

/**
 * The IZ2 icon frame: a 24px grid, 1.6px rounded strokes and no fills, like the
 * IZ² mark. Decorative by default; pass aria-label and role="img" to name one.
 */
export function IconBase({
  size = 16,
  className,
  children,
  ...props
}: IconProps & { children: ReactNode }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.6}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
      {...props}
      className={className ? `iz2-icon ${className}` : "iz2-icon"}
    >
      {children}
    </svg>
  );
}

/** The accent node from the logo: a small filled dot in the site blue. */
export function Node({
  cx,
  cy,
  r = 1.7,
}: {
  cx: number;
  cy: number;
  r?: number;
}) {
  return <circle className="iz2-icon-node" cx={cx} cy={cy} r={r} />;
}
