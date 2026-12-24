import { translate as t } from "../../i18n";
import type { SceneLabels } from "./demoData";

/** Captions of the shared facts, in the current interface language. */
export const sceneLabels = (): SceneLabels => ({
  director: t("Director"),
  address: t("Address"),
  phone: t("Phone"),
  email: t("Mail"),
  customer: t("Shared customer"),
});
