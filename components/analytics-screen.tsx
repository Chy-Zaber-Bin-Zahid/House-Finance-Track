"use client";

import { useState, type ReactNode } from "react";
import { Bar, BarSlot, MonthLine, MonthPlot, MonthReadout } from "@/components/charts";
import { useSheet } from "@/components/hooks";
import { Card, Empty, Loading, Notice, PageHeading, TextLink } from "@/components/ui";
import { useViewState } from "@/components/view-state";
import { YearPicker } from "@/components/year-picker";
import { ApiError, type Sheet, type SheetResponse, type YearOnYear } from "@/lib/api";
import { cn } from "@/lib/cn";
import { HOUSE_CONFIG } from "@/lib/config";
import { formatAmount } from "@/lib/format";
import { MONTH_NAMES } from "@/lib/seed";
import {
  billTypeTotal,
  chartBars,
  monthStatus,
  monthsWithFigures,
  niceDomain,
  periodLabel,
  runningKept,
  unitTotal,
  yearFacts,
} from "@/lib/sheet";

const money = (n: number) => formatAmount(n, HOUSE_CONFIG.currency);
/** A loss is written in rose as well as with its minus. */
const keptTone = (n: number) => (n < 0 ? "text-rose-ink" : undefined);

/**
 * The year as pictures.
 *
 * The overview is for figures; everything drawn lives here. One picked month is
 * shared by every chart on the page, so choosing September in one shows
 * September in all of them.
 */
export function AnalyticsScreen() {
  const year = useViewState((s) => s.year);
  const { data, isPending, error, refetch } = useSheet(year);

  if (isPending) return <Loading label="Loading the charts…" />;

  if (error) {
    return (
      <section aria-label="Analytics">
        <PageHeading title={`Analytics, ${year}`} />
        <Notice tone="error">
          {error instanceof ApiError ? error.message : "Could not load the charts."}{" "}
          <button type="button" onClick={() => void refetch()} className="underline">
            Try again
          </button>
        </Notice>
      </section>
    );
  }

  return (
    <section aria-label="Analytics">
      <PageHeading
        title={`Analytics, ${year}`}
        subtitle={
          <>
            The year in charts. The same figures as a table are on <TextLink href="/">Overview</TextLink>.
          </>
        }
        actions={<YearPicker years={data.years} currentYear={data.currentYear} />}
      />
      {monthsWithFigures(data.sheet).length === 0 ? (
        <Card>
          <Empty>Nothing recorded for {year} yet. Charts appear here once a month has figures.</Empty>
        </Card>
      ) : (
        /* Keyed by year, so a new year starts on its own latest month. */
        <Charts key={year} data={data} />
      )}
    </section>
  );
}

