import { fireEvent, render, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { Attention } from "@/components/attention";
import type { Sheet } from "@/lib/api";

/** Gas is unrecorded in the last `owed` months of the year and paid before that. */
function yearOwing(owed: number): Sheet {
  return {
    year: 2026,
    billTypes: [{ id: 1, name: "Gas", active: true }],
    units: [],
    handovers: [],
    months: Array.from({ length: 12 }, (_, i) => ({
      month: i + 1,
      rent: {},
      bills: { 1: i >= 12 - owed ? { amount: 0, status: "upcoming" } : { amount: 1_080, status: "paid" } },
    })),
  };
}
const card = (owed: number) => within(render(<Attention sheet={yearOwing(owed)} throughMonth={12} />).container);

describe("Attention", () => {
  it("shows a short list whole, newest first", () => {
    const view = card(3);
    expect(view.getAllByRole("link").map((a) => a.getAttribute("href"))).toEqual([
      "/month/2026/12",
      "/month/2026/11",
      "/month/2026/10",
    ]);
    expect(view.queryByRole("button")).toBeNull();
  });

  it("folds a long one up, still says how long it is, and opens on request", () => {
    const view = card(8);
    expect(view.getByText(/8 months/)).toBeDefined();
    expect(view.getAllByRole("link")).toHaveLength(3);
    fireEvent.click(view.getByRole("button", { name: "Show 5 earlier months" }));
    expect(view.getAllByRole("link")).toHaveLength(8);
    fireEvent.click(view.getByRole("button", { name: "Show fewer" }));
    expect(view.getAllByRole("link")).toHaveLength(3);
  });
});
