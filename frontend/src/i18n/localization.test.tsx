import { LanguageMenu } from "../components/controls/LanguageMenu";
import { pickLanguage } from "../test/pickLanguage";
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import userEvent from "@testing-library/user-event";
import {
  LanguageProvider,
  LANGUAGE_STORAGE_KEY,
  getLanguage,
  setLanguage,
  translate,
} from ".";
import {
  formatCount,
  formatDate,
  formatDateTime,
  formatCompactMoney,
  formatMoney,
  formatShortDate,
} from "../lib/utils";
import { LoginDialog, SessionProvider } from "../components/Session";
import { translateAccountMessage } from "../lib/accountForms";

beforeEach(() => {
  setLanguage("en");
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  setLanguage("en");
});

describe("Language preference", () => {
  it("persists the keyboard choice, updates document language and follows another tab", async () => {
    const user = userEvent.setup();
    render(
      <LanguageProvider>
        <LanguageMenu />
      </LanguageProvider>,
    );
    const trigger = screen.getByRole("button", {
      name: "Language · Язык · Тіл: English",
    });
    expect(trigger).toHaveAttribute("aria-expanded", "false");
    await user.tab();
    await user.keyboard("{ArrowDown}");
    // The menu opens on the current language and arrows move through it.
    expect(
      screen.getByRole("menuitemradio", { name: "English" }),
    ).toHaveFocus();
    await user.keyboard("{ArrowDown}");
    expect(
      screen.getByRole("menuitemradio", { name: "Русский" }),
    ).toHaveFocus();
    await user.keyboard("{Enter}");
    expect(screen.queryByRole("menu")).toBeNull();
    expect(trigger).toHaveFocus();
    expect(localStorage.getItem(LANGUAGE_STORAGE_KEY)).toBe("ru");
    expect(document.documentElement.lang).toBe("ru");
    for (const unknown of ["constructor", "toString", "__proto__"])
      expect(translate(unknown)).toBe(unknown);
    expect(
      translate("Remove saved view for {name}", {
        name: "Original Company {name}",
      }),
    ).toBe("Удалить сохранённую раскладку: Original Company {name}");
    act(() => {
      localStorage.setItem(LANGUAGE_STORAGE_KEY, "en");
      window.dispatchEvent(
        new StorageEvent("storage", { key: LANGUAGE_STORAGE_KEY }),
      );
    });
    expect(document.documentElement.lang).toBe("en");
    await user.keyboard("{Enter}{End}");
    expect(
      screen.getByRole("menuitemradio", { name: "Қазақша" }),
    ).toHaveFocus();
    await user.keyboard("{Escape}");
    expect(screen.queryByRole("menu")).toBeNull();
    expect(getLanguage()).toBe("en");
    await user.keyboard("{Enter}{ArrowUp}{Enter}");
    expect(localStorage.getItem(LANGUAGE_STORAGE_KEY)).toBe("kk");
    expect(document.documentElement.lang).toBe("kk");
    await user.keyboard("{Enter}");
    expect(
      screen.getByRole("menuitemradio", { name: "Қазақша" }),
    ).toHaveAttribute("aria-checked", "true");
    expect(translate("Sign in")).toBe("Кіру");
  });
  it("ignores an unknown stored language", () => {
    localStorage.setItem(LANGUAGE_STORAGE_KEY, "de");
    act(() => {
      window.dispatchEvent(
        new StorageEvent("storage", { key: LANGUAGE_STORAGE_KEY }),
      );
    });
    expect(getLanguage()).toBe("en");
  });
  it("keeps the switch usable when preference storage is unavailable", () => {
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new DOMException("Blocked", "SecurityError");
    });
    render(
      <LanguageProvider>
        <LanguageMenu />
      </LanguageProvider>,
    );
    pickLanguage("Русский");
    expect(getLanguage()).toBe("ru");
    expect(document.documentElement.lang).toBe("ru");
    pickLanguage("English");
    expect(getLanguage()).toBe("en");
  });
});

