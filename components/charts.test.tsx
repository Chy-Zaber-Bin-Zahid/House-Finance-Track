import { fireEvent, render, within } from "@testing-library/react";
import { useState } from "react";
import { describe, expect, it } from "vitest";
import { Bar, MonthPlot } from "@/components/charts";
import { niceDomain } from "@/lib/sheet";

const domain = niceDomain([20_000, -5_000]);

function Plot() {
  const [month, setMonth] = useState(3);
  return (
    <MonthPlot label="Profit" domain={domain} month={month} onMonth={setMonth} describe={(m) => `figure ${m}`} />
  );
}

describe("MonthPlot", () => {
  it("names every month and its figures, and marks the picked one", () => {
    const chart = within(render(<Plot />).container);
    expect(chart.getAllByRole("button")).toHaveLength(12);
    expect(chart.getByRole("button", { name: "March: figure 3" }).getAttribute("aria-pressed")).toBe("true");
  });

  it("picks the month that is tapped", () => {
    const chart = within(render(<Plot />).container);
    fireEvent.click(chart.getByRole("button", { name: "September: figure 9" }));
    expect(chart.getByRole("button", { pressed: true }).getAttribute("aria-label")).toBe("September: figure 9");
  });

  it("is one tab stop, with the arrows moving inside it and stopping at the ends", () => {
    const chart = within(render(<Plot />).container);
    const picked = () => chart.getByRole("button", { pressed: true });
    expect(chart.getAllByRole("button").filter((b) => b.tabIndex === 0)).toHaveLength(1);
    fireEvent.keyDown(picked(), { key: "ArrowRight" });
    expect(picked().dataset.month).toBe("4");
    expect(document.activeElement).toBe(picked());
    fireEvent.keyDown(picked(), { key: "End" });
    fireEvent.keyDown(picked(), { key: "ArrowRight" });
    expect(picked().dataset.month).toBe("12");
  });
});

describe("Bar", () => {
  const bar = (value: number) =>
    render(<Bar value={value} domain={domain} tone="" />).container.querySelector("span");

  it("stands a profit on the zero line and hangs a loss from it", () => {
    /* The axis runs −5k to 20k, so zero sits a fifth of the way up. */
    expect(bar(10_000)?.style).toMatchObject({ bottom: "20%", height: "40%" });
    expect(bar(-5_000)?.style).toMatchObject({ top: "80%", height: "20%" });
  });

  it("draws nothing for a zero", () => {
    expect(bar(0)).toBeNull();
  });
});
