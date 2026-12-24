/*
 * Applies the palette and theme saved by the workspace (lib/appearance.ts)
 * before the first paint, and follows changes made in another tab.
 */
(() => {
  "use strict";
  const KEY = "iz2.appearance.v1";
  const PALETTES = [
    "lime",
    "burgundy",
    "racing",
    "oxford",
    "gulf",
    "silver",
    "mono",
  ];
  const dark = window.matchMedia("(prefers-color-scheme: dark)");
  const apply = () => {
    let saved = null;
    try {
      saved = JSON.parse(localStorage.getItem(KEY) ?? "{}");
    } catch {}
    const theme = saved?.theme;
    const root = document.documentElement;
    root.dataset.palette = PALETTES.includes(saved?.palette)
      ? saved.palette
      : "lime";
    root.dataset.theme =
      theme === "light" || theme === "dark"
        ? theme
        : dark.matches
          ? "dark"
          : "light";
  };
  apply();
  dark.addEventListener("change", apply);
  window.addEventListener("storage", (event) => {
    if (event.key === KEY) apply();
  });
  document.addEventListener("click", (event) => {
    if (!event.target.closest?.(".api-docs-theme")) return;
    let saved = null;
    try {
      saved = JSON.parse(localStorage.getItem(KEY) ?? "{}");
    } catch {}
    const theme =
      document.documentElement.dataset.theme === "dark" ? "light" : "dark";
    try {
      localStorage.setItem(KEY, JSON.stringify({ ...saved, theme }));
    } catch {}
    apply();
    document.documentElement.dataset.theme = theme;
  });
})();
