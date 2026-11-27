"use client";

import Link from "next/link";
import { useState } from "react";
import { useMe, useSheet, useUnlockYear } from "@/components/hooks";
import { useViewState } from "@/components/view-state";
import { Button, ButtonLink, Card, Loading, Notice, PageHeading, Select, TextLink } from "@/components/ui";
import { Attention } from "@/components/attention";
import { YearByYear } from "@/components/year-by-year";
import { YearOverview } from "@/components/year-overview";
import { YearSheet } from "@/components/year-sheet";
import { HOUSE_CONFIG } from "@/lib/config";
import { downloadCsv, sheetToCsv } from "@/lib/export";
import { formatAmount } from "@/lib/format";
import { ApiError } from "@/lib/api";
import { MONTH_NAMES } from "@/lib/seed";

export function YearScreen() {
  const year = useViewState((s) => s.year);
  const setYear = useViewState((s) => s.setYear);
  const { data, isPending, error, refetch } = useSheet(year);
  const { data: me } = useMe(year);
  const unlock = useUnlockYear();
  const [billName, setBillName] = useState("");

  const currency = HOUSE_CONFIG.currency;
  /* The server owns this rule and answers with its own clock. */
  const editable = me?.year?.editable ?? false;
  const canUnlock = me?.year?.canUnlock ?? false;
  const isCurrent = me?.year?.isCurrent ?? false;

  if (isPending) return <Loading label="Loading the sheet…" />;

  if (error) {
    return (
      <section aria-label="The year">
        <PageHeading title={`Bills and rent, ${year}`} />
        <Notice tone="error">
          {error instanceof ApiError ? error.message : "Could not load the sheet."}{" "}
          <button type="button" onClick={() => void refetch()} className="underline">
            Try again
          </button>
        </Notice>
      </section>
    );
  }

  const { sheet, totals, years, currentYear } = data;
  /* The running year is judged up to this month; a finished one in full. */
  const currentMonth = year === currentYear ? new Date().getMonth() + 1 : null;
  const throughMonth = year < currentYear ? 12 : currentMonth;
  const offered = [...new Set([currentYear, ...years, year])].sort((a, b) => b - a);

  return (
    <section aria-label="The year">
      <PageHeading
        title={`Overview, ${year}`}
        subtitle={
          year === currentYear
            ? "Rent in, bills out and what you kept — this year so far."
            : `Rent in, bills out and what you kept in ${year}.`
        }
        actions={
          <>
            <label className="sr-only" htmlFor="year-picker">
              Year
            </label>
            <Select
              id="year-picker"
              fit
              className="shrink-0"
              value={year}
              onChange={(e) => setYear(Number(e.target.value))}
            >
              {offered.map((y) => (
                <option key={y} value={y}>
                  {y}
                </option>
              ))}
            </Select>
            <Button onClick={() => downloadCsv(`bills-and-rent-${year}.csv`, sheetToCsv(sheet, currency))}>
              Export to Excel
            </Button>
            <ButtonLink
              variant="primary"
              href={`/month/${year}/${isCurrent ? new Date().getMonth() + 1 : 1}`}
            >
              {isCurrent ? `Record ${MONTH_NAMES[new Date().getMonth()]}` : "Open a month"}
            </ButtonLink>
          </>
        }
      />

      {!editable ? (
        <div className="mb-5">
          <Notice tone="info">
            {year} is read-only.{" "}
            {canUnlock ? (
              <button
                type="button"
                className="font-medium text-brand underline"
                onClick={() => unlock.mutate(year)}
                disabled={unlock.isPending}
              >
                {unlock.isPending ? "Unlocking…" : `Unlock ${year} for this session`}
              </button>
            ) : (
              "Ask the owner if something needs correcting."
            )}
          </Notice>
        </div>
      ) : null}

      {unlock.data?.relocked ? (
        <div className="mb-5">
          <Notice tone="info">
            {unlock.data.relocked} locked again — a session holds one unlocked year at a time, so
            opening {year} closed it. Another tab showing {unlock.data.relocked} will refuse saves
            until you unlock it there.
          </Notice>
        </div>
      ) : null}

      {unlock.error ? (
        <div className="mb-5">
          <Notice tone="error">
            {unlock.error instanceof ApiError ? unlock.error.message : "Could not unlock that year."}
          </Notice>
        </div>
      ) : null}

      {throughMonth ? <Attention sheet={sheet} throughMonth={throughMonth} /> : null}

      <YearOverview
        sheet={sheet}
        totals={totals}
        comparison={data.history.find((h) => h.year === year) ?? null}
        currentMonth={currentMonth}
      />
      <YearSheet sheet={sheet} totals={totals} currentMonth={currentMonth} />

      {sheet.units.length === 0 && sheet.billTypes.length === 0 ? (
        <Card className="mt-4 px-5 py-6">
          <p className="text-center text-[13px] text-muted">
            Nothing to show yet. Add a unit and a tenant on{" "}
            <TextLink href="/units">Units</TextLink>, and a bill on{" "}
            <TextLink href="/bills">Bills</TextLink>.
          </p>
        </Card>
      ) : null}


      {data.history.length > 1 ? (
        <YearByYear
          history={data.history}
          selected={year}
          onSelect={(picked) => {
            setYear(picked);
            window.scrollTo({ top: 0, behavior: "smooth" });
          }}
        />
      ) : null}

    </section>
  );
}
