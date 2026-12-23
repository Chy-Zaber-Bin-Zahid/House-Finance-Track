import type { ReactNode } from "react";
import { AmountCell } from "@/components/amount-cell";
import { ChevronDownIcon, PaidTickIcon } from "@/components/icons";
import { ButtonLink, PendingRing, TextLink, UpcomingDot } from "@/components/ui";
import type { Sheet, Totals } from "@/lib/api";
import { cn } from "@/lib/cn";
import { HOUSE_CONFIG } from "@/lib/config";
import { formatAmount } from "@/lib/format";
import { MONTH_NAMES } from "@/lib/seed";
import { billTypeTotal, monthBillTotal, monthRentTotal, monthStatus, unitTotal } from "@/lib/sheet";

const money = (n: number) => formatAmount(n, HOUSE_CONFIG.currency);

/* The same five columns for the heading, every month and the total, so the
 * figures line up without being one table: a row that opens cannot be a <tr>. */
const columns =
  "grid grid-cols-[50px_repeat(3,minmax(0,1fr))_14px] items-center gap-x-1.5 max-[359px]:grid-cols-[46px_repeat(3,minmax(0,1fr))_12px] max-[359px]:gap-x-1";
/* The narrowest phones give up a little margin and type size to keep six-figure totals whole. */
const gutter = "px-4 max-[359px]:px-2.5";

const MARK = {
  paid: { icon: <PaidTickIcon />, label: "all paid" },
  pending: { icon: <PendingRing className="mx-[3px]" />, label: "something pending" },
  upcoming: { icon: <UpcomingDot className="mx-[3px]" />, label: "something not recorded" },
  empty: { icon: null, label: "nothing recorded" },
};

/**
 * The sheet on a phone.
 *
 * The full table is a dozen columns wide and had to be dragged sideways, with
 * its totals — the figures most wanted — furthest away. Here each month is one
 * line that fits the screen: rent in, bills out, what was kept. Tapping it opens
 * every bill and every unit underneath, so nothing the table shows is missing.
 */
export function MonthList({
  sheet,
  totals,
  currentMonth,
}: {
  sheet: Sheet;
  totals: Totals;
  currentMonth: number | null;
}) {
  return (
    <div>
      <div
        aria-hidden="true"
        className={cn(columns, gutter, "border-b border-line-9 py-2 text-right text-[11.5px] font-medium text-muted")}
      >
        <span className="text-left">Month</span>
        <span>Rent in</span>
        <span>Bills out</span>
        <span>Kept</span>
      </div>

      {sheet.months.map((row) => {
        const name = MONTH_NAMES[row.month - 1];
        const mark = MARK[monthStatus(sheet, row.month)];
        const now = row.month === currentMonth;
        return (
          <Expandable
            key={row.month}
            className={now ? "bg-brand-wash" : undefined}
            title={
              <span className="flex items-center gap-1">
                <span className={cn("text-[14px] font-semibold", now && "text-brand-deep")}>
                  <span aria-hidden="true">{name.slice(0, 3)}</span>
                  <span className="sr-only">
                    {name}, {now ? "this month, " : ""}
                    {mark.label}.
                  </span>
                </span>
                {mark.icon}
              </span>
            }
            rent={monthRentTotal(row)}
            bills={monthBillTotal(row)}
          >
            <Group title="Rent" empty="No units yet.">
              {sheet.units.map((unit) => {
                const cell = row.rent[unit.id];
                return (
                  <Line key={unit.id} label={unit.label} hint={cell.tenantName ?? "Nobody renting"}>
                    <AmountCell cell={cell} currency={HOUSE_CONFIG.currency} vacant={cell.tenantName === null} />
                  </Line>
                );
              })}
            </Group>
            <Group title="Bills" empty="No bills yet.">
              {sheet.billTypes.map((bill) => (
                <Line key={bill.id} label={bill.name} hint={bill.active ? undefined : "Retired"}>
                  <AmountCell cell={row.bills[bill.id]} currency={HOUSE_CONFIG.currency} />
                </Line>
              ))}
            </Group>
            <ButtonLink href={`/month/${sheet.year}/${row.month}`} className="min-h-11 w-full justify-center">
              Open {name}
            </ButtonLink>
          </Expandable>
        );
      })}

      <Expandable
        className="border-t border-line-9 bg-zebra"
        title={<span className="text-[14px] font-semibold">Total</span>}
        rent={totals.rent}
        bills={totals.bills}
        strong
      >
        <Group title="Rent by unit" empty="No units yet.">
          {sheet.units.map((unit) => (
            <Line key={unit.id} label={unit.label} href={`/fill/${sheet.year}/unit/${unit.id}`}>
              {money(unitTotal(sheet, unit.id))}
            </Line>
          ))}
        </Group>
        <Group title="Cost by bill" empty="No bills yet.">
          {sheet.billTypes.map((bill) => (
            <Line key={bill.id} label={bill.name} href={`/fill/${sheet.year}/bill/${bill.id}`}>
              {money(billTypeTotal(sheet, bill.id))}
            </Line>
          ))}
        </Group>
      </Expandable>
    </div>
  );
}

