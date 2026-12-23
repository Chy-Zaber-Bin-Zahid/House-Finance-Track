"use client";

import Link from "next/link";
import { AmountCell } from "@/components/amount-cell";
import { ChevronRightIcon, PaidTickIcon } from "@/components/icons";
import { MonthList } from "@/components/month-list";
import { Card, PendingRing, UpcomingDot } from "@/components/ui";
import { cn } from "@/lib/cn";
import { HOUSE_CONFIG } from "@/lib/config";
import { formatAmount } from "@/lib/format";
import { MONTH_NAMES } from "@/lib/seed";
import type { Sheet, Totals } from "@/lib/api";
import { billTypeTotal, monthBillTotal, monthRentTotal, unitTotal } from "@/lib/sheet";

const th =
  "border-b border-line-9 px-[11px] py-[9px] text-[11.5px] font-medium text-muted whitespace-nowrap";
const td = "p-[11px] text-sm";
const groupTh = "text-center text-[11px] tracking-[0.08em] text-muted-2 uppercase";
const totalCol = "num bg-zebra text-right font-semibold";
const footTd = "border-t border-line-9 p-[11px] text-sm";

export function YearSheet({
  sheet,
  totals,
  currentMonth = null,
}: {
  sheet: Sheet;
  totals: Totals;
  /** 1–12 when this is the running year, so "now" is marked on the sheet. */
  currentMonth?: number | null;
}) {
  const currency = HOUSE_CONFIG.currency;
  const billCount = sheet.billTypes.length;
  const handoverUnits = new Set(sheet.handovers.map((h) => h.unitId));

  return (
    <Card className="overflow-hidden p-0">
      {/* What this is, how to use it, and what the marks mean — above the
       * figures, where it is read before them rather than after. */}
      <div className="flex flex-wrap items-baseline gap-x-5 gap-y-1.5 border-b border-line-7 px-4 py-3.5 lg:px-5">
        <div>
          <h2 className="text-[15px] font-semibold">The sheet</h2>
          <p className="text-[12.5px] text-muted">
            Every month of {sheet.year}.{" "}
            <span className="lg:hidden">Tap a month to see each bill and rent, or Total to fill in one of them for the whole year.</span>
            <span className="hidden lg:inline">Click a month to fill it in, or a bill or unit to fill in its whole year.</span>
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 sm:ml-auto text-[12.5px] text-muted">
          <span className="flex items-center gap-1.5">
            <PaidTickIcon />
            Paid
          </span>
          <span className="flex items-center gap-1.5">
            <PendingRing />
            Pending
          </span>
          <span className="flex items-center gap-1.5">
            <UpcomingDot />
            Upcoming
          </span>
        </div>
      </div>
      <div className="lg:hidden">
        {/* Keyed by year, so months opened in one year are not left open in the next. */}
        <MonthList key={sheet.year} sheet={sheet} totals={totals} currentMonth={currentMonth} />
      </div>
      <div className="relative hidden overflow-x-auto lg:block">
        <table className="w-full min-w-[920px] border-collapse">
          <caption className="sr-only">
            Bills paid and rent collected for every month of {sheet.year}
          </caption>
          <thead>
            <tr>
              <th
                scope="col"
                rowSpan={2}
                className={cn(th, "sticky left-0 z-10 w-28 bg-surface pl-5 text-left align-bottom")}
              >
                Month
              </th>
              <th
                scope="colgroup"
                colSpan={Math.max(1, billCount) + 1}
                className={cn(th, groupTh, "border-l border-line-7")}
              >
                Bills
              </th>
              <th
                scope="colgroup"
                colSpan={sheet.units.length + 1}
                className={cn(th, groupTh)}
              >
                Rent
              </th>
            </tr>
            <tr>
              {sheet.billTypes.map((bill, i) => (
                <th
                  key={bill.id}
                  scope="col"
                  className={cn(th, "text-right", i === 0 && "border-l border-line-7")}
                >
                  <ColumnLink year={sheet.year} to={`bill/${bill.id}`} name={bill.name} />
                  {!bill.active ? <span className="ml-1 text-muted-2">(retired)</span> : null}
                </th>
              ))}
              {billCount === 0 ? <th className={cn(th, "border-l border-line-7")} /> : null}
              <th scope="col" className={cn(th, "border-r border-line-7 text-right")}>
                Total
              </th>
              {sheet.units.map((unit) => (
                <th key={unit.id} scope="col" className={cn(th, "text-right")}>
                  <ColumnLink year={sheet.year} to={`unit/${unit.id}`} name={unit.label} />
                  {handoverUnits.has(unit.id) ? (
                    <span
                      title="More than one tenancy this year"
                      className="ml-1 text-muted-2"
                      aria-label="changed hands this year"
                    >
                      ↹
                    </span>
                  ) : null}
                </th>
              ))}
              <th scope="col" className={cn(th, "pr-5 text-right")}>
                Total
              </th>
            </tr>
          </thead>

          <tbody>
            {sheet.months.map((row, i) => (
              <tr
                key={row.month}
                className={cn(
                  "group transition-colors hover:bg-hover-row",
                  i < sheet.months.length - 1 && "border-b border-line-5",
                )}
              >
                {/* Stays put if a house with many units outgrows the window and
                 * the figures have to scroll, so a row never loses its month. */}
                <th
                  scope="row"
                  className={cn(td, "sticky left-0 z-10 bg-surface py-0 pl-5 text-left font-medium")}
                >
                  <Link
                    href={`/month/${sheet.year}/${row.month}`}
                    className={cn(
                      "flex min-h-11 items-center gap-1.5 hover:text-brand",
                      row.month === currentMonth ? "text-brand-deep" : "text-ink",
                    )}
                  >
                    {MONTH_NAMES[row.month - 1]}
                    {row.month === currentMonth ? (
                      <span className="rounded-full bg-brand-tint px-1.5 py-px text-[10.5px] font-semibold text-brand-deep">
                        now
                      </span>
                    ) : null}
                    <ChevronRightIcon className="size-3 text-chevron transition-colors group-hover:text-brand" />
                  </Link>
                </th>

                {sheet.billTypes.map((bill, k) => (
                  <td
                    key={bill.id}
                    className={cn(td, "num text-right", k === 0 && "border-l border-line-7")}
                  >
                    <AmountCell cell={row.bills[bill.id]} currency={currency} />
                  </td>
                ))}
                {billCount === 0 ? <td className={cn(td, "border-l border-line-7")} /> : null}
                <td className={cn(td, totalCol, "border-r border-line-7")}>
                  {formatAmount(monthBillTotal(row), currency)}
                </td>

                {sheet.units.map((unit) => (
                  <td key={unit.id} className={cn(td, "num text-right")}>
                    <AmountCell
                      cell={row.rent[unit.id]}
                      currency={currency}
                      vacant={row.rent[unit.id].tenantName === null}
                    />
                  </td>
                ))}
                <td className={cn(td, totalCol, "pr-5")}>
                  {formatAmount(monthRentTotal(row), currency)}
                </td>
              </tr>
            ))}
          </tbody>

          <tfoot>
            <tr>
              <th scope="row" className={cn(footTd, "sticky left-0 z-10 bg-surface pl-5 text-left font-semibold")}>
                Total individual
              </th>
              {sheet.billTypes.map((bill, i) => (
                <td
                  key={bill.id}
                  className={cn(footTd, "num text-right font-semibold", i === 0 && "border-l border-line-7")}
                >
                  {formatAmount(billTypeTotal(sheet, bill.id), currency)}
                </td>
              ))}
              {billCount === 0 ? <td className={cn(footTd, "border-l border-line-7")} /> : null}
              <td className={cn(footTd, totalCol, "border-r border-line-7")}>
                {formatAmount(totals.bills, currency)}
              </td>
              {sheet.units.map((unit) => (
                <td key={unit.id} className={cn(footTd, "num text-right font-semibold")}>
                  {formatAmount(unitTotal(sheet, unit.id), currency)}
                </td>
              ))}
              <td className={cn(footTd, totalCol, "pr-5")}>{formatAmount(totals.rent, currency)}</td>
            </tr>
          </tfoot>
        </table>
      </div>
    </Card>
  );
}

/** A column's heading, which opens that one bill or unit for all twelve months. */
function ColumnLink({ year, to, name }: { year: number; to: string; name: string }) {
  return (
    <Link
      href={`/fill/${year}/${to}`}
      title={`Fill in ${name} for all of ${year}`}
      className="underline decoration-line-22 underline-offset-[3px] hover:text-brand hover:decoration-brand focus-visible:outline-2 focus-visible:outline-brand"
    >
      {name}
    </Link>
  );
}
