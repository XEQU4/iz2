// framer-motion follows the device's reduced-motion setting on the pages that
// use it. Kept out of the entry bundle: only those pages load this module.
import { MotionConfig } from "motion/react";
import type { ComponentType } from "react";

export function withMotionScope<P extends object>(Page: ComponentType<P>) {
  function Scoped(props: P) {
    return (
      <MotionConfig reducedMotion="user">
        <Page {...props} />
      </MotionConfig>
    );
  }
  Scoped.displayName = `MotionScope(${Page.displayName || Page.name})`;
  return Scoped;
}
