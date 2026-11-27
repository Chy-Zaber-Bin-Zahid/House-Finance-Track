"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { ChangeBadge } from "@/components/change-badge";
import { Card } from "@/components/ui";
import type { Sheet, Totals, YearOnYear } from "@/lib/api";
import { cn } from "@/lib/cn";
import { HOUSE_CONFIG } from "@/lib/config";
import { formatAmount } from "@/lib/format";
import { billTypeTotal, chartBars, compactAmount, niceScale, periodLabel, unitTotal } from "@/lib/sheet";

function Stat({
  label,
  hint,
  value,
  accent = false,
  extra,
}: {
  label: string;
  /** The plain-words name beside the accountant's one. */
  hint: string;
  value: string;
  accent?: boolean;
  /** Under the figure: how it moved from the year before. */
  extra?: React.ReactNode;
}) {
  return (
    /* A row on a phone — name and change on the left, figure on the right — so
     * all three fit above the fold; a tile from `sm` up. */
    <div className="flex min-w-0 items-center justify-between gap-3 rounded-tile border border-line-7 bg-white px-4 py-3 sm:block sm:px-5 sm:py-4">
      <div className="min-w-0 sm:contents">
        <div className="mb-1.5 text-[12.5px] font-medium text-muted">
          {label} <span className="font-normal text-muted-2">· {hint}</span>
        </div>
        {extra ? <div className="sm:hidden">{extra}</div> : null}
      </div>
      <div
        className={cn(
          "num shrink-0 text-right text-[22px] leading-none font-semibold tracking-[-0.028em] sm:text-left sm:text-[30px]",
          accent && "text-brand",
        )}
      >
        {value}
      </div>
      {extra ? <div className="mt-2.5 hidden sm:block">{extra}</div> : null}
    </div>
  );
}

/** One line of the hover readout: a short stroke of the series colour, then the figure. */
function Readout({ tone, label, value }: { tone: string; label: string; value: string }) {
  return (
    <span className="flex items-baseline justify-between gap-4">
      <span className="flex items-center gap-[7px] text-[11.5px] whitespace-nowrap text-muted">
        <i aria-hidden="true" className={cn("block h-[2.5px] w-3 rounded-full", tone)} />
        {label}
      </span>
      <span className="num text-[13px] font-semibold text-ink">{value}</span>
    </span>
  );
}

/** "+৳123,400 · +107%" against the year before, or nothing in a first year. */
function badge(comparison: YearOnYear | null | undefined, key: keyof Totals, goodWhen: "up" | "down") {
  if (!comparison?.previous) return null;
  const against = periodLabel(comparison.year - 1, comparison.throughMonth);
  return (
    <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
      <ChangeBadge
        now={comparison.totals[key]}
        before={comparison.previous[key]}
        goodWhen={goodWhen}
        against={against}
      />
      <span className="text-[12px] text-muted-2">vs {against}</span>
    </span>
  );
}

/**
 * A ranked breakdown: one labelled bar per bill or unit, with its amount and
 * its share of the whole written out, so nothing depends on reading a length.
 */
