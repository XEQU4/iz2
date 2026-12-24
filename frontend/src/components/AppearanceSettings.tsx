import { useEffect, useState } from "react";
import { CheckIcon } from "lucide-react";
import { translate as t, useI18n } from "../i18n";
import {
  PALETTES,
  setAppearance,
  THEMES,
  useAppearance,
} from "../lib/appearance";
import { withTransition } from "../lib/transition";
import { Deepo } from "./deepo/Deepo";
import { useMotionPreferences } from "./MotionPreferences";
import { Segmented } from "./controls/Segmented";
import { Switch } from "./controls/Switch";
import "./controls/controls.css";
import "./AppearanceSettings.css";

const THEME_NAMES = {
  light: "Light",
  dark: "Dark",
  system: "As on the device",
};

/** Theme, palette, animation and mascot; every change applies at once. */
export function AppearanceSettings() {
  useI18n();
  const { palette, theme, resolved, deepo } = useAppearance();
  const { enabled, toggle, reduced } = useMotionPreferences();
  const [happy, setHappy] = useState(0);
  useEffect(() => {
    if (!happy) return;
    const timer = window.setTimeout(() => setHappy(0), 1600);
    return () => window.clearTimeout(timer);
  }, [happy]);
  return (
    <section className="ui appearance" aria-labelledby="appearance-title">
      <header>
        <div>
          <h2 id="appearance-title">{t("Appearance")}</h2>
          <p>{t("Saved in this browser. Changes apply at once.")}</p>
        </div>
        <span className="appearance-deepo">
          <Deepo act={happy ? "found" : "auto"} />
        </span>
      </header>
      <div className="appearance-row">
        <div>
          <h3>{t("Theme")}</h3>
          <p>{t("Every palette has a light and a dark version.")}</p>
        </div>
        <Segmented
          label={t("Theme")}
          value={theme}
          onChange={(next) =>
            withTransition(() => setAppearance({ theme: next }))
          }
          options={THEMES.map((value) => ({
            value,
            label: t(THEME_NAMES[value]),
          }))}
        />
      </div>
      <fieldset className="appearance-palettes">
        <legend>{t("Palette")}</legend>
        {PALETTES.map(({ id, name }) => (
          <label key={id}>
            <input
              type="radio"
              name="palette"
              value={id}
              checked={id === palette}
              onChange={() => {
                withTransition(() => setAppearance({ palette: id }));
                setHappy(Date.now());
              }}
            />
            {/* The attributes give the preview its own palette. */}
            <span
              className="appearance-preview"
              data-palette={id}
              data-theme={resolved}
              aria-hidden="true"
            >
              <i />
              <span>
                <b />
                <em />
                <svg viewBox="0 0 80 44">
                  <path d="M40 24 24 13M40 24 58 14M40 24 39 37" />
                  <circle className="hub" cx="40" cy="24" r="5" />
                  <circle cx="24" cy="13" r="3.6" />
                  <circle cx="58" cy="14" r="3.6" />
                  <circle cx="39" cy="37" r="3.6" />
                </svg>
              </span>
            </span>
            <span className="appearance-name">
              <span className="appearance-check">
                <CheckIcon aria-hidden="true" />
              </span>
              {t(name)}
            </span>
          </label>
        ))}
      </fieldset>
      <div className="appearance-row">
        <div>
          <h3 id="appearance-motion">{t("Animations")}</h3>
          <p>
            {reduced
              ? t("Reduced motion follows your device settings")
              : t("Movement of graphs, Deepo and pages")}
          </p>
        </div>
        <Switch
          checked={enabled}
          onChange={toggle}
          disabled={reduced}
          labelledBy="appearance-motion"
        />
      </div>
      <div className="appearance-row">
        <div>
          <h3 id="appearance-deepo">Deepo</h3>
          <p>{t("Show the helper in the menu")}</p>
        </div>
        <Switch
          checked={deepo}
          onChange={(next) => setAppearance({ deepo: next })}
          labelledBy="appearance-deepo"
        />
      </div>
    </section>
  );
}
