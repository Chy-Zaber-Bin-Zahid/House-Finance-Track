import { PaidTickIcon } from "@/components/icons";
import { PendingRing, UpcomingDot } from "@/components/ui";
import { STATUS_LABEL, type EntryStatus } from "@/lib/api";
import { formatAmount } from "@/lib/format";
import { showsTick } from "@/lib/sheet";

/** One money cell in the year sheet: its marker, then its amount. */
export function AmountCell({
  cell,
  currency,
  vacant = false,
}: {
  cell: { amount: number; status: EntryStatus; untracked?: true };
  currency: string;
  /**
   * A unit nobody was renting that month. It has no tenancy to hold a status,
   * so it shows a bare zero — the way the owner's sheet shows "0, Paid" for a
   * month nothing was owed — rather than an "upcoming" dot that would claim
   * rent is still to come.
   */
  vacant?: boolean;
}) {
  /* A month this bill is not for. A dash, not a zero: nothing was paid and nothing is missing. */
  if (cell.untracked) {
    return (
      <span className="text-muted-2">
        <span aria-hidden="true">–</span>
        <span className="sr-only">Not for this month</span>
      </span>
    );
  }

  return (
    <span className="inline-flex items-center justify-end gap-[7px]">
      {!vacant && showsTick(cell) ? <PaidTickIcon /> : null}
      {!vacant && cell.status === "pending" ? <PendingRing /> : null}
      {!vacant && cell.status === "upcoming" ? <UpcomingDot /> : null}
      <span className={cell.amount === 0 ? "text-muted" : "text-ink"}>
        {formatAmount(cell.amount, currency)}
      </span>
      <span className="sr-only">{vacant ? "Nobody renting" : STATUS_LABEL[cell.status]}</span>
    </span>
  );
}
