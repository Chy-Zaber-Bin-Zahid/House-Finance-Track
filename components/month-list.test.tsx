import { render, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { MonthList } from "@/components/month-list";
import type { Sheet } from "@/lib/api";

const sheet: Sheet = {
  year: 2026,
  billTypes: [
    { id: 1, name: "Water", active: true },
    { id: 2, name: "Internet", active: false },
  ],
  units: [
    { id: 10, label: "F1(B)", floor: "back" },
    { id: 11, label: "B1", floor: "ground" },
  ],
  handovers: [],
  months: Array.from({ length: 12 }, (_, i) => ({
    month: i + 1,
    bills: {
      1: { amount: 700, status: i === 1 ? ("pending" as const) : ("paid" as const) },
      2: { amount: 0, status: "paid" as const },
    },
    rent: {
      10: { amount: i === 2 ? 0 : 6_000, status: "paid" as const, tenantName: "Anwar" },
      11: { amount: 0, status: "upcoming" as const, tenantName: null },
    },
  })),
};
const totals = { rent: 66_000, bills: 8_400, kept: 57_600 };

/* Everything the wide table shows has to be reachable here, since a phone gets only this. */
describe("MonthList", () => {
  const list = () => [...render(<MonthList sheet={sheet} totals={totals} currentMonth={2} />).container.querySelectorAll("details")];

  it("gives each month one line — rent in, bills out, kept — and the year a total", () => {
    const rows = list();
    expect(rows).toHaveLength(13);
    expect(rows[0].querySelector("summary")?.textContent).toContain("rent in ৳6,000bills out ৳700kept ৳5,300");
    expect(rows[12].querySelector("summary")?.textContent).toContain("rent in ৳66,000bills out ৳8,400kept ৳57,600");
  });

  it("says in words what is unpaid, which month is now, and when a month lost money", () => {
    const rows = list();
    expect(within(rows[0]).getByText(/January, all paid/)).toBeDefined();
    expect(within(rows[1]).getByText(/February, this month, something pending/)).toBeDefined();
    expect(within(rows[2]).getByText("-৳700")).toBeDefined();
  });

  it("opens onto every bill, every unit, who rents it, and the month itself", () => {
    const january = within(list()[0]);
    for (const text of ["Water", "Internet", "Retired", "F1(B)", "Anwar", "B1"]) {
      expect(january.getByText(text)).toBeDefined();
    }
    expect(january.getAllByText("Nobody renting").length).toBeGreaterThan(0);
    expect(january.getByText("Open January").getAttribute("href")).toBe("/month/2026/1");
  });
});
