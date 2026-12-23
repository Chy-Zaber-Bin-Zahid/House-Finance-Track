import { describe, expect, it } from "vitest";
import type { Sheet } from "@/lib/api";
import { sheetToCsv } from "@/lib/export";
import {
  billTypeTotal,
  chartBars,
  monthBillTotal,
  monthRentTotal,
  showsTick,
  unitTotal,
  unpaidCounts,
  unpaidSummary,
  change,
  periodLabel,
  niceScale,
  compactAmount,
  openMonths,
  fillRows,
  monthStatus,
  niceDomain,
  runningKept,
  yearFacts,
} from "@/lib/sheet";

const water = { id: 1, name: "Water", active: true };
const gas = { id: 2, name: "Gas", active: true };
const internet = { id: 3, name: "Internet", active: false };
const f1b = { id: 10, label: "F1(B)", floor: "back" };
const b1 = { id: 11, label: "B1", floor: "ground" };

const sheet: Sheet = {
  year: 2026,
  billTypes: [water, gas, internet],
  units: [f1b, b1],
  handovers: [],
  months: Array.from({ length: 12 }, (_, i) => ({
    month: i + 1,
    bills: {
      [water.id]: { amount: i === 0 ? 384 : 0, status: "paid" as const },
      [gas.id]: { amount: 1080, status: "paid" as const },
      [internet.id]: { amount: i === 0 ? 1200 : 0, status: "upcoming" as const },
    },
    rent: {
      [f1b.id]: { amount: i < 6 ? 0 : 5500, status: i < 6 ? ("upcoming" as const) : ("paid" as const), tenantName: "Anwar" },
      [b1.id]: { amount: 11000, status: "paid" as const, tenantName: "Kamal" },
    },
  })),
};

describe("row and column totals", () => {
  it("adds a month's bills and rent", () => {
    expect(monthBillTotal(sheet.months[0])).toBe(384 + 1080 + 1200);
    expect(monthRentTotal(sheet.months[0])).toBe(11_000);
    expect(monthRentTotal(sheet.months[11])).toBe(16_500);
  });

  it("adds a column down the year", () => {
    expect(billTypeTotal(sheet, gas.id)).toBe(1080 * 12);
    expect(unitTotal(sheet, b1.id)).toBe(11_000 * 12);
    expect(unitTotal(sheet, f1b.id)).toBe(5_500 * 6);
  });

  it("counts what is still upcoming", () => {
    expect(unpaidCounts(sheet)).toEqual({ pending: 0, upcoming: 12 + 6 });
  });

  it("does not count a month nobody was renting as still to come", () => {
    const empty: Sheet = {
      ...sheet,
      months: sheet.months.map((row, i) =>
        i < 6
          ? { ...row, rent: { ...row.rent, [f1b.id]: { amount: 0, status: "upcoming" as const, tenantName: null } } }
          : row,
      ),
    };
    /* The six empty F1(B) months drop out; the twelve upcoming internet bills stay. */
    expect(unpaidCounts(empty)).toEqual({ pending: 0, upcoming: 12 });
  });

  it("keeps a pending cell apart from an upcoming one", () => {
    const owed: Sheet = {
      ...sheet,
      months: sheet.months.map((row, i) =>
        i === 10 ? { ...row, bills: { ...row.bills, [gas.id]: { amount: 1080, status: "pending" as const } } } : row,
      ),
    };
    expect(unpaidCounts(owed)).toEqual({ pending: 1, upcoming: 12 + 6 });
  });

  it("says what is left in one sentence", () => {
    expect(unpaidSummary({ pending: 0, upcoming: 0 })).toBe("Everything is marked paid.");
    expect(unpaidSummary({ pending: 0, upcoming: 1 })).toBe("1 cell is still upcoming.");
    expect(unpaidSummary({ pending: 2, upcoming: 0 })).toBe("2 cells are pending.");
    expect(unpaidSummary({ pending: 1, upcoming: 20 })).toBe("1 cell is pending and 20 are still upcoming.");
  });

  it("ticks a paid non-zero cell only", () => {
    expect(showsTick({ amount: 5_500, status: "paid" })).toBe(true);
    expect(showsTick({ amount: 0, status: "paid" })).toBe(false);
    expect(showsTick({ amount: 5_500, status: "upcoming" })).toBe(false);
  });
});

describe("the chart", () => {
  it("scales every bar against the tallest month", () => {
    const bars = chartBars(sheet);
    expect(bars).toHaveLength(12);
    const peak = Math.max(...bars.map((b) => Math.max(b.rent, b.bill)));
    expect(bars.find((b) => Math.max(b.rent, b.bill) === peak)?.rentHeight).toBe("100%");
  });
});