describe("Business dates and exact amounts", () => {
  it.each(["en", "ru", "kk"] as const)(
    "keeps calendar dates and local midnight boundaries in %s",
    (language) => {
      setLanguage(language);
      expect(formatDate("2026-12-31T18:59:59Z")).toBe(formatDate("2026-12-31"));
      expect(formatDate("2026-12-31T19:00:00Z")).toBe(formatDate("2027-01-01"));
      expect(formatDate("2026-10-09T23:10:00-05:00")).toBe(
        formatDate("2026-10-10"),
      );
      expect(formatDateTime("2026-10-10T04:10:00Z")).toContain("09:10");
      expect(formatDate("2024-02-29")).not.toBe(translate("Not recorded"));
      expect(formatDate("2025-02-29")).toBe(translate("Not recorded"));
      expect(formatDate("2026-13-01")).toBe(translate("Not recorded"));
      expect(formatDate(null)).toBe(translate("Not recorded"));
    },
  );
  it("localizes separators without losing Decimal precision or modifying currency codes", () => {
    const value = "99999999999999999999.123400";
    expect(formatMoney(value)).toBe("99,999,999,999,999,999,999.123400 KZT");
    setLanguage("ru");
    expect(formatMoney(value)).toBe(
      "99\u00a0999\u00a0999\u00a0999\u00a0999\u00a0999\u00a0999,123400 KZT",
    );
    expect(formatMoney("-0.00")).toBe("0,00 KZT");
    expect(formatMoney(null)).toBe(translate("Not available"));
    expect(formatCount(12345)).toBe("12\u00a0345");
    setLanguage("kk");
    expect(formatMoney("1234567.5")).toBe("1\u00a0234\u00a0567,50 KZT");
    expect(formatCount(12345)).toBe("12\u00a0345");
    expect(formatShortDate("2026-12-09")).toBe("09.12.2026");
    // Built here, not from the browser's Kazakh ICU data, which is often missing.
    expect(formatDate("2026-12-09")).toBe("2026 ж. 09 жел.");
    expect(formatDate("2026-01-31")).toBe("2026 ж. 31 қаң.");
    expect(formatDateTime("2026-10-10T04:10:00Z")).toBe(
      "2026 ж. 10 қаз., 09:10",
    );
    expect(formatDateTime("2026-12-31T19:30:00Z")).toBe(
      "2027 ж. 01 қаң., 00:30",
    );
    expect(formatCompactMoney("53000")).toBe("53 мың");
    expect(formatCompactMoney("10300000000")).toBe("10,3 млрд");
  });
});

describe("Account localization", () => {
  it("retains form values across language changes without another request", async () => {
    const fetcher = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          user: { id: null, username: null, role: "anonymous" },
          csrf_token: "synthetic-token",
          capabilities: { can_save_views: false, can_start_jobs: false },
        }),
        { status: 200, headers: { "content-type": "application/json" } },
      ),
    );
    vi.stubGlobal("fetch", fetcher);
    render(
      <SessionProvider>
        <LoginDialog open initialMode="register" onOpenChange={() => {}} />
      </SessionProvider>,
    );
    await waitFor(() =>
      expect(screen.getByLabelText("Username")).toBeEnabled(),
    );
    fireEvent.change(screen.getByLabelText("Username"), {
      target: { value: "original_reader" },
    });
    fireEvent.change(screen.getByLabelText("Email"), {
      target: { value: "reader@example.test" },
    });
    fireEvent.change(screen.getByLabelText("Password", { exact: true }), {
      target: { value: "synthetic password" },
    });
    act(() => setLanguage("ru"));
    expect(screen.getByLabelText("Имя пользователя")).toHaveValue(
      "original_reader",
    );
    expect(screen.getByLabelText("Пароль", { exact: true })).toHaveValue(
      "synthetic password",
    );
    expect(screen.getByLabelText(translate("Email"))).toHaveValue(
      "reader@example.test",
    );
    expect(fetcher).toHaveBeenCalledTimes(1);
  });
  it("translates compound validation messages at display time and preserves unknown errors", () => {
    const message =
      "This password is too short. It must contain at least 8 characters. This password is entirely numeric.";
    expect(translateAccountMessage(message)).toBe(message);
    setLanguage("ru");
    expect(translateAccountMessage(message)).toBe(
      "Пароль должен содержать не менее 8 символов. Пароль не должен состоять только из цифр.",
    );
    expect(translateAccountMessage("Unrecognised provider message")).toBe(
      "Unrecognised provider message",
    );
  });
});
