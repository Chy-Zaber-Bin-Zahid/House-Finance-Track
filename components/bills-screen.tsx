"use client";

import { useState, type FormEvent } from "react";
import {
  useBillTypes,
  useCreateBillType,
  useDeleteBillType,
  useMe,
  useRenameBillType,
  useSetBillTypeActive,
  useSetBillTypeMonths,
} from "@/components/hooks";
import { BillMonthsPicker, thisMonth } from "@/components/bill-months-picker";
import { PlusIcon } from "@/components/icons";
import { Button, ButtonLink, Card, Field, Notice, PageHeading, Pill, TextLink } from "@/components/ui";
import { ApiError, type ManagedBill } from "@/lib/api";
import { billMonthsLabel, type BillMonths } from "@/lib/bill-months";
import { cn } from "@/lib/cn";
import { countLabel } from "@/lib/format";

const message = (error: unknown, fallback: string) => (error instanceof ApiError ? error.message : fallback);

/**
 * The bills page: the bills the house pays, and — for anyone who can edit —
 * adding one, renaming it, retiring it, or removing one added by mistake.
 *
 * Retiring is the usual way out. A retired bill stops appearing in months that
 * have nothing recorded for it, and stays on every month that does, so no past
 * figure disappears. Removing is refused once any amount has been recorded
 * against the bill — the server says so, and this shows its reason.
 *
 * Every bill says which months it is for, and that can be changed at any time:
 * it decides which months are asked about, and never touches a figure.
 */
export function BillsScreen() {
  const types = useBillTypes();
  const { data: me } = useMe();
  const editable = me?.actor?.role === "owner" || me?.actor?.role === "super_admin";
  const [error, setError] = useState<string | null>(null);

  const list = types.data?.billTypes ?? [];
  const inUse = list.filter((b) => b.active).length;

  return (
    <section aria-label="Bills">
      <PageHeading
        title="Bills"
        subtitle={
          types.isPending
            ? "The bills the house pays each month."
            : `${countLabel(inUse, "bill", "bills")} in use${list.length > inUse ? ` · ${list.length - inUse} retired` : ""}`
        }
      />

      <Card className="max-w-[760px] px-[22px] pt-[19px] pb-[21px]">
        <p className="mb-4 text-[13px] text-muted">
          {editable
            ? "Add a bill — internet, a service charge — and choose which months it is for. Only those months are ever shown as due. Retire one you no longer pay: past months keep their figures."
            : "The bills recorded each month. Only the owner and family members who can edit change this list."}
        </p>

        {editable ? <AddBill onError={setError} /> : null}

        {error ? (
          <div className="mb-3">
            <Notice tone="error">{error}</Notice>
          </div>
        ) : null}

        {types.isPending ? (
          <p className="text-[13px] text-muted-2">Loading bills…</p>
        ) : types.error ? (
          <Notice tone="error">{message(types.error, "Could not load the bills.")}</Notice>
        ) : list.length === 0 ? (
          <p className="text-[13px] text-muted-2">No bills yet.</p>
        ) : (
          <ul className="flex flex-col">
            {list.map((bill, i) => (
              <BillRow
                key={bill.id}
                bill={bill}
                last={i === list.length - 1}
                editable={editable}
                onError={setError}
              />
            ))}
          </ul>
        )}
      </Card>
    </section>
  );
}

function AddBill({ onError }: { onError: (m: string | null) => void }) {
  const create = useCreateBillType();
  const [name, setName] = useState("");
  const [months, setMonths] = useState<BillMonths | null>(() => ({ from: thisMonth() }));
  /** The bill just added, offered its months to fill in — and what gives the picker a fresh start. */
  const [added, setAdded] = useState<{ id: number; name: string } | null>(null);

  async function add(event: FormEvent) {
    event.preventDefault();
    const trimmed = name.trim();
    if (!trimmed || !months) return;
    onError(null);
    try {
      const { billType } = await create.mutateAsync({ name: trimmed, months });
      setAdded(billType);
      setName("");
      setMonths({ from: thisMonth() });
    } catch (err) {
      onError(message(err, "Could not add that bill."));
    }
  }

  return (
    <form onSubmit={add} className="mb-4 flex flex-col gap-[11px]">
      <label className="sr-only" htmlFor="new-bill">
        New bill
      </label>
      <Field
        id="new-bill"
        value={name}
        placeholder="New bill, e.g. Internet"
        onChange={(e) => setName(e.target.value)}
        maxLength={60}
      />
      <BillMonthsPicker key={added?.id ?? 0} initial={{ from: thisMonth() }} onChange={setMonths} />
      <Button
        type="submit"
        variant="primary"
        className="self-start"
        disabled={create.isPending || name.trim() === "" || !months}
      >
        <PlusIcon className="size-3.5" />
        {create.isPending ? "Adding…" : "Add the bill"}
      </Button>
      {added ? (
        <Notice tone="success">
          {added.name} is added.{" "}
          <TextLink href={`/fill/${thisMonth().year}/bill/${added.id}`}>Fill in its months</TextLink>
        </Notice>
      ) : null}
    </form>
  );
}