function Charts({ data }: { data: SheetResponse }) {
  const { sheet, history, currentYear } = data;
  const currentMonth = sheet.year === currentYear ? new Date().getMonth() + 1 : null;
  const [month, setMonth] = useState(() => monthsWithFigures(sheet).at(-1) ?? 1);

  const rows = chartBars(sheet).map((row) => ({ ...row, kept: row.rent - row.bill }));
  const picked = rows[month - 1];
  const plot = { month, onMonth: setMonth, currentMonth };
  const title = `${MONTH_NAMES[month - 1]} ${sheet.year}`;
  const unfinished = monthStatus(sheet, month) === "upcoming";
  const open = (
    <TextLink href={`/month/${sheet.year}/${month}`} aria-label={`Open ${title}`} className="text-[13px]">
      Open
    </TextLink>
  );

  const flow = niceDomain(rows.flatMap((r) => [r.rent, r.bill]));
  const kept = niceDomain(rows.map((r) => r.kept));

  return (
    <div className="flex flex-col gap-5">
      <Facts sheet={sheet} />

      <ChartCard
        title="Rent in and bills out"
        caption="Tap or point at a month to see its figures."
        legend={[
          { label: "Rent in", swatch: "bg-brand" },
          { label: "Bills out", swatch: "bg-cost" },
        ]}
      >
        <MonthReadout
          title={title}
          unfinished={unfinished}
          action={open}
          items={[
            { label: "Rent in", value: money(picked.rent), swatch: "bg-brand" },
            { label: "Bills out", value: money(picked.bill), swatch: "bg-cost" },
            { label: "Kept", value: money(picked.kept), tone: keptTone(picked.kept) },
          ]}
        />
        <MonthPlot
          {...plot}
          label={`Rent in and bills out, each month of ${sheet.year}`}
          domain={flow}
          height="h-[200px]"
          describe={(m) => `rent in ${money(rows[m - 1].rent)}, bills out ${money(rows[m - 1].bill)}`}
          column={(m) => (
            <>
              <BarSlot>
                <Bar value={rows[m - 1].rent} domain={flow} tone="bg-brand" />
              </BarSlot>
              <BarSlot>
                <Bar value={rows[m - 1].bill} domain={flow} tone="bg-cost" />
              </BarSlot>
            </>
          )}
        />
      </ChartCard>

      <div className="grid grid-cols-1 items-start gap-5 lg:grid-cols-2">
        <ChartCard
          title="Profit or loss each month"
          caption="Above the line, money was left over. Below it, the bills came to more than the rent."
        >
          <MonthReadout
            title={title}
            unfinished={unfinished}
            items={[
              {
                label: picked.kept < 0 ? "Loss" : "Profit",
                value: money(picked.kept),
                swatch: picked.kept < 0 ? "bg-rose" : "bg-brand",
                tone: keptTone(picked.kept),
              },
            ]}
          />
          <MonthPlot
            {...plot}
            label={`Profit or loss, each month of ${sheet.year}`}
            domain={kept}
            describe={(m) => `${rows[m - 1].kept < 0 ? "loss" : "profit"} ${money(rows[m - 1].kept)}`}
            column={(m) => (
              <BarSlot wide>
                <Bar value={rows[m - 1].kept} domain={kept} tone={rows[m - 1].kept < 0 ? "bg-rose" : "bg-brand"} />
              </BarSlot>
            )}
          />
        </ChartCard>

        <RunningTotal
          sheet={sheet}
          hasPrevious={data.years.includes(sheet.year - 1)}
          title={title}
          plot={plot}
          /* A running year's line stops at its last month with figures rather
           * than running flat to December as if nothing more were coming. */
          throughMonth={currentMonth === null ? 12 : (monthsWithFigures(sheet).at(-1) ?? 12)}
        />
      </div>

      {history.length > 1 ? <YearsCompared history={history} selected={sheet.year} /> : null}

      <div className="grid grid-cols-1 items-start gap-5 md:grid-cols-2">
        <Breakdown
          title="Rent by unit"
          caption={`What each unit brought in, ${sheet.year}.`}
          tone="bg-brand"
          rows={sheet.units.map((unit) => ({ id: unit.id, name: unit.label, amount: unitTotal(sheet, unit.id) }))}
        />
        <Breakdown
          title="Where the bills went"
          caption={`Each bill's share of the cost, ${sheet.year}.`}
          tone="bg-cost"
          rows={sheet.billTypes.map((bill) => ({ id: bill.id, name: bill.name, amount: billTypeTotal(sheet, bill.id) }))}
        />
      </div>

      <BillByBill sheet={sheet} plot={plot} />
    </div>
  );
}

type PlotState = { month: number; onMonth: (month: number) => void; currentMonth: number | null };

function ChartCard({
  title,
  caption,
  legend,
  children,
}: {
  title: string;
  caption: string;
  legend?: { label: string; swatch: string; line?: boolean }[];
  children: ReactNode;
}) {
  return (
    <Card className="px-4 pt-[18px] pb-4 sm:px-5">
      <div className="mb-4 flex flex-wrap items-start gap-x-6 gap-y-2">
        <div className="min-w-0 flex-1 basis-[230px]">
          <h2 className="text-[15px] font-semibold">{title}</h2>
          <p className="text-[12.5px] text-muted">{caption}</p>
        </div>
        {legend ? (
          <div className="flex items-center gap-4 text-[12.5px] text-muted">
            {legend.map((entry) => (
              <span key={entry.label} className="flex items-center gap-[7px]">
                <i aria-hidden="true" className={cn("block", entry.line ? "h-[3px] w-4 rounded-full" : "size-2.5 rounded-[3px]", entry.swatch)} />
                {entry.label}
              </span>
            ))}
          </div>
        ) : null}
      </div>
      {children}
    </Card>
  );
}

