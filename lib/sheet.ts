import type { MonthRow, Sheet } from "@/lib/api";

/**
 * Pure calculation over what the server sends. The server owns the year and
 * month totals; these are the per-row and per-column figures a screen needs
 * while rendering, and they stay testable without a database.
 */

export function monthBillTotal(row: MonthRow): number {
  return Object.values(row.bills).reduce((total, cell) => total + cell.amount, 0);
}

export function monthRentTotal(row: MonthRow): number {
  return Object.values(row.rent).reduce((total, cell) => total + cell.amount, 0);
}

export function billTypeTotal(sheet: Sheet, billTypeId: number): number {
  return sheet.months.reduce((total, row) => total + (row.bills[billTypeId]?.amount ?? 0), 0);
}

export function unitTotal(sheet: Sheet, unitId: number): number {
  return sheet.months.reduce((total, row) => total + (row.rent[unitId]?.amount ?? 0), 0);
}

/**
 * How many cells are not yet paid, kept apart by why: owed now, or not due yet.
 * A month nobody was renting owes nothing and is not counted — otherwise a
 * finished year would report its empty months as "still upcoming".
 */
export function unpaidCounts(sheet: Sheet): { pending: number; upcoming: number } {
  const counts = { pending: 0, upcoming: 0 };
  for (const row of sheet.months) {
    const let_ = Object.values(row.rent).filter((cell) => cell.tenantName !== null);
    for (const cell of [...Object.values(row.bills), ...let_]) {
      if (cell.status === "pending") counts.pending += 1;
      if (cell.status === "upcoming") counts.upcoming += 1;
    }
  }
  return counts;
}

/** The year heading's second sentence, e.g. "1 cell is pending and 20 are still upcoming." */
export function unpaidSummary({ pending, upcoming }: { pending: number; upcoming: number }): string {
  if (pending === 0 && upcoming === 0) return "Everything is marked paid.";
  const cells = (n: number) => `${n} ${n === 1 ? "cell is" : "cells are"}`;
  if (pending === 0) return `${cells(upcoming)} still upcoming.`;
  if (upcoming === 0) return `${cells(pending)} pending.`;
  return `${cells(pending)} pending and ${upcoming} ${upcoming === 1 ? "is" : "are"} still upcoming.`;
}

export type ChartBar = {
  month: number;
  short: string;
  rent: number;
  bill: number;
  rentHeight: string;
  billHeight: string;
};

const SHORT = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

export function chartBars(sheet: Sheet): ChartBar[] {
  const rows = sheet.months.map((row) => ({
    month: row.month,
    short: SHORT[row.month - 1],
    rent: monthRentTotal(row),
    bill: monthBillTotal(row),
  }));
  const peak = Math.max(1, ...rows.map((r) => Math.max(r.rent, r.bill)));
  return rows.map((r) => ({
    ...r,
    rentHeight: `${Math.round((r.rent / peak) * 100)}%`,
    billHeight: `${Math.round((r.bill / peak) * 100)}%`,
  }));
}

/** A paid, non-zero cell earns a tick; a zero one does not. */
export function showsTick(cell: { amount: number; status: string }): boolean {
  return cell.status === "paid" && cell.amount > 0;
}

export type Change = {
  /** now − before, in taka. */
  amount: number;
  /** The change as a whole-number percentage of `before`; null when `before` was zero. */
  percent: number | null;
  direction: "up" | "down" | "same";
};

/** How far a figure moved from the year before. */
export function change(now: number, before: number): Change {
  const amount = now - before;
  return {
    amount,
    percent: before === 0 ? null : Math.round((amount / Math.abs(before)) * 100),
    direction: amount > 0 ? "up" : amount < 0 ? "down" : "same",
  };
}

const SHORT_MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** "2025", or "Jan–Nov 2025" when only part of the year is being compared. */
export function periodLabel(year: number, throughMonth: number): string {
  if (throughMonth >= 12) return String(year);
  if (throughMonth === 1) return `Jan ${year}`;
  return `Jan–${SHORT_MONTHS[throughMonth - 1]} ${year}`;
}

/**
 * A y-axis that ends on a round number: the smallest of 1, 2, 2.5, 5 × 10ⁿ
 * steps that covers `max` in at most four intervals.
 */
export function niceScale(max: number): { max: number; ticks: number[] } {
  if (max <= 0) return { max: 1, ticks: [0, 1] };
  const rough = max / 4;
  const power = Math.pow(10, Math.floor(Math.log10(rough)));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * power).find((s) => s >= rough) ?? 10 * power;
  const top = Math.ceil(max / step) * step;
  const ticks: number[] = [];
  for (let v = 0; v <= top + step / 2; v += step) ticks.push(Math.round(v));
  return { max: top, ticks };
}

/** 12,500 → "12.5k", for axis labels where the full figure will not fit. */
export function compactAmount(value: number): string {
  if (value >= 100_000) return `${+(value / 100_000).toFixed(value % 100_000 === 0 ? 0 : 1)}L`;
  if (value >= 1_000) return `${+(value / 1_000).toFixed(value % 1_000 === 0 ? 0 : 1)}k`;
  return String(value);
}

export type OpenMonth = { month: number; pending: string[]; upcoming: string[] };

/**
 * What is still unpaid in each month up to `throughMonth`, by name — the list
 * behind "what do I need to do". A unit nobody was renting owes nothing.
 */
export function openMonths(sheet: Sheet, throughMonth: number): OpenMonth[] {
  const out: OpenMonth[] = [];
  for (const row of sheet.months) {
    if (row.month > throughMonth) continue;
    const entry: OpenMonth = { month: row.month, pending: [], upcoming: [] };
    for (const bill of sheet.billTypes) {
      const cell = row.bills[bill.id];
      if (!cell || cell.status === "paid") continue;
      /* A retired bill with nothing recorded is not something left to do. */
      if (!bill.active && cell.amount === 0) continue;
      entry[cell.status].push(bill.name);
    }
    for (const unit of sheet.units) {
      const cell = row.rent[unit.id];
      if (!cell || cell.tenantName === null || cell.status === "paid") continue;
      entry[cell.status].push(`${unit.label} rent`);
    }
    if (entry.pending.length + entry.upcoming.length > 0) out.push(entry);
  }
  return out;
}