function Breakdown({
  title,
  caption,
  rows,
  tone,
}: {
  title: string;
  caption: string;
  rows: { name: string; amount: number }[];
  tone: string;
}) {
  const currency = HOUSE_CONFIG.currency;
  const total = rows.reduce((sum, r) => sum + r.amount, 0);
  const peak = Math.max(1, ...rows.map((r) => r.amount));
  const ranked = [...rows].sort((a, b) => b.amount - a.amount);

  return (
    <Card className="px-5 pt-[18px] pb-5">
      <h2 className="text-[15px] font-semibold">{title}</h2>
      <p className="mb-4 text-[12.5px] text-muted">{caption}</p>
      {total === 0 ? (
        <p className="text-[13px] text-muted-2">Nothing recorded yet this year.</p>
      ) : (
        <ul className="flex flex-col gap-3">
          {ranked.map((row) => (
            <li key={row.name}>
              <div className="mb-1.5 flex items-baseline justify-between gap-3 text-[13px]">
                <span className="font-medium">{row.name}</span>
                <span className="num text-muted">
                  <span className="font-semibold text-ink">{formatAmount(row.amount, currency)}</span>
                  {" · "}
                  {Math.round((row.amount / total) * 100)}%
                </span>
              </div>
              <div className="h-2 overflow-hidden rounded-full bg-chip" aria-hidden="true">
                <div
                  className={cn("h-full rounded-full", tone)}
                  style={{ width: `${Math.max(row.amount > 0 ? 2 : 0, (row.amount / peak) * 100)}%` }}
                />
              </div>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}

export function YearOverview({
  sheet,
  totals,
  comparison,
  currentMonth,
}: {
  sheet: Sheet;
  totals: Totals;
  /** This year beside the one before, when the one before has figures. */
  comparison?: YearOnYear | null;
  /** 1–12 when the sheet is the running year, so the chart can mark "now". */
  currentMonth: number | null;
}) {
  const router = useRouter();
  const currency = HOUSE_CONFIG.currency;
  const bars = chartBars(sheet);
  const scale = niceScale(Math.max(...bars.map((b) => Math.max(b.rent, b.bill))));
  const pct = (value: number) => `${(value / scale.max) * 100}%`;
  /* Which column the pointer — or the keyboard — is on. */
  const [active, setActive] = useState<number | null>(null);

  return (
    <>
      <div className="mb-5 grid grid-cols-1 gap-3 sm:grid-cols-3 sm:gap-4">
        <Stat
          label="Revenue"
          hint="rent collected"
          value={formatAmount(totals.rent, currency)}
          extra={badge(comparison, "rent", "up")}
        />
        <Stat
          label="Cost"
          hint="bills paid"
          value={formatAmount(totals.bills, currency)}
          extra={badge(comparison, "bills", "down")}
        />
        <Stat
          label="Profit"
          hint="what you kept"
          value={formatAmount(totals.kept, currency)}
          accent
          extra={badge(comparison, "kept", "up")}
        />
      </div>

      <Card className="mb-5 px-4 pt-[18px] pb-4 sm:px-6">
        <div className="mb-4 flex flex-wrap items-baseline gap-x-5 gap-y-1.5">
          <div>
            <h2 className="text-[15px] font-semibold">Month by month</h2>
            <p className="text-[12.5px] text-muted">
              Rent in beside bills out. Click a month to open it.
            </p>
          </div>
          <div className="ml-auto flex items-center gap-4 text-[12.5px] text-muted">
            <span className="flex items-center gap-[7px]">
              <i aria-hidden="true" className="block size-2.5 rounded-[3px] bg-brand" />
              Rent in
            </span>
            <span className="flex items-center gap-[7px]">
              <i aria-hidden="true" className="block size-2.5 rounded-[3px] bg-slate/55" />
              Bills out
            </span>
          </div>
        </div>

        <div className="flex gap-2">
          {/* The scale: round numbers, so a bar's height can be read off. */}
          <div aria-hidden="true" className="relative h-[168px] w-9 shrink-0 text-right">
            {scale.ticks.map((tick) => (
              <span
                key={tick}
                className="num absolute right-0 translate-y-1/2 text-[11px] leading-none text-muted-2"
                style={{ bottom: pct(tick) }}
              >
                {tick === 0 ? "0" : compactAmount(tick)}
              </span>
            ))}
          </div>

          <div className="min-w-0 flex-1">
            <div className="relative h-[168px]">
              {scale.ticks.map((tick) => (
                <i
                  key={tick}
                  aria-hidden="true"
                  className={cn(
                    "pointer-events-none absolute inset-x-0 block border-t",
                    tick === 0 ? "border-line-16" : "border-dashed border-line-9",
                  )}
                  style={{ bottom: pct(tick) }}
                />
              ))}
              <div className="absolute inset-0 flex items-stretch gap-0.5 sm:gap-2">
                {bars.map((bar) => (
                  <button
                    key={bar.month}
                    type="button"
                    onClick={() => router.push(`/month/${sheet.year}/${bar.month}`)}
                    onPointerEnter={() => setActive(bar.month)}
                    onPointerLeave={() => setActive((m) => (m === bar.month ? null : m))}
                    onFocus={() => setActive(bar.month)}
                    onBlur={() => setActive((m) => (m === bar.month ? null : m))}
                    /* The readout is decorative: the same figures are on the
                     * sheet below, and this label is what a screen reader reads. */
                    aria-label={`${bar.short} ${sheet.year}: rent in ${formatAmount(bar.rent, currency)}, bills out ${formatAmount(bar.bill, currency)}, kept ${formatAmount(bar.rent - bar.bill, currency)}`}
                    className={cn(
                      "relative flex min-w-0 flex-1 cursor-pointer items-end justify-center gap-[2px] rounded-t-[6px] transition-colors focus-visible:outline-2 focus-visible:outline-brand focus-visible:outline-offset-2 sm:gap-1",
                      active === bar.month && "bg-brand/8",
                    )}
                  >
                    {active === bar.month ? (
                      <span
                        aria-hidden="true"
                        className={cn(
                          "pointer-events-none absolute top-0 z-10 w-[168px] rounded-tile border border-line-9 bg-canvas px-3 py-2.5 text-left shadow-card",
                          bar.month <= 3
                            ? "left-0"
                            : bar.month >= 10
                              ? "right-0"
                              : "left-1/2 -translate-x-1/2",
                        )}
                      >
                        <span className="mb-[7px] block text-[11.5px] font-medium text-muted-2">
                          {bar.short} {sheet.year}
                        </span>
                        <Readout tone="bg-brand" label="Rent in" value={formatAmount(bar.rent, currency)} />
                        <Readout tone="bg-slate/55" label="Bills out" value={formatAmount(bar.bill, currency)} />
                        <span className="mt-[7px] flex items-baseline justify-between gap-4 border-t border-line-7 pt-[7px]">
                          <span className="text-[11.5px] text-muted">Kept</span>
                          <span className="num text-[13px] font-semibold text-brand">
                            {formatAmount(bar.rent - bar.bill, currency)}
                          </span>
                        </span>
                      </span>
                    ) : null}
                    <span
                      className="block w-[42%] max-w-[26px] rounded-t-[4px] bg-brand"
                      style={{ height: pct(bar.rent), minHeight: bar.rent > 0 ? 3 : 0 }}
                    />
                    <span
                      className="block w-[42%] max-w-[26px] rounded-t-[4px] bg-slate/55"
                      style={{ height: pct(bar.bill), minHeight: bar.bill > 0 ? 3 : 0 }}
                    />
                  </button>
                ))}
              </div>
            </div>

            <div aria-hidden="true" className="mt-2 flex gap-0.5 sm:gap-2">
              {bars.map((bar) => (
                <span
                  key={bar.month}
                  className={cn(
                    "min-w-0 flex-1 text-center text-[11px] font-medium whitespace-nowrap sm:text-[11.5px]",
                    bar.month === currentMonth ? "text-brand-deep" : "text-muted-2",
                  )}
                >
                  <span className="sm:hidden">{bar.short[0]}</span>
                  <span className="hidden sm:inline">{bar.short}</span>
                  {bar.month === currentMonth ? (
                    <span className="mx-auto mt-1 block h-[3px] w-4 rounded-full bg-brand" />
                  ) : null}
                </span>
              ))}
            </div>
          </div>
        </div>
      </Card>

      <div className="mb-6 grid grid-cols-1 gap-5 md:grid-cols-2">
        <Breakdown
          title="Rent by unit"
          caption={`Which unit brought in what, ${sheet.year}.`}
          tone="bg-brand"
          rows={sheet.units.map((unit) => ({ name: unit.label, amount: unitTotal(sheet, unit.id) }))}
        />
        <Breakdown
          title="Where the bills went"
          caption={`Each bill's share of the year's cost, ${sheet.year}.`}
          tone="bg-slate/55"
          rows={sheet.billTypes.map((bill) => ({ name: bill.name, amount: billTypeTotal(sheet, bill.id) }))}
        />
      </div>
    </>
  );
}