/** One line of the list, and what opens under it. */
function Expandable({
  title,
  rent,
  bills,
  strong = false,
  className,
  children,
}: {
  title: ReactNode;
  rent: number;
  bills: number;
  strong?: boolean;
  className?: string;
  children: ReactNode;
}) {
  const kept = rent - bills;
  const figure = (label: string, value: number, tone?: string) => (
    <span className={cn("num text-right text-[13.5px] max-[359px]:text-[12.5px]", strong && "font-semibold", value === 0 ? "text-muted" : tone)}>
      <span className="sr-only">{label} </span>
      {money(value)}
    </span>
  );

  return (
    <details className={cn("group border-b border-line-5 last:border-b-0", className)}>
      <summary
        className={cn(
          gutter,
          "cursor-pointer list-none focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-brand [&::-webkit-details-marker]:hidden",
        )}
      >
        <span className={cn(columns, "min-h-12")}>
          {title}
          {figure("rent in", rent)}
          {figure("bills out", bills)}
          {figure("kept", kept, cn("font-semibold", kept < 0 ? "text-rose-ink" : "text-brand-deep"))}
          <ChevronDownIcon className="size-3.5 text-muted transition-transform group-open:rotate-180 motion-reduce:transition-none" />
        </span>
      </summary>
      <div className={cn("flex flex-col gap-3.5 pt-1 pb-4", gutter)}>{children}</div>
    </details>
  );
}

function Group({ title, empty, children }: { title: string; empty: string; children: ReactNode[] }) {
  return (
    <div className="rounded-tile border border-line-7 bg-white px-3.5 py-2">
      <h3 className="py-1 text-[12px] font-semibold text-muted">{title}</h3>
      {children.length === 0 ? (
        <p className="py-1.5 text-[13px] text-muted-2">{empty}</p>
      ) : (
        <ul className="divide-y divide-line-5">{children}</ul>
      )}
    </div>
  );
}

function Line({
  label,
  hint,
  href,
  children,
}: {
  label: string;
  hint?: string;
  /** Opens this one bill or unit for the whole year. */
  href?: string;
  children: ReactNode;
}) {
  return (
    <li className="flex min-h-10 items-center justify-between gap-3 py-1.5 text-[14px]">
      <span className="min-w-0">
        {href ? (
          <TextLink href={href} className="flex min-h-10 items-center">
            {label}
          </TextLink>
        ) : (
          <span className="block font-medium">{label}</span>
        )}
        {hint ? <span className="block truncate text-[12px] text-muted-2">{hint}</span> : null}
      </span>
      <span className="num shrink-0">{children}</span>
    </li>
  );
}