describe("the export", () => {
  const csv = sheetToCsv(sheet);
  const lines = csv.split("\r\n");

  it("heads each column, marking a retired bill", () => {
    expect(lines[0]).toBe("Month,Water,Gas,Internet (retired),Bills total,F1(B),B1,Rent total");
  });

  it("writes one row per month plus a total row", () => {
    expect(lines).toHaveLength(14);
    expect(lines[1].startsWith("January,384,1080,1200,2664,0,11000,11000")).toBe(true);
    expect(lines[13].startsWith("Total individual,")).toBe(true);
  });

  it("totals the columns in the last row", () => {
    const last = lines[13].split(",");
    expect(Number(last[2])).toBe(1080 * 12);
    expect(Number(last[6])).toBe(11_000 * 12);
  });
});

describe("year against year", () => {
  it("measures a rise, a fall and no change", () => {
    expect(change(238_500, 115_100)).toEqual({ amount: 123_400, percent: 107, direction: "up" });
    expect(change(4_014, 5_093)).toEqual({ amount: -1_079, percent: -21, direction: "down" });
    expect(change(1_080, 1_080)).toEqual({ amount: 0, percent: 0, direction: "same" });
  });

  it("gives no percentage against a year that had nothing", () => {
    expect(change(5_000, 0)).toEqual({ amount: 5_000, percent: null, direction: "up" });
  });

  it("names the stretch being compared", () => {
    expect(periodLabel(2025, 12)).toBe("2025");
    expect(periodLabel(2025, 11)).toBe("Jan–Nov 2025");
    expect(periodLabel(2025, 1)).toBe("Jan 2025");
  });
});

describe("the chart's scale", () => {
  it("ends on a round number in at most four steps", () => {
    expect(niceScale(25_000)).toEqual({ max: 30_000, ticks: [0, 10_000, 20_000, 30_000] });
    expect(niceScale(7_493)).toEqual({ max: 8_000, ticks: [0, 2_000, 4_000, 6_000, 8_000] });
    expect(niceScale(0)).toEqual({ max: 1, ticks: [0, 1] });
  });

  it("shortens axis labels", () => {
    expect(compactAmount(12_500)).toBe("12.5k");
    expect(compactAmount(30_000)).toBe("30k");
    expect(compactAmount(250_000)).toBe("2.5L");
    expect(compactAmount(500)).toBe("500");
  });
});

describe("what is left to do", () => {
  it("names the unpaid items month by month, up to the month asked for", () => {
    const open = openMonths(sheet, 2);
    /* Internet is retired but has 1,200 upcoming in January; F1(B) is upcoming all spring. */
    expect(open).toEqual([
      { month: 1, pending: [], upcoming: ["Internet", "F1(B) rent"] },
      { month: 2, pending: [], upcoming: ["F1(B) rent"] },
    ]);
  });

  it("leaves out the months a bill is not for", () => {
    const started: Sheet = {
      ...sheet,
      units: [],
      billTypes: [gas],
      months: sheet.months.map((row) => ({
        ...row,
        rent: {},
        bills: {
          [gas.id]:
            row.month < 11
              ? { amount: 0, status: "upcoming" as const, untracked: true as const }
              : { amount: 0, status: "upcoming" as const },
        },
      })),
    };
    expect(openMonths(started, 12).map((entry) => entry.month)).toEqual([11, 12]);
    expect(unpaidCounts(started)).toEqual({ pending: 0, upcoming: 2 });
  });

  it("leaves out a unit nobody was renting", () => {
    const empty: Sheet = {
      ...sheet,
      months: sheet.months.map((row) => ({
        ...row,
        rent: { ...row.rent, [f1b.id]: { amount: 0, status: "upcoming" as const, tenantName: null } },
      })),
    };
    expect(openMonths(empty, 2)).toEqual([{ month: 1, pending: [], upcoming: ["Internet"] }]);
  });
});

describe("a scale that can go below zero", () => {
  it("starts at zero when nothing is below it", () => {
    expect(niceDomain([0, 25_000])).toEqual({ min: 0, max: 30_000, ticks: [0, 10_000, 20_000, 30_000] });
  });

  it("reaches far enough down for a loss, and keeps zero on the axis", () => {
    const domain = niceDomain([18_000, -3_400]);
    expect(domain).toEqual({ min: -5_000, max: 20_000, ticks: [-5_000, 0, 5_000, 10_000, 15_000, 20_000] });
  });

  it("copes with a year of nothing but losses, and with nothing at all", () => {
    expect(niceDomain([-1_000, -2_000])).toEqual({ min: -2_000, max: 0, ticks: [-2_000, -1_500, -1_000, -500, 0] });
    expect(niceDomain([0, 0])).toEqual({ min: 0, max: 1, ticks: [0, 1] });
  });

  it("puts the minus in front of a shortened label", () => {
    expect(compactAmount(-5_000)).toBe("−5k");
  });
});

