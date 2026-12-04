import { describe, expect, it } from "vitest";
import {
  cleanName,
  companyNameParts,
  monogram,
  procurementMethod,
  shortRegion,
  titleCase,
} from "./names";

describe("company name presentation", () => {
  it("separates stated legal forms and drops quotation marks", () => {
    expect(companyNameParts('ТОО "Альфа Строй"')).toEqual({
      form: "ТОО",
      display: "Альфа Строй",
    });
    expect(companyNameParts("ИП ALIK-7")).toEqual({
      form: "ИП",
      display: "ALIK-7",
    });
    expect(
      companyNameParts(
        '"Государственное коммунальное предприятие на праве хозяйственного ведения акимата района"',
      ),
    ).toEqual({
      form: null,
      display:
        "Государственное коммунальное предприятие на праве хозяйственного ведения акимата района",
    });
    expect(companyNameParts('ГКП на ПХВ "Районная больница" акимата')).toEqual({
      form: "ГКП на ПХВ",
      display: "Районная больница акимата",
    });
    expect(companyNameParts("«Capital Win»")).toEqual({
      form: null,
      display: "Capital Win",
    });
    expect(companyNameParts("Ипподром")).toEqual({
      form: null,
      display: "Ипподром",
    });
  });
  it("keeps a name that is only quotation marks or a form", () => {
    expect(companyNameParts('""').display).toBe('""');
  });
  it("builds two-letter monograms", () => {
    expect(monogram("Synthetic Jordan Example")).toBe("SJ");
    expect(monogram('"Capital Win"')).toBe("CW");
    expect(monogram("абдир кайсар")).toBe("АК");
    expect(monogram("")).toBe("·");
    expect(monogram("„Ұлар“ 7")).toBe("Ұ");
    expect(monogram("«Средняя школа № 189»")).toBe("СШ");
    expect(monogram(",, ¥лар ,,")).toBe("Л");
  });
  it("cleans quotes, title-cases capitals and shortens regions", () => {
    expect(cleanName("КГУ «Школа „Арман“»")).toBe("КГУ Школа Арман");
    expect(cleanName(",, Ұлар ,,")).toBe("Ұлар");
    expect(titleCase("АБАЙҚЫЗЫ ЖАНАР")).toBe("Абайқызы Жанар");
    expect(titleCase("ИВАНОВ-ПЕТРОВ ИВАН")).toBe("Иванов-Петров Иван");
    expect(titleCase("Mixed Case")).toBe("Mixed Case");
    expect(shortRegion("Акмолинская область")).toBe("Акмолинская обл.");
    expect(shortRegion("г.Алматы")).toBe("г.Алматы");
  });
  it("recognises procurement methods saved as contract titles", () => {
    expect(
      procurementMethod("Из одного источника по несостоявшимся закупкам"),
    ).toBe("single_source");
    expect(procurementMethod("Открытый конкурс")).toBe("tender");
    expect(procurementMethod("Поставка бумаги")).toBeNull();
  });
});
