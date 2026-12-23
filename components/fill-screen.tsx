"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useRef, useState, type FormEvent, type KeyboardEvent } from "react";
import { useFullSheet, useMe, useSetEntry, useSetYearEntries } from "@/components/hooks";
import { ChevronLeftIcon } from "@/components/icons";
import { Button, ButtonLink, Card, Field, Loading, Notice, PageHeading, Select } from "@/components/ui";
import { ApiError, ENTRY_STATUSES, STATUS_LABEL, type EntryStatus, type Sheet } from "@/lib/api";
import { cn } from "@/lib/cn";
import { HOUSE_CONFIG } from "@/lib/config";
import { countLabel, formatAmount, parseAmount } from "@/lib/format";
import { MONTH_NAMES } from "@/lib/seed";
import { billTypeTotal, fillRows, unitTotal, type FillKind, type FillRow } from "@/lib/sheet";

const money = (n: number) => formatAmount(n, HOUSE_CONFIG.currency);
const reason = (error: unknown) => (error instanceof ApiError ? error.message : "That change did not save.");

/**
 * One bill, or one unit's rent, for all twelve months: the sheet read down a
 * column. The month screen records everything about one month; this is for
 * catching up on one thing across many.
 *
 * Each figure saves as it is left, as on the month screen, so there is nothing
 * to lose by walking away half done.
 */
export function FillScreen({ year, kind, id }: { year: number; kind: FillKind; id: number }) {
  const router = useRouter();
  const { data: me } = useMe(year);
  const { data, isPending, error } = useFullSheet(year);

  if (isPending) return <Loading label="Loading the year…" />;
  const sheet = data?.sheet;
  const name =
    kind === "bill" ? sheet?.billTypes.find((b) => b.id === id)?.name : sheet?.units.find((u) => u.id === id)?.label;
  if (error || !sheet || !name) {
    return (
      <section aria-label="Fill in a year">
        <PageHeading title="Fill in a year" />
        <Notice tone="error">
          {error ? reason(error) : `There is no such ${kind} in ${year}. It may have been removed or retired.`}
        </Notice>
      </section>
    );
  }

  const canEdit = me?.actor?.role === "owner" || me?.actor?.role === "super_admin";
  const years = [...new Set([data.currentYear, ...data.years, year])].sort((a, b) => b - a);

  return (
    <section aria-label="Fill in a year">
      <ButtonLink href="/" className="mb-5">
        <ChevronLeftIcon className="size-3.5" />
        Overview
      </ButtonLink>
      <PageHeading
        title={`${name}, ${year}`}
        subtitle={`${kind === "bill" ? "This bill" : "This unit's rent"} for every month, on one page.`}
        actions={
          <>
            <label className="sr-only" htmlFor="fill-what">
              Bill or unit
            </label>
            <Select
              id="fill-what"
              fit
              className="min-w-[140px]"
              value={`${kind}/${id}`}
              onChange={(e) => router.push(`/fill/${year}/${e.target.value}`)}
            >
              <optgroup label="Bills">
                {sheet.billTypes.map((bill) => (
                  <option key={bill.id} value={`bill/${bill.id}`}>
                    {bill.name}
                  </option>
                ))}
              </optgroup>
              <optgroup label="Rent">
                {sheet.units.map((unit) => (
                  <option key={unit.id} value={`unit/${unit.id}`}>
                    {unit.label}
                  </option>
                ))}
              </optgroup>
            </Select>
            <label className="sr-only" htmlFor="fill-year">
              Year
            </label>
            <Select
              id="fill-year"
              fit
              value={year}
              onChange={(e) => router.push(`/fill/${e.target.value}/${kind}/${id}`)}
            >
              {years.map((y) => (
                <option key={y} value={y}>
                  {y}
                </option>
              ))}
            </Select>
          </>
        }
      />
      {!me?.year?.editable ? (
        <div className="mb-5 max-w-[620px]">
          <Notice tone="info">
            {canEdit
              ? `${year} is read-only. Unlock it from the year screen to change anything here.`
              : "This account can view the sheet but not change it."}
          </Notice>
        </div>
      ) : null}
      <Column
        sheet={sheet}
        kind={kind}
        id={id}
        name={name}
        editable={me?.year?.editable ?? false}
        throughMonth={year === data.currentYear ? new Date().getMonth() + 1 : 12}
      />
    </section>
  );
}

