import { cn } from "@/lib/cn";
import { HOUSE_CONFIG } from "@/lib/config";
import { formatAmount } from "@/lib/format";
import { change } from "@/lib/sheet";

/**
 * How a figure moved from the year before: an arrow, the difference in taka,
 * and the percentage.
 *
 * Colour says whether the move was good, not which way it went — rent and
 * profit going up is green, bills going up is not — and the arrow carries the
 * direction, so the badge never relies on colour alone.
 */
export function ChangeBadge({
  now,
  before,
  goodWhen,
  against,
  className,
}: {
  now: number;
  before: number;
  /** Which way is good news for this figure. */
  goodWhen: "up" | "down";
  /** What it is compared with, for screen readers, e.g. "Jan–Nov 2025". */
  against: string;
  className?: string;
}) {
  const c = change(now, before);
  const good = c.direction !== "same" && c.direction === goodWhen;
  const tone =
    c.direction === "same"
      ? "bg-chip text-slate"
      : good
        ? "bg-brand-tint text-brand-deep"
        : "bg-rose-tint text-rose-ink";
  const sign = c.direction === "up" ? "+" : c.direction === "down" ? "−" : "";

  return (
    <span
      className={cn(
        "num inline-flex items-center gap-[5px] rounded-full px-[8px] py-[2px] text-[12px] font-medium",
        tone,
        className,
      )}
    >
      {c.direction === "same" ? null : (
        <svg viewBox="0 0 10 10" aria-hidden="true" className="size-[9px]">
          <path
            d={c.direction === "up" ? "M5 1.5 9 8H1z" : "M5 8.5 1 2h8z"}
            fill="currentColor"
          />
        </svg>
      )}
      <span aria-hidden="true">
        {c.direction === "same"
          ? "No change"
          : `${sign}${formatAmount(Math.abs(c.amount), HOUSE_CONFIG.currency)}${c.percent === null ? "" : ` · ${sign}${Math.abs(c.percent)}%`}`}
      </span>
      <span className="sr-only">
        {c.direction === "same"
          ? `No change from ${against}.`
          : `${c.direction === "up" ? "Up" : "Down"} ${formatAmount(Math.abs(c.amount), HOUSE_CONFIG.currency)}${c.percent === null ? "" : `, ${Math.abs(c.percent)} percent`} on ${against}.`}
      </span>
    </span>
  );
}
