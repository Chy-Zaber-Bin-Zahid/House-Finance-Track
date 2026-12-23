"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { useMe, useSetEntry } from "@/components/hooks";
import { useQuery } from "@tanstack/react-query";
import { ChevronLeftIcon, ChevronRightIcon } from "@/components/icons";
import { StatusToggle } from "@/components/status-toggle";
import { ButtonLink, Card, Field, Loading, Notice, PageHeading, Select, TextLink } from "@/components/ui";
import { api, ApiError, type Cell, type EntryStatus, type MonthRow } from "@/lib/api";
import { cn } from "@/lib/cn";
import { HOUSE_CONFIG } from "@/lib/config";
import { formatAmount, parseAmount } from "@/lib/format";
import { MONTH_NAMES } from "@/lib/seed";
import { monthBillTotal, monthRentTotal } from "@/lib/sheet";

type MonthResponse = {
  year: number;
  month: number;
  billTypes: { id: number; name: string; active: boolean }[];
  tenancies: { id: number; unitId: number; unitLabel: string; tenantName: string; expectedRent: number }[];
  totals: { rent: number; bills: number; kept: number };
  cells: MonthRow;
};

export function MonthScreen({ year, month }: { year: number; month: number }) {
  const router = useRouter();
  const { data: me } = useMe(year);
  const setEntry = useSetEntry();
  /* Which row's last save failed, so the error lands on the input the person
   * edited rather than only in a banner above a grid of many rows. */
  const [failed, setFailed] = useState<string | null>(null);

  const { data, isPending, error } = useQuery({
    queryKey: ["month", year, month],
    queryFn: () => api<MonthResponse>(`/api/months/${year}/${month}`),
  });

  const currency = HOUSE_CONFIG.currency;
  const editable = me?.year?.editable ?? false;
  const canEdit = me?.actor?.role === "owner" || me?.actor?.role === "super_admin";

  if (isPending) return <Loading label="Loading the month…" />;
  if (error) {
    return (
      <section aria-label="One month">
        <PageHeading title={`${MONTH_NAMES[month - 1]} ${year}`} />
        <Notice tone="error">
          {error instanceof ApiError ? error.message : "Could not load this month."}
        </Notice>
      </section>
    );
  }

  const prev = month === 1 ? { year: year - 1, month: 12 } : { year, month: month - 1 };
  const next = month === 12 ? { year: year + 1, month: 1 } : { year, month: month + 1 };
  const rentTotal = monthRentTotal(data.cells);
  const billTotal = monthBillTotal(data.cells);
  /* Bills not for this month are named under the list instead of asked for in it. */
  const bills = data.billTypes.filter((bill) => !data.cells.bills[bill.id].untracked);
  const notForMonth = data.billTypes.filter((bill) => bill.active && data.cells.bills[bill.id].untracked);

  return (
    <section aria-label="One month">
      <ButtonLink href="/" className="mb-5">
        <ChevronLeftIcon className="size-3.5" />
        Overview
      </ButtonLink>
      <PageHeading
        title={`${MONTH_NAMES[month - 1]} ${year}`}
        subtitle={
          rentTotal === 0
            ? `No rent booked this month. Bills came to ${formatAmount(billTotal, currency)}.`
            : `${formatAmount(rentTotal, currency)} in, ${formatAmount(billTotal, currency)} out — ${formatAmount(rentTotal - billTotal, currency)} left over.`
        }
        actions={
          /* Previous and next, either side of the picker: stepping through
           * months is the usual way through this screen, and it used to take
           * a dropdown each time. */
          <>
            <ButtonLink
              href={`/month/${prev.year}/${prev.month}`}
              aria-label={`Previous month, ${MONTH_NAMES[prev.month - 1]} ${prev.year}`}
            >
              <ChevronLeftIcon className="size-3.5" />
              <span className="hidden sm:inline">{MONTH_NAMES[prev.month - 1].slice(0, 3)}</span>
            </ButtonLink>
            <label className="sr-only" htmlFor="month-picker">
              Pick a month
            </label>
            <Select
              id="month-picker"
              fit
              /* Wide enough for "September", so the buttons beside it stay put as the month changes. */
              className="min-w-[140px]"
              value={month}
              onChange={(e) => router.push(`/month/${year}/${e.target.value}`)}
            >
              {MONTH_NAMES.map((name, i) => (
                <option key={name} value={i + 1}>
                  {name}
                </option>
              ))}
            </Select>
            <ButtonLink
              href={`/month/${next.year}/${next.month}`}
              aria-label={`Next month, ${MONTH_NAMES[next.month - 1]} ${next.year}`}
            >
              <span className="hidden sm:inline">{MONTH_NAMES[next.month - 1].slice(0, 3)}</span>
              <ChevronRightIcon className="size-3.5" />
            </ButtonLink>
          </>
        }
      />

      {!editable ? (
        <div className="mb-5">
          <Notice tone="info">
            {canEdit
              ? `${year} is read-only. Unlock it from the year screen to change anything here.`
              : "This account can view the sheet but not change it."}
          </Notice>
        </div>
      ) : null}

      {setEntry.error ? (
        <div className="mb-5">
          <Notice tone="error">
            {setEntry.error instanceof ApiError
              ? setEntry.error.message
              : "That change did not save."}
          </Notice>
        </div>
      ) : null}

      {canEdit && data.billTypes.length > 0 ? (
        <p className="mb-4 text-[13px] text-muted">
          Catching up?{" "}
          <TextLink href={`/fill/${year}/bill/${(notForMonth[0] ?? data.billTypes[0]).id}`}>
            Fill in one bill or rent for the whole year
          </TextLink>
        </p>
      ) : null}

      <div className="grid grid-cols-[repeat(auto-fit,minmax(min(380px,100%),1fr))] items-start gap-6">
        <Card className="px-[22px] pt-[19px] pb-[21px]">
          <div className="mb-3.5 flex items-baseline gap-2.5">
            <h2 className="text-[17px] font-semibold">Bills</h2>
            {canEdit ? (
              <TextLink href="/bills" className="text-[13px]">
                Add a bill
              </TextLink>
            ) : null}
            <span className="num ml-auto text-[18px] font-semibold sm:text-[21px]">
              {formatAmount(billTotal, currency)}
            </span>
          </div>
          <div className="@container flex flex-col gap-[11px]">
            {data.billTypes.length === 0 ? (
              <p className="text-[13px] text-muted-2">
                No bill types yet. Add one and it becomes a column on the sheet.
              </p>
            ) : (
              bills.map((bill) => (
                <EntryRow
                  key={bill.id}
                  label={bill.name}
                  cell={data.cells.bills[bill.id]}
                  placeholder="0"
                  editable={editable}
                  failed={failed === `bill:${bill.id}`}
                  onAmount={(amount) =>
                    setEntry.mutate(
                      { kind: "bill", targetId: bill.id, year, month, amount },
                      {
                        onError: () => setFailed(`bill:${bill.id}`),
                        onSuccess: () => setFailed(null),
                      },
                    )
                  }
                  onStatus={(status) =>
                    setEntry.mutate(
                      { kind: "bill", targetId: bill.id, year, month, status },
                      {
                        onError: () => setFailed(`bill:${bill.id}`),
                        onSuccess: () => setFailed(null),
                      },
                    )
                  }
                />
              ))
            )}
          </div>
          {canEdit && notForMonth.length > 0 ? (
            <p className="mt-4 text-[13px] text-muted-2">
              Not for this month: {notForMonth.map((bill) => bill.name).join(", ")}.{" "}
              <TextLink href="/bills">{notForMonth.length === 1 ? "Change its months" : "Change their months"}</TextLink>
            </p>
          ) : null}
        </Card>

        <Card className="px-[22px] pt-[19px] pb-[21px]">
          <div className="mb-3.5 flex items-baseline gap-2.5">
            <h2 className="text-[17px] font-semibold">Rent</h2>
            <span className="num ml-auto text-[18px] font-semibold sm:text-[21px]">
              {formatAmount(rentTotal, currency)}
            </span>
          </div>
          <div className="@container flex flex-col gap-[11px]">
            {data.tenancies.length === 0 ? (
              <p className="text-[13px] text-muted-2">
                Nobody was renting this month. Assign a tenant to a unit and this fills in.
              </p>
            ) : (
              data.tenancies.map((tenancy) => {
                /* The server sends unitId; matching on tenant name instead made
                 * two tenants who share a name show each other's figures. */
                return (
                  <EntryRow
                    key={tenancy.id}
                    label={tenancy.unitLabel}
                    boldLabel
                    cell={data.cells.rent[tenancy.unitId] ?? { amount: 0, status: "upcoming" }}
                    placeholder={String(tenancy.expectedRent || 0)}
                    editable={editable}
                    failed={failed === `rent:${tenancy.id}`}
                    onAmount={(amount) =>
                      setEntry.mutate(
                        { kind: "rent", targetId: tenancy.id, year, month, amount },
                        {
                          onError: () => setFailed(`rent:${tenancy.id}`),
                          onSuccess: () => setFailed(null),
                        },
                      )
                    }
                    onStatus={(status) =>
                      setEntry.mutate(
                        { kind: "rent", targetId: tenancy.id, year, month, status },
                        {
                          onError: () => setFailed(`rent:${tenancy.id}`),
                          onSuccess: () => setFailed(null),
                        },
                      )
                    }
                  />
                );
              })
            )}
          </div>
        </Card>
      </div>

      <Card className="mt-6 flex flex-wrap items-center gap-[34px] px-6 py-5">
        <Total label="Rent this month" value={formatAmount(rentTotal, currency)} />
        <Total label="Bills this month" value={formatAmount(billTotal, currency)} />
        <Total label="Left over" value={formatAmount(rentTotal - billTotal, currency)} accent />
        <ButtonLink variant="primary" href="/" className="ml-auto">
          Done
        </ButtonLink>
      </Card>
    </section>
  );
}