function BillRow({
  bill,
  last,
  editable,
  onError,
}: {
  bill: ManagedBill;
  last: boolean;
  editable: boolean;
  onError: (m: string | null) => void;
}) {
  const rename = useRenameBillType();
  const setActive = useSetBillTypeActive();
  const remove = useDeleteBillType();
  const saveMonths = useSetBillTypeMonths();
  /** The months being chosen: undefined while the picker is closed, null while nothing is ticked. */
  const [months, setMonths] = useState<BillMonths | null | undefined>(undefined);
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(bill.name);
  const [confirming, setConfirming] = useState(false);
  const busy = rename.isPending || setActive.isPending || remove.isPending || saveMonths.isPending;

  async function run(action: () => Promise<unknown>, fallback: string) {
    onError(null);
    try {
      await action();
    } catch (err) {
      onError(message(err, fallback));
    }
  }

  return (
    <li className={cn("flex flex-wrap items-center gap-[9px] py-2.5", !last && "border-b border-line-6")}>
      {editing ? (
        <form
          className="flex min-w-0 flex-1 flex-wrap items-center gap-[9px]"
          onSubmit={(e) => {
            e.preventDefault();
            const trimmed = draft.trim();
            if (!trimmed || trimmed === bill.name) return setEditing(false);
            void run(async () => {
              await rename.mutateAsync({ id: bill.id, name: trimmed });
              setEditing(false);
            }, "Could not rename that bill.");
          }}
        >
          <label className="sr-only" htmlFor={`bill-${bill.id}`}>
            New name for {bill.name}
          </label>
          <Field
            id={`bill-${bill.id}`}
            className="min-w-0 flex-1 basis-[180px]"
            value={draft}
            autoFocus
            maxLength={60}
            onChange={(e) => setDraft(e.target.value)}
          />
          <Button type="submit" variant="primary" size="sm" disabled={busy}>
            Save
          </Button>
          <Button
            type="button"
            size="sm"
            onClick={() => {
              setDraft(bill.name);
              setEditing(false);
            }}
          >
            Cancel
          </Button>
        </form>
      ) : (
        <>
          {/* Wide enough to keep its months on one line; on a phone the buttons drop below. */}
          <span className="min-w-0 flex-1 basis-[190px] text-sm">
            <span className={cn("block font-medium", !bill.active && "text-muted")}>{bill.name}</span>
            {editable && bill.active ? (
              <button
                type="button"
                disabled={busy}
                aria-expanded={months !== undefined}
                aria-label={`${billMonthsLabel(bill.months)}. Change the months ${bill.name} is for`}
                onClick={() => setMonths(months === undefined ? bill.months : undefined)}
                className="flex min-h-8 cursor-pointer items-center gap-1.5 text-[12.5px] text-muted-2 focus-visible:outline-2 focus-visible:outline-brand"
              >
                {billMonthsLabel(bill.months)}
                <span className="font-medium text-brand underline decoration-brand/40 underline-offset-[3px]">Change</span>
              </button>
            ) : (
              <span className="block text-[12.5px] text-muted-2">{billMonthsLabel(bill.months)}</span>
            )}
          </span>
          {bill.active ? null : <Pill className="bg-chip text-slate">Retired</Pill>}

          {!editable ? null : confirming ? (
            <span className="flex flex-wrap items-center gap-2 text-[13px] text-muted">
              Remove {bill.name} for good?
              <Button
                size="sm"
                disabled={busy}
                onClick={() =>
                  void run(() => remove.mutateAsync(bill.id), "Could not remove that bill.").finally(() =>
                    setConfirming(false),
                  )
                }
              >
                Remove
              </Button>
              <Button size="sm" onClick={() => setConfirming(false)}>
                Keep it
              </Button>
            </span>
          ) : (
            <span className="flex flex-wrap items-center gap-2">
              {bill.active ? (
                <ButtonLink
                  size="sm"
                  href={`/fill/${thisMonth().year}/bill/${bill.id}`}
                  aria-label={`Fill in a year of ${bill.name}`}
                >
                  Fill in
                </ButtonLink>
              ) : null}
              <Button size="sm" disabled={busy} onClick={() => setEditing(true)}>
                Rename
              </Button>
              <Button
                size="sm"
                disabled={busy}
                onClick={() =>
                  void run(
                    () => setActive.mutateAsync({ id: bill.id, active: !bill.active }),
                    bill.active ? "Could not retire that bill." : "Could not bring that bill back.",
                  )
                }
              >
                {bill.active ? "Retire" : "Bring back"}
              </Button>
              <Button
                size="sm" className="text-muted"
                disabled={busy}
                onClick={() => setConfirming(true)}
              >
                Remove
              </Button>
            </span>
          )}
          {months === undefined ? null : (
            <div className="flex basis-full flex-col gap-2.5 pt-1 pb-1.5">
              <BillMonthsPicker initial={bill.months} onChange={setMonths} />
              <div className="flex gap-2">
                <Button
                  size="sm"
                  variant="primary"
                  disabled={busy || !months}
                  onClick={() =>
                    void run(async () => {
                      await saveMonths.mutateAsync({ id: bill.id, months: months! });
                      setMonths(undefined);
                    }, "Could not change that bill's months.")
                  }
                >
                  Save months
                </Button>
                <Button size="sm" onClick={() => setMonths(undefined)}>
                  Cancel
                </Button>
              </div>
            </div>
          )}
        </>
      )}
    </li>
  );
}