function Column({
  sheet,
  kind,
  id,
  name,
  editable,
  throughMonth,
}: {
  sheet: Sheet;
  kind: FillKind;
  id: number;
  name: string;
  editable: boolean;
  throughMonth: number;
}) {
  const { year } = sheet;
  const entryKind = kind === "bill" ? ("bill" as const) : ("rent" as const);
  const setEntry = useSetEntry();
  const setMany = useSetYearEntries();
  const list = useRef<HTMLUListElement>(null);
  const [failed, setFailed] = useState<ReadonlySet<number>>(new Set());
  const [problem, setProblem] = useState<string | null>(null);
  const [same, setSame] = useState("");
  const [sameStatus, setSameStatus] = useState<EntryStatus>("paid");
  /** The last fill, kept so it can be taken back in one go. */
  const [filled, setFilled] = useState<{ rows: FillRow[]; amount: number } | null>(null);

  const rows = fillRows(sheet, kind, id);
  const empty = rows.filter((row) => row.wanted && row.blank && row.month <= throughMonth);
  const amount = parseAmount(same);

  async function save(row: FillRow, patch: { amount?: number; status?: EntryStatus }) {
    const mark = (bad: boolean) =>
      setFailed((was) => {
        const next = new Set(was);
        if (bad) next.add(row.month);
        else next.delete(row.month);
        return next;
      });
    try {
      await setEntry.mutateAsync({ kind: entryKind, targetId: row.targetId!, year, month: row.month, ...patch });
      mark(false);
      setProblem(null);
    } catch (err) {
      mark(true);
      setProblem(`${MONTH_NAMES[row.month - 1]}: ${reason(err)}`);
    }
  }

  async function saveMany(targets: FillRow[], value: { amount: number; status: EntryStatus }) {
    setProblem(null);
    try {
      await setMany.mutateAsync({
        kind: entryKind,
        year,
        entries: targets.map((row) => ({ targetId: row.targetId!, month: row.month, ...value })),
      });
      return true;
    } catch (err) {
      setProblem(reason(err));
      return false;
    }
  }

  async function fill(event: FormEvent) {
    event.preventDefault();
    if (amount <= 0 || empty.length === 0) return;
    const targets = empty;
    if (await saveMany(targets, { amount, status: sameStatus })) {
      setFilled({ rows: targets, amount });
      setSame("");
    }
  }

  async function undo() {
    if (filled && (await saveMany(filled.rows, { amount: 0, status: "upcoming" }))) setFilled(null);
  }

  /* Enter goes down the column, as it does in a spreadsheet. */
  function onKeyDown(event: KeyboardEvent<HTMLUListElement>) {
    if (event.key !== "Enter" || !(event.target instanceof HTMLInputElement)) return;
    event.preventDefault();
    const inputs = [...(list.current?.querySelectorAll<HTMLInputElement>("input:not(:disabled)") ?? [])];
    const next = inputs[inputs.indexOf(event.target) + 1];
    if (next) next.focus();
    else event.target.blur();
  }

  return (
    <div className="flex max-w-[620px] flex-col gap-5">
      {problem ? <Notice tone="error">{problem}</Notice> : null}

      {filled ? (
        <div role="status" className="flex flex-wrap items-center gap-x-3 gap-y-2 rounded-field border border-brand/30 bg-brand-tint px-[13px] py-2 text-[13px] text-brand-deep">
          <span className="flex-1">
            Filled in {countLabel(filled.rows.length, "month", "months")} with {money(filled.amount)}.
          </span>
          <Button size="sm" disabled={setMany.isPending} onClick={() => void undo()}>
            Undo
          </Button>
        </div>
      ) : null}

      {editable && empty.length > 0 ? (
        <Card className="px-4 py-4 sm:px-[22px]">
          <form onSubmit={fill}>
            <h2 className="text-[15px] font-semibold">Same amount every month?</h2>
            <p className="mt-0.5 mb-3 text-[13px] text-muted">
              Fills only the empty months{throughMonth < 12 ? ` up to ${MONTH_NAMES[throughMonth - 1]}` : ""}. Figures you
              already have stay as they are.
            </p>
            <div className="flex flex-wrap items-center gap-2.5">
              <Field
                aria-label="Amount for every empty month"
                inputMode="numeric"
                className="num min-w-0 flex-1 basis-[110px]"
                placeholder="Amount"
                value={same}
                onChange={(e) => setSame(e.target.value)}
              />
              <StatusSelect label="Status for every empty month" value={sameStatus} onChange={setSameStatus} />
              <Button type="submit" variant="primary" disabled={amount <= 0 || setMany.isPending}>
                {setMany.isPending ? "Saving…" : `Fill ${countLabel(empty.length, "empty month", "empty months")}`}
              </Button>
            </div>
          </form>
        </Card>
      ) : null}

      <Card className="px-4 pt-4 pb-3 sm:px-[22px]">
        <h2 className="text-[15px] font-semibold">Month by month</h2>
        {editable ? (
          <p className="mt-0.5 text-[13px] text-muted">
            Each figure saves as you go. Typing an amount marks the month paid; change it beside the figure if it is not.
            {throughMonth < 12 ? " Months still to come stay upcoming." : ""}
          </p>
        ) : null}
        <ul ref={list} onKeyDown={onKeyDown} className="mt-2 divide-y divide-line-5">
          {rows.map((row) => (
            <MonthLine
              key={row.month}
              row={row}
              year={year}
              name={name}
              editable={editable}
              failed={failed.has(row.month)}
              onAmount={(value) =>
                void save(row, {
                  amount: value,
                  ...(row.blank && value > 0 && row.month <= throughMonth ? { status: "paid" as const } : {}),
                })
              }
              onStatus={(status) => void save(row, { status })}
            />
          ))}
        </ul>
        <div className="mt-1 flex items-center justify-between border-t border-line-9 pt-3 pb-1">
          <span className="text-sm font-semibold">Total {year}</span>
          <span className="num text-[18px] font-semibold">
            {money(kind === "bill" ? billTypeTotal(sheet, id) : unitTotal(sheet, id))}
          </span>
        </div>
      </Card>

      <ButtonLink variant="primary" href="/" className="self-end">
        Done
      </ButtonLink>
    </div>
  );
}

