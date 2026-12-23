"use client";

import { ChangeBadge } from "@/components/change-badge";
import { Button, Card, Pill } from "@/components/ui";
import type { YearOnYear } from "@/lib/api";
import { cn } from "@/lib/cn";
import { HOUSE_CONFIG } from "@/lib/config";
import { formatAmount } from "@/lib/format";
import { periodLabel } from "@/lib/sheet";

/** "so far · Jan–Nov 2026 · vs Jan–Nov 2025" — what a row's figures cover, and what they are held against. */
function covers(row: YearOnYear): string {
  const span = !row.partial
    ? "full year"
    : row.throughMonth < 12
      ? `so far · ${periodLabel(row.year, row.throughMonth)}`
      : "so far";
  return row.previous ? `${span} · vs ${periodLabel(row.year - 1, row.throughMonth)}` : span;
}

const FIGURES = [
  { key: "rent", label: "Revenue", goodWhen: "up" },
  { key: "bills", label: "Cost", goodWhen: "down" },
  { key: "kept", label: "Profit", goodWhen: "up" },
] as const;

const th = "px-4 py-[10px] text-left text-[11.5px] font-medium text-muted whitespace-nowrap";

/**
 * Every year side by side — revenue (rent in), cost (bills out) and profit
 * (what was kept) — each against the year before, newest first. A row opens
 * that year's sheet above.
 */
export function YearByYear({
  history,
  selected,
  onSelect,
}: {
  history: YearOnYear[];
  selected: number;
  onSelect: (year: number) => void;
}) {
  const currency = HOUSE_CONFIG.currency;
  const rows = [...history].reverse();

  return (
    <Card className="mt-8 overflow-hidden p-0">
      <div className="px-4 pt-[18px] pb-3 md:px-5">
        <h2 className="text-[17px] font-semibold">Year by year</h2>
        <p className="mt-1 text-[13px] text-muted">
          Each year against the one before. The year still running is compared with the same months of
          last year, so a part-year never looks like a fall just for being shorter.
        </p>
      </div>
      {/* On a phone each year is its own block, with nothing off the edge. */}
      <ul className="border-t border-line-7 md:hidden">
        {rows.map((row) => (
          <li
            key={row.year}
            className={cn("border-b border-line-7 px-4 py-3.5 last:border-b-0", row.year === selected && "bg-brand-wash")}
          >
            <div className="mb-1.5 flex min-h-9 items-center justify-between gap-3">
              <div className="min-w-0">
                <h3 className="text-[16px] leading-tight font-semibold">{row.year}</h3>
                <p className="text-[12px] text-muted-2">{covers(row)}</p>
              </div>
              {row.year === selected ? (
                <Pill className="shrink-0 bg-brand-tint text-brand-deep">Showing</Pill>
              ) : (
                <Button size="sm" className="min-h-11 shrink-0" onClick={() => onSelect(row.year)}>
                  Show {row.year}
                </Button>
              )}
            </div>
            <dl>
              {FIGURES.map(({ key, label, goodWhen }) => (
                <div key={key} className="flex min-h-9 flex-wrap items-center gap-x-2.5 gap-y-1 py-1">
                  <dt className="w-[58px] text-[13px] text-muted">
                    {key === "kept" && row.totals.kept < 0 ? "Loss" : label}
                  </dt>
                  <dd className="contents">
                    {row.previous ? (
                      <ChangeBadge
                        now={row.totals[key]}
                        before={row.previous[key]}
                        goodWhen={goodWhen}
                        against={periodLabel(row.year - 1, row.throughMonth)}
                      />
                    ) : null}
                    <span
                      className={cn(
                        "num ml-auto text-[15px] font-semibold",
                        key === "kept" && row.totals.kept < 0 && "text-rose-ink",
                      )}
                    >
                      {formatAmount(row.totals[key], currency)}
                    </span>
                  </dd>
                </div>
              ))}
            </dl>
          </li>
        ))}
      </ul>
      <div className="relative hidden overflow-x-auto md:block">
        <table className="w-full border-collapse">
          <thead>
            <tr className="border-y border-line-7">
              <th scope="col" className={cn(th, "pl-5")}>
                Year
              </th>
              <th scope="col" className={th}>
                Revenue <span className="font-normal text-muted-2">· rent in</span>
              </th>
              <th scope="col" className={th}>
                Cost <span className="font-normal text-muted-2">· bills out</span>
              </th>
              <th scope="col" className={cn(th, "pr-5")}>
                Profit <span className="font-normal text-muted-2">· kept</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row, i) => {
              const against = row.previous ? periodLabel(row.year - 1, row.throughMonth) : null;
              const cell = (value: number, before: number | undefined, goodWhen: "up" | "down") => (
                <div className="flex flex-col items-start gap-1">
                  <span className={cn("num text-[15px] font-semibold", value < 0 && "text-rose-ink")}>
                    {formatAmount(value, currency)}
                  </span>
                  {before === undefined || against === null ? (
                    <span className="text-[12px] text-muted-2">First year</span>
                  ) : (
                    <ChangeBadge now={value} before={before} goodWhen={goodWhen} against={against} />
                  )}
                </div>
              );
              return (
                <tr
                  key={row.year}
                  className={cn(
                    "cursor-pointer transition-colors hover:bg-hover-row",
                    i < rows.length - 1 && "border-b border-line-5",
                    row.year === selected && "bg-brand-wash",
                  )}
                  onClick={() => onSelect(row.year)}
                >
                  <th scope="row" className="px-4 py-3 pl-5 text-left align-top">
                    <button
                      type="button"
                      className="cursor-pointer text-[15px] font-semibold text-ink hover:text-brand"
                      onClick={(e) => {
                        e.stopPropagation();
                        onSelect(row.year);
                      }}
                      aria-current={row.year === selected ? "true" : undefined}
                    >
                      {row.year}
                    </button>
                    <div className="text-[12px] font-normal text-muted-2">{covers(row)}</div>
                  </th>
                  <td className="px-4 py-3 align-top">{cell(row.totals.rent, row.previous?.rent, "up")}</td>
                  <td className="px-4 py-3 align-top">{cell(row.totals.bills, row.previous?.bills, "down")}</td>
                  <td className="px-4 py-3 pr-5 align-top">{cell(row.totals.kept, row.previous?.kept, "up")}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </Card>
  );
}