function Total({ label, value, accent = false }: { label: string; value: string; accent?: boolean }) {
  return (
    <div>
      <div className="mb-1 text-[12.5px] font-medium text-muted">{label}</div>
      <div
        className={cn(
          "num text-left text-[22px] font-semibold tracking-[-0.024em] sm:text-[27px]",
          accent && "text-brand",
        )}
      >
        {value}
      </div>
    </div>
  );
}

function EntryRow({
  label,
  cell,
  placeholder,
  editable,
  failed = false,
  boldLabel = false,
  onAmount,
  onStatus,
}: {
  label: string;
  cell: Cell;
  placeholder: string;
  editable: boolean;
  /** This row's last save was refused; its input still shows the unsaved value. */
  failed?: boolean;
  boldLabel?: boolean;
  onAmount: (amount: number) => void;
  onStatus: (status: EntryStatus) => void;
}) {
  const [draft, setDraft] = useState(cell.amount === 0 ? "" : String(cell.amount));

  return (
    /*
     * Label, amount and the three status buttons need about 440px on one line.
     * A narrower card — any phone — gives the buttons a line of their own under
     * the amount, rather than squeezing the amount box to nothing. Sized off
     * the card, not the screen, because the cards sit side by side on desktop.
     */
    <div className="grid grid-cols-[74px_minmax(0,1fr)] items-center gap-x-[13px] gap-y-2 @md:flex">
      <span className={cn("w-[74px] shrink-0 text-sm", boldLabel ? "font-semibold" : "font-medium")}>
        {label}
      </span>
      <Field
        inputMode="numeric"
        aria-invalid={failed || undefined}
        className={cn("num min-w-0 flex-1", failed && "border-amber bg-amber-tint")}
        value={draft}
        placeholder={placeholder}
        disabled={!editable}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={() => {
          const amount = parseAmount(draft);
          if (amount !== cell.amount) onAmount(amount);
        }}
      />
      <StatusToggle
        className="col-span-2"
        value={cell.status}
        disabled={!editable}
        onChange={onStatus}
        label={label}
      />
    </div>
  );
}
