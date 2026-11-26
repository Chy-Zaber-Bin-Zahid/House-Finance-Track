import { describe, expect, it } from "vitest";
import { every, from, sheetCsv, type FixtureColumn } from "@/test/sheet-fixture";
import { parseCsv, parseSheetYear, SheetFormatError, yearFromFileName } from "./sheet-csv";

const water: FixtureColumn = {
  heading: "Water Bill",
  cells: [...every(0).slice(0, 7), [384, "Paid"], [384, "Paid"], [369, "Paid"], [381, "Paid"], [369, "Paid"]],
};
const gas: FixtureColumn = {
  heading: "Gas Bill",
  cells: [...every(1080).slice(0, 10), [1080, "Pending"], [0, "Upcoming"]],
};
const f1b: FixtureColumn = { heading: "F1(B) Rent", cells: from(7, 5500) };

describe("reading a year tab", () => {
  it("reads the merged-cell layout the real sheet exports", () => {
    const year = parseSheetYear(sheetCsv([water, gas, f1b]), 2025);

    expect(year.bills.map((b) => b.name)).toEqual(["Water", "Gas"]);
    expect(year.rent.map((r) => r.unit)).toEqual(["F1(B)"]);
    expect(year.bills[0].months[7]).toEqual({ amount: 384, status: "paid" });
    expect(year.rent[0].months[0]).toEqual({ amount: 0, status: "upcoming" });
    expect(year.rent[0].months[6]).toEqual({ amount: 5500, status: "paid" });
  });

  it("reads the same figures when the columns are not merged", () => {
    const merged = parseSheetYear(sheetCsv([water, gas, f1b]), 2025);
    const flat = parseSheetYear(sheetCsv([water, gas, f1b], { merged: false }), 2025);
    expect(flat).toEqual(merged);
  });

  it("keeps Pending as pending", () => {
    const year = parseSheetYear(sheetCsv([gas]), 2026);
    expect(year.bills[0].months[10]).toEqual({ amount: 1080, status: "pending" });
    expect(year.bills[0].months[11]).toEqual({ amount: 0, status: "upcoming" });
  });

  it("reads an amount written with a thousands separator", () => {
    const rent: FixtureColumn = { heading: "B1 Rent", cells: every("11,000" as unknown as number) };
    const year = parseSheetYear(sheetCsv([rent]), 2026);
    expect(year.rent[0].months[0].amount).toBe(11_000);
  });

  it("treats a blank status as upcoming", () => {
    const blank: FixtureColumn = { heading: "Water Bill", cells: every(0, "") };
    expect(parseSheetYear(sheetCsv([blank]), 2027).bills[0].months[0].status).toBe("upcoming");
  });

  it("works without the totals row", () => {
    const year = parseSheetYear(sheetCsv([water], { totals: false }), 2025);
    expect(year.bills[0].months[11].amount).toBe(369);
  });
});

describe("refusing what it cannot read faithfully", () => {
  const refuses = (text: string, message: RegExp) => {
    expect(() => parseSheetYear(text, 2025)).toThrow(SheetFormatError);
    expect(() => parseSheetYear(text, 2025)).toThrow(message);
  };

  it("refuses a column whose months disagree with the sheet's own total", () => {
    const text = sheetCsv([water]).replace("Total Individual,1887", "Total Individual,1900");
    refuses(text, /add up to 1887, but the sheet's own total says 1900/);
  });

  it("refuses a status the app does not know", () => {
    const odd: FixtureColumn = { heading: "Gas Bill", cells: every(1080, "Overdue") };
    refuses(sheetCsv([odd]), /Gas Bill · Jan: the status "Overdue"/);
  });

  it("refuses a figure that is not a whole number", () => {
    const odd: FixtureColumn = { heading: "Gas Bill", cells: every("10.5" as unknown as number) };
    refuses(sheetCsv([odd], { totals: false }), /"10.5" is not a whole number/);
  });

  it("refuses a column it does not understand, by name", () => {
    const odd: FixtureColumn = { heading: "Internet", cells: every(500) };
    refuses(sheetCsv([odd]), /the column "Internet" is neither a bill/);
  });

  it("refuses a tab with a month missing", () => {
    const text = sheetCsv([water])
      .split("\r\n")
      .filter((line) => !line.startsWith("March"))
      .join("\r\n");
    refuses(text, /no row for Mar/);
  });

  it("refuses something that is not a year tab at all", () => {
    refuses("Name,Phone\r\nAnwar,0171\r\n", /no row starts with "Month"/);
  });
});

describe("the CSV itself", () => {
  it("handles quotes, doubled quotes and CRLF", () => {
    expect(parseCsv('a,"b,c","say ""hi"""\r\nd,,e\r\n')).toEqual([
      ["a", "b,c", 'say "hi"'],
      ["d", "", "e"],
    ]);
  });

  it("names the year after the tab Google names the download after", () => {
    expect(yearFromFileName("Mirpur House Finance - 2025.csv")).toBe(2025);
    expect(yearFromFileName("/Users/x/Downloads/Mirpur House Finance - 2026 (1).csv")).toBe(2026);
    expect(yearFromFileName("sheet.csv")).toBeNull();
  });
});
