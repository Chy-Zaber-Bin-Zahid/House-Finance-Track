import { fireEvent, render, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { BillMonthsPicker } from "@/components/bill-months-picker";
import type { BillMonths } from "@/lib/bill-months";

function picker(initial: BillMonths) {
  const onChange = vi.fn();
  return { onChange, view: within(render(<BillMonthsPicker initial={initial} onChange={onChange} />).container) };
}

describe("BillMonthsPicker", () => {
  it("moves the starting month", () => {
    const { view, onChange } = picker({ from: { year: 2026, month: 12 } });
    fireEvent.change(view.getByLabelText("Starting month"), { target: { value: "9" } });
    expect(onChange).toHaveBeenLastCalledWith({ from: { year: 2026, month: 9 } });
  });

  it("ticks and unticks months, and has no answer while none is ticked", () => {
    const { view, onChange } = picker({ only: [{ year: 2026, month: 12 }] });
    expect(view.getByRole("button", { name: "December 2026" }).getAttribute("aria-pressed")).toBe("true");
    fireEvent.click(view.getByRole("button", { name: "March 2026" }));
    expect(onChange).toHaveBeenLastCalledWith({ only: [{ year: 2026, month: 3 }, { year: 2026, month: 12 }] });
    fireEvent.click(view.getByRole("button", { name: "March 2026" }));
    fireEvent.click(view.getByRole("button", { name: "December 2026" }));
    expect(onChange).toHaveBeenLastCalledWith(null);
    expect(view.getByText("Pick at least one month.")).toBeDefined();
  });

  it("offers every month, and gives the starting month back if you return to it", () => {
    const { view, onChange } = picker({ from: { year: 2026, month: 7 } });
    fireEvent.click(view.getByLabelText("Every month, all previous ones too"));
    expect(onChange).toHaveBeenLastCalledWith({ every: true });
    fireEvent.click(view.getByLabelText("From one month on"));
    expect(onChange).toHaveBeenLastCalledWith({ from: { year: 2026, month: 7 } });
  });
});