/** Four plain answers before any chart asks to be read. */
function Facts({ sheet }: { sheet: Sheet }) {
  const facts = yearFacts(sheet);
  if (facts.months === 0) return null;
  const tiles = [
    facts.best && {
      label: "Best month",
      value: MONTH_NAMES[facts.best.month - 1],
      hint: facts.best.amount < 0 ? `lost ${money(-facts.best.amount)}` : `kept ${money(facts.best.amount)}`,
    },
    facts.costliest && {
      label: "Highest bills",
      value: MONTH_NAMES[facts.costliest.month - 1],
      hint: `${money(facts.costliest.amount)} in bills`,
    },
    facts.averageKept !== null && {
      label: "Kept in a usual month",
      value: money(facts.averageKept),
      hint: `average of ${facts.months} ${facts.months === 1 ? "month" : "months"}`,
    },
    facts.keptPerHundred !== null && {
      label: `Kept of every ${money(100)}`,
      value: money(facts.keptPerHundred),
      hint: "of rent, after bills",
    },
  ].filter((tile) => !!tile);

  return (
    <div>
      <dl className="grid grid-cols-2 gap-3 lg:grid-cols-4 lg:gap-4">
        {tiles.map((tile) => (
          <div key={tile.label} className="min-w-0 rounded-tile border border-line-7 bg-white px-4 py-3.5">
            <dt className="text-[12.5px] font-medium text-muted">{tile.label}</dt>
            <dd className="mt-1 text-[20px] leading-tight font-semibold tracking-[-0.02em] sm:text-[24px]">{tile.value}</dd>
            <dd className="mt-0.5 text-[12px] text-muted-2">{tile.hint}</dd>
          </div>
        ))}
      </dl>
      {facts.months < monthsWithFigures(sheet).length ? (
        <p className="mt-2.5 text-[12px] text-muted-2">
          Counted over the {facts.months} {facts.months === 1 ? "month" : "months"} with nothing left to record.
        </p>
      ) : null}
    </div>
  );
}

/** Profit piling up through the year, over the same line for the year before. */
function RunningTotal({
  sheet,
  hasPrevious,
  throughMonth,
  title,
  plot,
}: {
  sheet: Sheet;
  hasPrevious: boolean;
  throughMonth: number;
  title: string;
  plot: PlotState;
}) {
  const previous = useSheet(sheet.year - 1, hasPrevious);
  const now = runningKept(sheet, throughMonth);
  const before = previous.data ? runningKept(previous.data.sheet) : [];
  const domain = niceDomain([...now, ...before]);
  const at = (values: number[], m: number) => (values[m - 1] === undefined ? "—" : money(values[m - 1]));
  const thisYear = String(sheet.year);
  const lastYear = String(sheet.year - 1);
  const compared = before.length > 0;

  return (
    <ChartCard
      title="Profit adding up"
      caption={
        compared
          ? `Everything kept since January, against ${lastYear} at the same point.`
          : "Everything kept since January."
      }
      legend={
        compared
          ? [
              { label: thisYear, swatch: "bg-brand", line: true },
              { label: lastYear, swatch: "bg-bar-strong", line: true },
            ]
          : undefined
      }
    >
      <MonthReadout
        title={`By ${title.split(" ")[0]}`}
        items={[
          { label: thisYear, value: at(now, plot.month), swatch: "bg-brand" },
          ...(compared ? [{ label: lastYear, value: at(before, plot.month), swatch: "bg-bar-strong" }] : []),
        ]}
      />
      <MonthPlot
        {...plot}
        label={`Profit adding up through ${thisYear}`}
        domain={domain}
        describe={(m) =>
          `${thisYear} ${values(now, m)}${compared ? `, ${lastYear} ${values(before, m)}` : ""}`
        }
        overlay={
          <>
            {compared ? (
              <MonthLine values={before} domain={domain} month={plot.month} stroke="text-bar-strong" dot="bg-bar-strong" />
            ) : null}
            <MonthLine values={now} domain={domain} month={plot.month} stroke="text-brand" dot="bg-brand" />
          </>
        }
      />
    </ChartCard>
  );
}

const values = (list: number[], m: number) => (list[m - 1] === undefined ? "nothing yet" : money(list[m - 1]));

/**
 * Revenue, cost and profit for every year. All three panels share one scale, so
 * a bar in one can be held against a bar in another.
 */
