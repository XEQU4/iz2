import type { Explanation, ExplanationDocument } from "./types";

/**
 * The saved document in the interface language. A Russian rendering is the same
 * saved choice of statements, prepared from the Russian catalogue when the
 * explanation was saved; older explanations have only the English document.
 * Saved explanations have no Kazakh rendering and are never machine-translated:
 * the Kazakh interface shows the Russian one.
 */
export function displayedDocument(
  explanation: Explanation | null | undefined,
  language: string,
): { document: ExplanationDocument | null; language: string } {
  if (!explanation) return { document: null, language: "en" };
  const translated =
    language === "ru" || language === "kk"
      ? explanation.translations?.ru
      : undefined;
  return translated
    ? { document: translated, language: "ru" }
    : { document: explanation.document, language: explanation.language };
}

/** The note shown when the saved text is not in the interface language. */
export function explanationLanguageNote(
  language: string,
  shownLanguage: string,
): string | null {
  if (language === "en") return null;
  if (shownLanguage.toLowerCase().startsWith("en"))
    return "Available only in English";
  if (language === "kk" && shownLanguage.toLowerCase().startsWith("ru"))
    return "Explanation in Russian";
  return null;
}

/** A model composed the saved text; otherwise it is the labelled template. */
export const composedByModel = (explanation: Explanation) =>
  explanation.status !== "fallback" && explanation.provider !== "template";

/** Anchor of the saved explanation card; the graph overview links to it. */
export const SAVED_EXPLANATION_ID = "saved-explanation";
