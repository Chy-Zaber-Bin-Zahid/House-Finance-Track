"use client";

import { useRef, type KeyboardEvent, type ReactNode } from "react";
import { UpcomingDot } from "@/components/ui";
import { cn } from "@/lib/cn";
import { MONTH_NAMES } from "@/lib/seed";
import { compactAmount } from "@/lib/sheet";

export type Domain = { min: number; max: number; ticks: number[] };

const MONTHS = Array.from({ length: 12 }, (_, i) => i + 1);

/** How far up the plot a value sits, 0–100. */
export function heightOf(value: number, domain: Domain): number {
  return ((value - domain.min) / (domain.max - domain.min)) * 100;
}

/**
 * One bar, standing on the zero line or hanging from it. It fills the width of
 * whatever holds it, so a pair can sit side by side.
 */
export function Bar({ value, domain, tone }: { value: number; domain: Domain; tone: string }) {
  if (value === 0) return null;
  const zero = heightOf(0, domain);
  const end = heightOf(value, domain);
  return (
    <span
      aria-hidden="true"
      className={cn("absolute inset-x-0 block min-h-[3px]", value > 0 ? "rounded-t-[4px]" : "rounded-b-[4px]", tone)}
      style={
        value > 0
          ? { bottom: `${zero}%`, height: `${end - zero}%` }
          : { top: `${100 - zero}%`, height: `${zero - end}%` }
      }
    />
  );
}

/**
 * Twelve months across, amounts up the side.
 *
 * Every month is a full-height target, so a thumb never has to land on a bar.
 * Pointing at, tapping or arrowing to one picks it, and the picked month's
 * figures are written out beside the chart — not in a bubble over it, which a
 * finger covers on the very screen that needs it most.
 */
export function MonthPlot({
  label,
  domain,
  month,
  onMonth,
  describe,
  column,
  overlay,
  currentMonth = null,
  height = "h-[176px]",
  axis = true,
}: {
  label: string;
  domain: Domain;
  /** The picked month, 1–12. */
  month: number;
  onMonth: (month: number) => void;
  /** The month's figures in words, for a screen reader. */
  describe: (month: number) => string;
  column?: (month: number) => ReactNode;
  /** Drawn across all twelve columns, for a line. */
  overlay?: ReactNode;
  currentMonth?: number | null;
  height?: string;
  axis?: boolean;
}) {
  const plot = useRef<HTMLDivElement>(null);
  const at = (value: number) => `${heightOf(value, domain)}%`;

  /* One stop in the tab order for the whole chart; the arrows move inside it. */
  function onKeyDown(event: KeyboardEvent) {
    const to = { ArrowLeft: month - 1, ArrowRight: month + 1, Home: 1, End: 12 }[event.key];
    if (to === undefined) return;
    event.preventDefault();
    const next = Math.min(12, Math.max(1, to));
    onMonth(next);
    plot.current?.querySelector<HTMLButtonElement>(`[data-month="${next}"]`)?.focus();
  }

  return (
    <div className="flex gap-2">
      {axis ? (
        <div aria-hidden="true" className={cn("relative w-9 shrink-0", height)}>
          {domain.ticks.map((tick) => (
            <span
              key={tick}
              className="num absolute right-0 translate-y-1/2 text-[11px] leading-none text-muted-2"
              style={{ bottom: at(tick) }}
            >
              {compactAmount(tick)}
            </span>
          ))}
        </div>
      ) : null}

      <div className="min-w-0 flex-1">
        <div className={cn("relative", height)}>
          {(axis ? domain.ticks : [0]).map((tick) => (
            <i
              key={tick}
              aria-hidden="true"
              className={cn(
                "pointer-events-none absolute inset-x-0 block border-t",
                tick === 0 ? "border-line-22" : "border-line-7",
              )}
              style={{ bottom: at(tick) }}
            />
          ))}
          <div ref={plot} role="group" aria-label={label} onKeyDown={onKeyDown} className="absolute inset-0 flex">
            {MONTHS.map((m) => (
              <button
                key={m}
                type="button"
                data-month={m}
                tabIndex={m === month ? 0 : -1}
                aria-pressed={m === month}
                aria-label={`${MONTH_NAMES[m - 1]}: ${describe(m)}`}
                onPointerEnter={() => onMonth(m)}
                onFocus={() => onMonth(m)}
                onClick={() => onMonth(m)}
                className={cn(
                  "relative flex min-w-0 flex-1 cursor-pointer justify-center gap-[2px] rounded-[6px] transition-colors focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-brand",
                  m === month && "bg-ink/6",
                )}
              >
                {column?.(m)}
              </button>
            ))}
          </div>
          {overlay ? <div className="pointer-events-none absolute inset-0">{overlay}</div> : null}
        </div>

        <div aria-hidden="true" className="mt-2 flex">
          {MONTHS.map((m) => (
            <span
              key={m}
              className={cn(
                "min-w-0 flex-1 text-center text-[11px] whitespace-nowrap",
                m === month ? "font-semibold text-ink" : "font-medium text-muted-2",
              )}
            >
              {axis ? (
                <>
                  <span className="sm:hidden">{MONTH_NAMES[m - 1][0]}</span>
                  <span className="hidden sm:inline">{MONTH_NAMES[m - 1].slice(0, 3)}</span>
                </>
              ) : (
                MONTH_NAMES[m - 1][0]
              )}
              {m === currentMonth ? <span className="mx-auto mt-1 block h-[3px] w-3 rounded-full bg-brand" /> : null}
            </span>
          ))}
        </div>
      </div>
    </div>
  );
}

