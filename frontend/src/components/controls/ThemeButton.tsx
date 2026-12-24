import { MoonIcon, SunIcon } from "lucide-react";
import { translate as t, useI18n } from "../../i18n";
import { toggleTheme, useAppearance } from "../../lib/appearance";
import { withTransition } from "../../lib/transition";
import "./controls.css";

/** Sun and moon trade places; the new theme spreads from the button. */
export function ThemeButton() {
  useI18n();
  const { resolved } = useAppearance();
  return (
    <button
      type="button"
      className="ui-icon-button theme-button"
      data-now={resolved}
      onClick={(event) =>
        withTransition(toggleTheme, "reveal", event.currentTarget)
      }
      aria-label={
        resolved === "dark"
          ? t("Switch to the light theme")
          : t("Switch to the dark theme")
      }
    >
      <SunIcon aria-hidden="true" />
      <MoonIcon aria-hidden="true" />
    </button>
  );
}
