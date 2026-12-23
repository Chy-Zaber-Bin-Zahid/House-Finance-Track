"use client";

import Link from "next/link";
import { useState } from "react";
import { ChevronDownIcon, ChevronRightIcon, PaidTickIcon } from "@/components/icons";
import { PendingRing, UpcomingDot } from "@/components/ui";
import type { Sheet } from "@/lib/api";
import { cn } from "@/lib/cn";
import { MONTH_NAMES } from "@/lib/seed";
import { openMonths } from "@/lib/sheet";

/** A backlog longer than this folds up: a reminder that fills the screen gets skipped. */
const SHOWN = 3;

/**
 * "What do I need to do?" answered at the top of the overview.
 *
 * Every month up to now that still has something unpaid, named — "Water,
 * Current" — and one click from the screen where it is recorded. Before this,
 * the only signal was a count ("8 cells are still upcoming") and the reader
 * had to scan the sheet for the dots themselves.
 */
export function Attention({ sheet, throughMonth }: { sheet: Sheet; throughMonth: number }) {
  const [all, setAll] = useState(false);
  /* Newest first: the month just gone is the one most likely wanted. */
  const open = openMonths(sheet, throughMonth).reverse();
  const older = open.length - SHOWN;
  const through = MONTH_NAMES[throughMonth - 1];

  if (open.length === 0) {
    return (
      <div className="mb-5 flex items-center gap-2.5 rounded-tile border border-brand/25 bg-brand-wash px-4 py-3 text-[13.5px] text-brand-deep">
        <PaidTickIcon className="size-4 shrink-0" />
        <span>
          <strong className="font-semibold">All caught up.</strong> Everything through {through} {sheet.year} is
          marked paid.
        </span>
      </div>
    );
  }

  return (
    <section
      aria-label="Needs attention"
      className="mb-5 rounded-tile border border-amber/40 bg-amber-tint/60 px-4 pt-3.5 pb-2 sm:px-5"
    >
      <h2 className="text-[14px] font-semibold text-amber-ink">
        Still to record or pay · {open.length} {open.length === 1 ? "month" : "months"}
      </h2>
      <ul className="mt-1.5 flex flex-col">
        {(all ? open : open.slice(0, SHOWN)).map((entry) => (
          <li key={entry.month} className="border-t border-amber/20 first:border-t-0">
            <Link
              href={`/month/${sheet.year}/${entry.month}`}
              className="group flex min-h-11 items-center gap-3 py-2 text-[13.5px]"
            >
              <span className="w-[86px] shrink-0 font-semibold text-ink">{MONTH_NAMES[entry.month - 1]}</span>
              <span className="flex min-w-0 flex-1 flex-wrap items-center gap-x-4 gap-y-1 text-ink">
                {entry.pending.length > 0 ? (
                  <span className="flex items-center gap-1.5">
                    <PendingRing />
                    <span>
                      <span className="text-muted">Pending:</span> {entry.pending.join(", ")}
                    </span>
                  </span>
                ) : null}
                {entry.upcoming.length > 0 ? (
                  <span className="flex items-center gap-1.5">
                    <UpcomingDot />
                    <span>
                      <span className="text-muted">Not recorded:</span> {entry.upcoming.join(", ")}
                    </span>
                  </span>
                ) : null}
              </span>
              <span className="flex shrink-0 items-center gap-1 font-medium text-brand-deep group-hover:underline">
                <span className="hidden sm:inline">Open</span>
                <ChevronRightIcon className="size-3.5" />
              </span>
            </Link>
          </li>
        ))}
      </ul>
      {older > 0 ? (
        <button
          type="button"
          aria-expanded={all}
          onClick={() => setAll((v) => !v)}
          className="flex min-h-11 w-full cursor-pointer items-center gap-1.5 border-t border-amber/20 text-[13.5px] font-medium text-amber-ink hover:underline focus-visible:outline-2 focus-visible:outline-brand"
        >
          {all ? "Show fewer" : `Show ${older} earlier ${older === 1 ? "month" : "months"}`}
          <ChevronDownIcon className={cn("size-3.5 transition-transform", all && "rotate-180")} />
        </button>
      ) : null}
    </section>
  );
}
