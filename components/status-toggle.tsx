"use client";

import { ENTRY_STATUSES, STATUS_LABEL, type EntryStatus } from "@/lib/api";
import { cn } from "@/lib/cn";

const base =
  "cursor-pointer rounded-field border px-[11px] py-[7px] text-[13px] font-medium transition-colors focus-visible:outline-2 focus-visible:outline-brand focus-visible:outline-offset-2 disabled:cursor-not-allowed disabled:opacity-50";
const idle = "border-line-13 bg-white text-muted hover:border-line-20";

const PRESSED: Record<EntryStatus, string> = {
  paid: "border-brand/30 bg-brand-tint text-brand-deep",
  pending: "border-rose/40 bg-rose-tint text-rose-ink",
  upcoming: "border-amber/45 bg-amber-tint text-amber-ink",
};

export function StatusToggle({
  value,
  onChange,
  label,
  disabled = false,
  className,
}: {
  value: EntryStatus;
  onChange: (status: EntryStatus) => void;
  /** Names what is being marked, for people on a screen reader. */
  label: string;
  disabled?: boolean;
  className?: string;
}) {
  return (
    /*
     * Three equal buttons filling the width, until the surrounding container
     * is wide enough for them to sit at their natural size beside the amount.
     * With no container around it, it simply stays three equal buttons.
     */
    <div
      role="group"
      aria-label={`${label} status`}
      className={cn("grid shrink-0 grid-cols-3 gap-1.5 @md:flex", className)}
    >
      {/* Paid stays first, where it has always been, so a thumb that knows
       * the old two-button toggle still lands on it. */}
      {ENTRY_STATUSES.map((status) => (
        <button
          key={status}
          type="button"
          aria-pressed={value === status}
          disabled={disabled}
          onClick={() => onChange(status)}
          className={cn(base, value === status ? PRESSED[status] : idle)}
        >
          {STATUS_LABEL[status]}
        </button>
      ))}
    </div>
  );
}
