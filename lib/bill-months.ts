import type { MonthRef } from "@/lib/api";
import { MONTH_NAMES } from "@/lib/seed";

/**
 * Which months a bill is for, as chosen by the person who added it.
 *
 * - `from`  — that month and every one after it.
 * - `only`  — exactly these months: a one-off, or a bill that comes twice a year.
 * - `every` — every month there is, all the previous ones included.
 *
 * It decides what is *asked for*, never what is counted. A figure recorded in
 * a month outside the choice still shows and still adds up.
 */
export type BillMonths = { from: MonthRef } | { only: MonthRef[] } | { every: true };

const point = ({ year, month }: MonthRef) => year * 12 + month;
export const sameMonth = (a: MonthRef, b: MonthRef) => point(a) === point(b);

export function isForMonth(months: BillMonths, at: MonthRef): boolean {
  if ("from" in months) return point(at) >= point(months.from);
  if ("only" in months) return months.only.some((m) => sameMonth(m, at));
  return true;
}

function readMonth(value: unknown): MonthRef | null {
  if (typeof value !== "object" || value === null) return null;
  const { year, month } = value as Record<string, unknown>;
  if (!Number.isInteger(year) || !Number.isInteger(month)) return null;
  const at = { year: year as number, month: month as number };
  return at.year >= 2000 && at.year <= 2100 && at.month >= 1 && at.month <= 12 ? at : null;
}

/** Reads a choice sent by a browser; null when it is not one. Ticked months come back in order, once each. */
export function parseBillMonths(value: unknown): BillMonths | null {
  if (typeof value !== "object" || value === null) return null;
  const sent = value as Record<string, unknown>;
  if (sent.every === true) return { every: true };
  if ("from" in sent) {
    const from = readMonth(sent.from);
    return from && { from };
  }
  if (!Array.isArray(sent.only) || sent.only.length === 0 || sent.only.length > 240) return null;
  const only = sent.only.map(readMonth);
  if (only.some((m) => m === null)) return null;
  const inOrder = (only as MonthRef[]).sort((a, b) => point(a) - point(b));
  return { only: inOrder.filter((m, i) => i === 0 || !sameMonth(m, inOrder[i - 1])) };
}

const short = (month: number) => MONTH_NAMES[month - 1].slice(0, 3);

/** The choice in a few words: "From Dec 2026", "Only Mar, Sep 2026", "Every month". */
export function billMonthsLabel(months: BillMonths): string {
  if ("every" in months) return "Every month";
  if ("from" in months) return `From ${short(months.from.month)} ${months.from.year}`;
  const years = [...new Set(months.only.map((m) => m.year))];
  if (months.only.length > 4) {
    return `Only ${months.only.length} months, ${years.length === 1 ? years[0] : `${years[0]}–${years.at(-1)}`}`;
  }
  return `Only ${years
    .map((year) => `${months.only.filter((m) => m.year === year).map((m) => short(m.month)).join(", ")} ${year}`)
    .join(", ")}`;
}
