/** The periods the statement form offers: whole closed UTC days; `today` is the visitor's current UTC day. Pure. */
import { utcDay } from "@/lib/prices/days";

export type PeriodPreset = "lastMonth" | "last30" | "lastQuarter" | "last12" | "custom";
export interface Period {
  from: string;
  to: string;
}

const at = (year: number, month: number, day: number) => utcDay(Date.UTC(year, month, day));

export function presetPeriod(preset: Exclude<PeriodPreset, "custom">, today: string): Period {
  const year = Number(today.slice(0, 4));
  const month = Number(today.slice(5, 7)) - 1;
  const day = Number(today.slice(8, 10));
  switch (preset) {
    case "lastMonth":
      return { from: at(year, month - 1, 1), to: at(year, month, 0) };
    case "last30":
      return { from: at(year, month, day - 30), to: at(year, month, day - 1) };
    case "lastQuarter": {
      const start = Math.floor(month / 3) * 3 - 3;
      return { from: at(year, start, 1), to: at(year, start + 3, 0) };
    }
    case "last12":
      return { from: at(year, month, day - 365), to: at(year, month, day - 1) };
  }
}

export const periodDays = (p: Period) =>
  Math.round((Date.parse(`${p.to}T00:00:00Z`) - Date.parse(`${p.from}T00:00:00Z`)) / 86_400_000) + 1;