function MonthLine({
  row,
  year,
  name,
  editable,
  failed,
  onAmount,
  onStatus,
}: {
  row: FillRow;
  year: number;
  name: string;
  editable: boolean;
  failed: boolean;
  onAmount: (amount: number) => void;
  onStatus: (status: EntryStatus) => void;
}) {
  const shown = (n: number) => (n === 0 ? "" : String(n));
  const [draft, setDraft] = useState(shown(row.amount));
  const [seen, setSeen] = useState(row.amount);
  /* Filling the empty months changes figures from outside this line; show the new one. */
  if (seen !== row.amount) {
    setSeen(row.amount);
    setDraft(shown(row.amount));
  }
  const month = MONTH_NAMES[row.month - 1];

  return (
    <li className="flex min-h-[54px] items-center gap-2.5 py-1.5">
      <Link
        href={`/month/${year}/${row.month}`}
        aria-label={`Open ${month} ${year}`}
        className="flex min-h-11 w-10 shrink-0 items-center text-sm font-medium hover:text-brand focus-visible:outline-2 focus-visible:outline-brand sm:w-[88px]"
      >
        <span className="sm:hidden">{month.slice(0, 3)}</span>
        <span className="hidden sm:inline">{month}</span>
      </Link>
      {row.targetId === null ? (
        <span className="text-[13px] text-muted-2">Nobody renting</span>
      ) : (
        <>
          <Field
            aria-label={`${name}, ${month}`}
            aria-invalid={failed || undefined}
            inputMode="numeric"
            enterKeyHint="next"
            className={cn("num min-w-0 flex-1", failed && "border-amber bg-amber-tint")}
            value={draft}
            /* The agreed rent is a hint for an empty month only: beside "Paid" it would read as money received. */
            placeholder={!row.blank ? "0" : row.wanted ? String(row.expected) : "–"}
            disabled={!editable}
            onChange={(e) => setDraft(e.target.value)}
            onBlur={() => {
              const value = parseAmount(draft);
              if (value !== row.amount) onAmount(value);
            }}
          />
          <StatusSelect
            label={`${name}, ${month}, status`}
            value={row.blank && !row.wanted ? null : row.status}
            disabled={!editable}
            onChange={onStatus}
          />
        </>
      )}
    </li>
  );
}

/** The three words as a dropdown: twelve rows of three buttons would not fit a phone. */
function StatusSelect({
  label,
  value,
  disabled = false,
  onChange,
}: {
  label: string;
  /** Null for a month the bill is not for: no status applies until something is recorded. */
  value: EntryStatus | null;
  disabled?: boolean;
  onChange: (status: EntryStatus) => void;
}) {
  return (
    <Select
      fit
      aria-label={label}
      className={cn("min-w-[112px] shrink-0", value === "paid" && "text-brand-deep", value === "pending" && "text-rose-ink")}
      value={value ?? ""}
      disabled={disabled}
      onChange={(e) => onChange(e.target.value as EntryStatus)}
    >
      {value === null ? (
        <option value="" disabled>
          Not due
        </option>
      ) : null}
      {ENTRY_STATUSES.map((status) => (
        <option key={status} value={status}>
          {STATUS_LABEL[status]}
        </option>
      ))}
    </Select>
  );
}
