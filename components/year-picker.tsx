"use client";

import { Select } from "@/components/ui";
import { useViewState } from "@/components/view-state";

/**
 * Which year the page is about. Overview and Analytics share the choice, so
 * going from 2025's figures to its charts stays in 2025.
 */
export function YearPicker({ years, currentYear }: { years: number[]; currentYear: number }) {
  const year = useViewState((s) => s.year);
  const setYear = useViewState((s) => s.setYear);
  const offered = [...new Set([currentYear, ...years, year])].sort((a, b) => b - a);

  return (
    <>
      <label className="sr-only" htmlFor="year-picker">
        Year
      </label>
      <Select id="year-picker" fit className="shrink-0" value={year} onChange={(e) => setYear(Number(e.target.value))}>
        {offered.map((y) => (
          <option key={y} value={y}>
            {y}
          </option>
        ))}
      </Select>
    </>
  );
}