function YearsCompared({ history, selected }: { history: YearOnYear[]; selected: number }) {
  const rows = [...history].reverse();
  const peak = Math.max(1, ...rows.flatMap((r) => [r.totals.rent, r.totals.bills, Math.abs(r.totals.kept)]));
  const running = rows.find((r) => r.partial);
  const panels = [
    { key: "rent" as const, label: "Revenue", hint: "rent in", tone: "bg-brand" },
    { key: "bills" as const, label: "Cost", hint: "bills out", tone: "bg-cost" },
    { key: "kept" as const, label: "Profit", hint: "kept", tone: "bg-brand" },
  ];

  return (
    <ChartCard
      title="Year against year"
      caption={
        running
          ? `Every year side by side. ${running.year} is still running${running.throughMonth < 12 ? ` (${periodLabel(running.year, running.throughMonth)})` : ""}, so its bars can still grow.`
          : "Every year side by side."
      }
    >
      <div className="grid grid-cols-1 gap-x-8 gap-y-5 md:grid-cols-3">
        {panels.map((panel) => (
          <div key={panel.key}>
            <h3 className="mb-2.5 text-[13px] font-semibold">
              {panel.label} <span className="font-normal text-muted-2">· {panel.hint}</span>
            </h3>
            <ul className="flex flex-col gap-2.5">
              {rows.map((row) => {
                const value = row.totals[panel.key];
                return (
                  <li key={row.year} className="flex items-center gap-2.5 text-[13px]">
                    <span className={cn("num w-9 shrink-0", row.year === selected ? "font-semibold" : "text-muted")}>
                      {row.year}
                    </span>
                    <span aria-hidden="true" className="block h-[14px] min-w-0 flex-1">
                      <span
                        className={cn(
                          "block h-full min-w-[3px] rounded-r-[4px]",
                          value < 0 ? "bg-rose" : panel.tone,
                          /* The year on the page is the one being read; the rest are what it is read against. */
                          row.year !== selected && "opacity-45",
                        )}
                        style={{ width: `${(Math.abs(value) / peak) * 100}%` }}
                      />
                    </span>
                    <span className={cn("num shrink-0 text-right font-semibold", keptTone(value))}>{money(value)}</span>
                  </li>
                );
              })}
            </ul>
          </div>
        ))}
      </div>
    </ChartCard>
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
  rows: { id: number; name: string; amount: number }[];
  tone: string;
}) {
  const total = rows.reduce((sum, r) => sum + r.amount, 0);
  const peak = Math.max(1, ...rows.map((r) => r.amount));
  const ranked = [...rows].sort((a, b) => b.amount - a.amount);

  return (
    <ChartCard title={title} caption={caption}>
      {total === 0 ? (
        <p className="text-[13px] text-muted-2">Nothing recorded yet this year.</p>
      ) : (
        <ul className="flex flex-col gap-3.5">
          {ranked.map((row) => (
            <li key={row.id}>
              <div className="mb-1.5 flex items-baseline justify-between gap-3 text-[13px]">
                <span className="min-w-0 font-medium">{row.name}</span>
                <span className="num shrink-0 text-muted">
                  <span className="font-semibold text-ink">{money(row.amount)}</span>
                  {" · "}
                  {Math.round((row.amount / total) * 100)}%
                </span>
              </div>
              <div className="h-2.5" aria-hidden="true">
                <div
                  className={cn("h-full rounded-r-[4px]", row.amount > 0 && "min-w-[3px]", tone)}
                  style={{ width: `${(row.amount / peak) * 100}%` }}
                />
              </div>
            </li>
          ))}
        </ul>
      )}
    </ChartCard>
  );
}

/** One small chart per bill, so a bill added later gets its own rather than another colour. */
function BillByBill({ sheet, plot }: { sheet: Sheet; plot: PlotState }) {
  const bills = sheet.billTypes.filter((bill) => billTypeTotal(sheet, bill.id) > 0);
  if (bills.length === 0) return null;

  return (
    <ChartCard
      title="Each bill through the year"
      caption="When each one rises and falls. Every bill is drawn to its own height, so compare months, not bills."
    >
      <div className="grid grid-cols-1 gap-x-8 gap-y-7 sm:grid-cols-2 lg:grid-cols-3">
        {bills.map((bill) => {
          const amounts = sheet.months.map((row) => row.bills[bill.id]?.amount ?? 0);
          const domain = { min: 0, max: Math.max(...amounts), ticks: [0] };
          const top = amounts.indexOf(domain.max);
          /* A flat-rate bill has no highest month worth naming. */
          const billed = amounts.filter((amount) => amount > 0);
          const flat = billed.length > 1 && billed.every((amount) => amount === domain.max);
          return (
            <div key={bill.id}>
              <div className="mb-3 flex items-baseline justify-between gap-3">
                <h3 className="min-w-0 text-[13.5px] font-semibold">{bill.name}</h3>
                <span className="num shrink-0 text-[13px] text-muted">
                  {MONTH_NAMES[plot.month - 1].slice(0, 3)}{" "}
                  <span className="font-semibold text-ink">{money(amounts[plot.month - 1])}</span>
                </span>
              </div>
              <MonthPlot
                {...plot}
                label={`${bill.name}, each month of ${sheet.year}`}
                domain={domain}
                height="h-[84px]"
                axis={false}
                describe={(m) => money(amounts[m - 1])}
                column={(m) => (
                  <BarSlot wide>
                    <Bar value={amounts[m - 1]} domain={domain} tone="bg-cost" />
                  </BarSlot>
                )}
              />
              <p className="mt-2 text-[12px] text-muted-2">
                {flat
                  ? `The same each time, ${money(domain.max)}`
                  : `Highest in ${MONTH_NAMES[top]}, ${money(domain.max)}`}
              </p>
            </div>
          );
        })}
      </div>
    </ChartCard>
  );
}