/** A year with `rows` typed in from January and nothing in the months after. */
function yearOf(rows: { rent: number; bills: number; recorded?: boolean }[]): Sheet {
  return {
    ...sheet,
    billTypes: [water],
    units: [b1],
    months: Array.from({ length: 12 }, (_, i) => {
      const status = rows[i] && rows[i].recorded !== false ? ("paid" as const) : ("upcoming" as const);
      return {
        month: i + 1,
        bills: { [water.id]: { amount: rows[i]?.bills ?? 0, status } },
        rent: { [b1.id]: { amount: rows[i]?.rent ?? 0, status, tenantName: "Kamal" } },
      };
    }),
  };
}

describe("the year in four facts", () => {
  it("names the best month, the dearest, the average and the share kept", () => {
    const facts = yearFacts(yearOf([{ rent: 10_000, bills: 2_000 }, { rent: 10_000, bills: 4_000 }]));
    expect(facts).toEqual({
      months: 2,
      best: { month: 1, amount: 8_000 },
      costliest: { month: 2, amount: 4_000 },
      averageKept: 7_000,
      keptPerHundred: 70,
    });
  });

  it("does not call a half-recorded month the best one", () => {
    const facts = yearFacts(
      yearOf([{ rent: 10_000, bills: 2_000 }, { rent: 10_000, bills: 0, recorded: false }]),
    );
    expect(facts.months).toBe(1);
    expect(facts.best).toEqual({ month: 1, amount: 8_000 });
  });

  it("has nothing to say about an empty year, and no share without rent", () => {
    expect(yearFacts(yearOf([])).best).toBeNull();
    expect(yearFacts(yearOf([{ rent: 0, bills: 500 }]))).toMatchObject({ averageKept: -500, keptPerHundred: null });
  });
});

describe("running total and month marks", () => {
  it("adds up what was kept, month on month, and stops where it is told", () => {
    const year = yearOf([{ rent: 10_000, bills: 2_000 }, { rent: 0, bills: 3_000 }]);
    expect(runningKept(year, 3)).toEqual([8_000, 5_000, 5_000]);
    expect(runningKept(year)).toHaveLength(12);
  });

  it("marks a month by its most pressing status", () => {
    const year = yearOf([{ rent: 10_000, bills: 2_000 }]);
    expect(monthStatus(year, 1)).toBe("paid");
    expect(monthStatus(year, 2)).toBe("upcoming");
    year.months[1].bills[water.id].status = "pending";
    expect(monthStatus(year, 2)).toBe("pending");
  });
});

describe("one bill or unit, down the year", () => {
  const paid = (amount: number) => ({ amount, status: "paid" as const });
  const none = { amount: 0, status: "upcoming" as const };
  const column: Sheet = {
    ...sheet,
    billTypes: [gas],
    units: [f1b],
    months: sheet.months.map(({ month }) => ({
      month,
      bills: { [gas.id]: month < 10 ? { ...none, untracked: true as const } : month === 10 ? paid(0) : none },
      rent: {
        [f1b.id]: month < 7 ? { ...none, tenantName: null } : { ...none, tenantName: "Anwar", tenancyId: 70 + month, expectedRent: 6000 },
      },
    })),
  };

  it("asks only for the months the bill is for, and takes a zero marked paid as an answer", () => {
    const rows = fillRows(column, "bill", gas.id);
    expect(rows).toHaveLength(12);
    expect(rows.every((row) => row.targetId === gas.id)).toBe(true);
    expect(rows.filter((row) => row.wanted).map((row) => row.month)).toEqual([10, 11, 12]);
    expect(rows.filter((row) => row.wanted && row.blank).map((row) => row.month)).toEqual([11, 12]);
  });

  it("records rent against that month's own tenancy, and leaves alone a month with nobody renting", () => {
    const rows = fillRows(column, "unit", f1b.id);
    expect(rows.slice(0, 6).every((row) => row.targetId === null && !row.wanted)).toBe(true);
    expect(rows[6]).toMatchObject({ month: 7, targetId: 77, expected: 6000, wanted: true, blank: true });
  });
});
