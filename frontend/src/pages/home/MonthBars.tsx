import { useState } from "react";
import { translate as t, formatLocale, getLanguage, useI18n } from "../../i18n";
import { Segmented } from "../../components/controls/Segmented";
import {
  formatCompactMoney,
  formatCount,
  formatMoney,
  KAZAKH_MONTHS,
} from "../../lib/utils";

export interface ContractMonth {
  /** The first day of the month. */
  month: string;
  count: number;
  amount: string;
}

/** A round step so that three or four grid lines cover the largest value. */
function niceStep(largest: number) {
  const rough = Math.max(largest / 4, 1);
  const power = 10 ** Math.floor(Math.log10(rough));
  return [1, 2, 2.5, 5, 10].find((n) => n * power >= rough)! * power;
}

function monthName(month: string, long = false) {
  const date = new Date(month + "T00:00:00Z");
  // Browsers often lack Kazakh month names (see lib/utils).
  if (getLanguage() === "kk") {
    const name = KAZAKH_MONTHS[date.getUTCMonth()];
    return long ? `${date.getUTCFullYear()} ж. ${name}` : name.replace(".", "");
  }
  return new Intl.DateTimeFormat(formatLocale(), {
    month: long ? "long" : "short",
    ...(long ? { year: "numeric" } : {}),
    timeZone: "UTC",
  })
    .format(date)
    .replace(/\.$/, "");
}

/** Saved contracts by month, as a number or as an amount. */
export function MonthBars({ months }: { months: ContractMonth[] }) {
  useI18n();
  const [measure, setMeasure] = useState<"count" | "amount">("count");
  const value = (month: ContractMonth) =>
    measure === "count" ? month.count : Number(month.amount);
  const largest = Math.max(...months.map(value));
  const step = Math.max(niceStep(largest), 1);
  const top = Math.max(Math.ceil(largest / step), 1) * step;
  const ticks = Array.from(
    { length: Math.round(top / step) + 1 },
    (_, i) => i * step,
  );
  const short = (amount: number) =>
    measure === "count"
      ? formatCount(amount)
      : amount
        ? formatCompactMoney(String(amount))
        : "0";
  return (
    <div className="bars">
      <Segmented
        label={t("Measure")}
        value={measure}
        onChange={setMeasure}
        options={[
          { value: "count", label: t("Number") },
          { value: "amount", label: t("Amount, ₸") },
        ]}
      />
      <div className="bars-plot">
        <div className="bars-grid" aria-hidden="true">
          {ticks.map((tick) => (
            <span key={tick} style={{ bottom: (tick / top) * 100 + "%" }}>
              {short(tick)}
            </span>
          ))}
        </div>
        <ul>
          {months.map((month, i) => {
            const about = `${monthName(month.month, true)}: ${t("Contracts")} ${formatCount(month.count)}, ${formatMoney(month.amount)}`;
            return (
              <li key={month.month}>
                <span className="sr-only">{about}</span>
                <span
                  className="bars-bar"
                  aria-hidden="true"
                  key={measure}
                  style={{
                    height: (value(month) / top) * 100 + "%",
                    animationDelay: i * 28 + "ms",
                  }}
                />
                <span className="bars-tip" aria-hidden="true">
                  <strong>{monthName(month.month, true)}</strong>
                  {t("Contracts")}: {formatCount(month.count)}
                  <br />
                  {formatCompactMoney(month.amount)} ₸
                </span>
                <span className="bars-month" aria-hidden="true">
                  {monthName(month.month)}
                </span>
              </li>
            );
          })}
        </ul>
      </div>
    </div>
  );
}
