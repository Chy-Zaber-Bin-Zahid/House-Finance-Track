"use client";

import { ChangeBadge } from "@/components/change-badge";
import type { Totals, YearOnYear } from "@/lib/api";
import { cn } from "@/lib/cn";
import { HOUSE_CONFIG } from "@/lib/config";
import { formatAmount } from "@/lib/format";
import { periodLabel } from "@/lib/sheet";

function Stat({
  label,
  hint,
  value,
  tone,
  extra,
}: {
  label: string;
  /** The plain-words name beside the accountant's one. */
  hint: string;
  value: string;
  /** A text colour for the figure, when it says something. */
  tone?: string;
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
          tone,
        )}
      >
        {value}
      </div>
      {extra ? <div className="mt-2.5 hidden sm:block">{extra}</div> : null}
    </div>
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

/** The year's three totals, each against the year before. The charts are on Analytics. */
export function YearOverview({
  totals,
  comparison,
}: {
  totals: Totals;
  /** This year beside the one before, when the one before has figures. */
  comparison?: YearOnYear | null;
}) {
  const currency = HOUSE_CONFIG.currency;
  const loss = totals.kept < 0;

  return (
    <div className="mb-6 grid grid-cols-1 gap-3 sm:grid-cols-3 sm:gap-4">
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
        label={loss ? "Loss" : "Profit"}
        hint={loss ? "bills came to more than rent" : "what you kept"}
        value={formatAmount(totals.kept, currency)}
        tone={loss ? "text-rose-ink" : "text-brand"}
        extra={badge(comparison, "kept", "up")}
      />
    </div>
  );
}