/** Where a bar sits inside its month: a slim slot, capped so it never turns into a block. */
export function BarSlot({ children, wide = false }: { children: ReactNode; wide?: boolean }) {
  return <span className={cn("relative block h-full max-w-[22px]", wide ? "w-[62%]" : "w-[38%]")}>{children}</span>;
}

/**
 * A line across the months, each point at the centre of its column, with a dot
 * on the picked one. `values` may stop short of December.
 */
export function MonthLine({
  values,
  domain,
  month,
  stroke,
  dot,
}: {
  values: number[];
  domain: Domain;
  month: number;
  /** A text colour class; the line is drawn in it. */
  stroke: string;
  dot: string;
}) {
  const x = (index: number) => ((index + 0.5) / 12) * 100;
  const picked = values[month - 1];
  return (
    <>
      <svg
        viewBox="0 0 100 100"
        preserveAspectRatio="none"
        aria-hidden="true"
        className={cn("absolute inset-0 size-full overflow-visible", stroke)}
      >
        <polyline
          points={values.map((v, i) => `${x(i)},${100 - heightOf(v, domain)}`).join(" ")}
          fill="none"
          stroke="currentColor"
          strokeWidth={2}
          strokeLinejoin="round"
          strokeLinecap="round"
          vectorEffect="non-scaling-stroke"
        />
      </svg>
      {picked === undefined ? null : (
        <i
          aria-hidden="true"
          className={cn("absolute block size-[10px] -translate-x-1/2 translate-y-1/2 rounded-full ring-2 ring-surface", dot)}
          style={{ left: `${x(month - 1)}%`, bottom: `${heightOf(picked, domain)}%` }}
        />
      )}
    </>
  );
}

/**
 * The picked month's figures, written out above its chart. Always there and
 * always the same height, so nothing shifts as the pointer moves along.
 */
export function MonthReadout({
  title,
  unfinished = false,
  items,
  action,
}: {
  title: string;
  /** Something in the month is not typed in yet, so its figures will still move. */
  unfinished?: boolean;
  items: { label: string; value: string; swatch?: string; tone?: string }[];
  action?: ReactNode;
}) {
  return (
    <div className="mb-5 rounded-tile border border-line-7 bg-white px-3.5 py-2.5 sm:flex sm:items-center sm:gap-6">
      <div className="mb-1.5 flex items-center justify-between gap-3 sm:mb-0 sm:w-[124px] sm:shrink-0">
        <span className="flex min-w-0 flex-wrap items-center gap-x-2">
          <span className="text-[13.5px] font-semibold whitespace-nowrap">{title}</span>
          {unfinished ? (
            <span className="flex items-center gap-1 text-[12px] text-muted">
              <UpcomingDot className="size-[7px]" />
              unfinished
            </span>
          ) : null}
        </span>
        {action ? <span className="sm:hidden">{action}</span> : null}
      </div>
      <dl className="grid flex-1 auto-cols-fr grid-flow-col gap-3">
        {items.map((item) => (
          <div key={item.label} className="min-w-0">
            <dt className="flex items-center gap-1.5 text-[12px] text-muted">
              {item.swatch ? (
                <i aria-hidden="true" className={cn("block h-[3px] w-3 shrink-0 rounded-full", item.swatch)} />
              ) : null}
              <span className="truncate">{item.label}</span>
            </dt>
            <dd className={cn("num text-[15px] font-semibold", item.tone)}>{item.value}</dd>
          </div>
        ))}
      </dl>
      {action ? <span className="hidden shrink-0 sm:block">{action}</span> : null}
    </div>
  );
}
