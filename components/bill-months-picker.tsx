"use client";

import { useId, useState, type ReactNode } from "react";
import { Select } from "@/components/ui";
import type { MonthRef } from "@/lib/api";
import { billMonthsLabel, parseBillMonths, sameMonth, type BillMonths } from "@/lib/bill-months";
import { cn } from "@/lib/cn";
import { MONTH_NAMES } from "@/lib/seed";

type Mode = "from" | "only" | "every";

export function thisMonth(now = new Date()): MonthRef {
  return { year: now.getFullYear(), month: now.getMonth() + 1 };
}

/**
 * Which months a bill is for: from one month on, only the ones ticked, or all
 * of them. `onChange` gets null while the choice is unfinished — nothing ticked.
 */
export function BillMonthsPicker({
  initial,
  onChange,
}: {
  initial: BillMonths;
  onChange: (months: BillMonths | null) => void;
}) {
  const id = useId();
  const now = thisMonth();
  const [mode, setMode] = useState<Mode>("from" in initial ? "from" : "only" in initial ? "only" : "every");
  /* Each option keeps its own answer, so looking at another one loses nothing. */
  const [from, setFrom] = useState<MonthRef>("from" in initial ? initial.from : now);
  const [only, setOnly] = useState<MonthRef[]>("only" in initial ? initial.only : [now]);
  const [year, setYear] = useState("only" in initial ? initial.only.at(-1)!.year : now.year);

  function report(next: { mode?: Mode; from?: MonthRef; only?: MonthRef[] }) {
    const chosen = { mode, from, only, ...next };
    onChange(
      chosen.mode === "every"
        ? { every: true }
        : parseBillMonths(chosen.mode === "from" ? { from: chosen.from } : { only: chosen.only }),
    );
  }
  function pick(next: Mode) {
    setMode(next);
    report({ mode: next });
  }
  function start(next: MonthRef) {
    setFrom(next);
    report({ from: next });
  }
  function toggle(month: number) {
    const at = { year, month };
    const next = only.some((m) => sameMonth(m, at)) ? only.filter((m) => !sameMonth(m, at)) : [...only, at];
    setOnly(next);
    report({ only: next });
  }

  const newest = Math.max(now.year + 1, from.year, ...only.map((m) => m.year));
  const oldest = Math.min(now.year - 9, from.year, ...only.map((m) => m.year));
  const years = Array.from({ length: newest - oldest + 1 }, (_, i) => newest - i);
  const yearOptions = years.map((y) => (
    <option key={y} value={y}>
      {y}
    </option>
  ));
  const ticked = parseBillMonths({ only });

  return (
    <fieldset className="rounded-tile border border-line-9 bg-white px-3.5 pt-2.5 pb-1.5">
      <legend className="sr-only">Which months is this bill for?</legend>
      <p aria-hidden="true" className="text-[13px] font-semibold">
        Which months is it for?
      </p>

      <Choice name={id} checked={mode === "from"} onPick={() => pick("from")} label="From one month on">
        <div className="flex flex-wrap items-center gap-2">
          <Select
            fit
            aria-label="Starting month"
            className="min-w-[132px]"
            value={from.month}
            onChange={(e) => start({ ...from, month: Number(e.target.value) })}
          >
            {MONTH_NAMES.map((name, i) => (
              <option key={name} value={i + 1}>
                {name}
              </option>
            ))}
          </Select>
          <Select
            fit
            aria-label="Starting year"
            value={from.year}
            onChange={(e) => start({ ...from, year: Number(e.target.value) })}
          >
            {yearOptions}
          </Select>
          <span className="text-[13px] text-muted">and every month after</span>
        </div>
      </Choice>

      <Choice name={id} checked={mode === "only"} onPick={() => pick("only")} label="Only the months I pick">
        <div className="mb-2.5 flex flex-wrap items-center gap-x-3 gap-y-1.5">
          <Select fit aria-label="Year to pick months in" value={year} onChange={(e) => setYear(Number(e.target.value))}>
            {yearOptions}
          </Select>
          <span role="status" className="text-[13px] text-muted">
            {ticked ? billMonthsLabel(ticked) : "Pick at least one month."}
          </span>
        </div>
        <div className="grid grid-cols-4 gap-2 sm:grid-cols-6">
          {MONTH_NAMES.map((name, i) => {
            const on = only.some((m) => sameMonth(m, { year, month: i + 1 }));
            return (
              <button
                key={name}
                type="button"
                aria-pressed={on}
                aria-label={`${name} ${year}`}
                onClick={() => toggle(i + 1)}
                className={cn(
                  "min-h-11 cursor-pointer rounded-field border text-[13.5px] font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand",
                  on
                    ? "border-brand/40 bg-brand-tint text-brand-deep"
                    : "border-line-13 bg-white text-muted hover:border-line-20",
                )}
              >
                {name.slice(0, 3)}
              </button>
            );
          })}
        </div>
      </Choice>

      <Choice name={id} checked={mode === "every"} onPick={() => pick("every")} label="Every month, all previous ones too">
        <p className="text-[13px] text-muted">Earlier months show as still to record until you fill them in.</p>
      </Choice>
    </fieldset>
  );
}

function Choice({
  name,
  checked,
  onPick,
  label,
  children,
}: {
  name: string;
  checked: boolean;
  onPick: () => void;
  label: string;
  children: ReactNode;
}) {
  return (
    <div className="border-line-5 not-last:border-b">
      <label className="flex min-h-11 cursor-pointer items-center gap-2.5 text-sm font-medium">
        <input type="radio" name={name} checked={checked} onChange={onPick} className="size-4 shrink-0 accent-brand" />
        {label}
      </label>
      {checked ? <div className="pb-3.5 sm:pl-[26px]">{children}</div> : null}
    </div>
  );
}
