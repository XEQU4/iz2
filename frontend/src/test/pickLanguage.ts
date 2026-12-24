import { fireEvent, screen } from "@testing-library/react";

/** Picks a language in the language menu, the way a visitor does. */
export function pickLanguage(name: "English" | "Русский" | "Қазақша") {
  fireEvent.click(
    screen.getByRole("button", { name: /Language · Язык · Тіл/ }),
  );
  fireEvent.click(screen.getByRole("menuitemradio", { name }));
}
