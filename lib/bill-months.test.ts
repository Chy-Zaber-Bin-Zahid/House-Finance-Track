import { describe, expect, it } from "vitest";
import { billMonthsLabel, isForMonth, parseBillMonths, type BillMonths } from "./bill-months";

const at = (year: number, month: number) => ({ year, month });

describe("which months a bill is for", () => {
  const forIn2026 = (months: BillMonths) =>
    Array.from({ length: 12 }, (_, i) => i + 1).filter((month) => isForMonth(months, at(2026, month)));

  it("runs from the chosen month on, into the years after and none before", () => {
    const months: BillMonths = { from: at(2026, 12) };
    expect(forIn2026(months)).toEqual([12]);
    expect(isForMonth(months, at(2027, 1))).toBe(true);
    expect(isForMonth(months, at(2025, 12))).toBe(false);
  });

  it("is exactly the ticked months, in the year they were ticked in", () => {
    const months: BillMonths = { only: [at(2026, 3), at(2026, 9)] };
    expect(forIn2026(months)).toEqual([3, 9]);
    expect(isForMonth(months, at(2027, 3))).toBe(false);
  });

  it("is every month, however far back", () => {
    expect(forIn2026({ every: true })).toHaveLength(12);
    expect(isForMonth({ every: true }, at(2011, 1))).toBe(true);
  });
});

describe("reading a choice from a browser", () => {
  it("puts ticked months in order, once each, and drops anything extra", () => {
    expect(parseBillMonths({ only: [at(2026, 9), at(2025, 12), { ...at(2026, 9), note: "x" }] })).toEqual({
      only: [at(2025, 12), at(2026, 9)],
    });
    expect(parseBillMonths({ from: { ...at(2026, 1), extra: 1 }, junk: true })).toEqual({ from: at(2026, 1) });
    expect(parseBillMonths({ every: true, from: at(2026, 1) })).toEqual({ every: true });
  });

  it.each([
    null,
    "every",
    {},
    { every: false },
    { only: [] },
    { only: [at(2026, 13)] },
    { only: [at(2026, 1), null] },
    { from: at(2026, 0) },
    { from: at(1999, 1) },
    { from: { year: "2026", month: 1 } },
  ])("refuses %j", (value) => {
    expect(parseBillMonths(value)).toBeNull();
  });
});

describe("saying it in a few words", () => {
  it.each<[BillMonths, string]>([
    [{ from: at(2026, 12) }, "From Dec 2026"],
    [{ every: true }, "Every month"],
    [{ only: [at(2026, 12)] }, "Only Dec 2026"],
    [{ only: [at(2025, 12), at(2026, 3), at(2026, 9)] }, "Only Dec 2025, Mar, Sep 2026"],
    [{ only: [1, 3, 5, 7, 9].map((m) => at(2026, m)) }, "Only 5 months, 2026"],
    [{ only: [at(2025, 1), ...[1, 3, 5, 7].map((m) => at(2026, m))] }, "Only 5 months, 2025–2026"],
  ])("%j reads %s", (months, label) => {
    expect(billMonthsLabel(months)).toBe(label);
  });
});
