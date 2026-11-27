"use client";

import { useState, type FormEvent } from "react";
import {
  useBillTypes,
  useCreateBillType,
  useDeleteBillType,
  useMe,
  useRenameBillType,
  useSetBillTypeActive,
} from "@/components/hooks";
import { PlusIcon } from "@/components/icons";
import { Button, Card, Field, Notice, PageHeading, Pill } from "@/components/ui";
import { ApiError, type BillType } from "@/lib/api";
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
 */
export function BillsScreen() {
  const types = useBillTypes();
  const create = useCreateBillType();
  const { data: me } = useMe();
  const editable = me?.actor?.role === "owner" || me?.actor?.role === "super_admin";
  const [name, setName] = useState("");
  const [error, setError] = useState<string | null>(null);

  async function add(event: FormEvent) {
    event.preventDefault();
    const trimmed = name.trim();
    if (!trimmed) return;
    setError(null);
    try {
      await create.mutateAsync({ name: trimmed });
      setName("");
    } catch (err) {
      setError(message(err, "Could not add that bill."));
    }
  }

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
            ? "Add a bill — internet, a service charge — and it appears in every month from now on. Retire one you no longer pay: past months keep their figures."
            : "The bills recorded each month. Only the owner and family members who can edit change this list."}
        </p>

        {editable ? (
          <form onSubmit={add} className="mb-4 flex flex-wrap items-center gap-[9px]">
            <label className="sr-only" htmlFor="new-bill">
              New bill
            </label>
            <Field
              id="new-bill"
              className="min-w-0 flex-1 basis-[220px]"
              value={name}
              placeholder="New bill, e.g. Internet"
              onChange={(e) => setName(e.target.value)}
              maxLength={60}
            />
            <Button type="submit" variant="primary" disabled={create.isPending || name.trim() === ""}>
              <PlusIcon className="size-3.5" />
              {create.isPending ? "Adding…" : "Add the bill"}
            </Button>
          </form>
        ) : null}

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

function BillRow({
  bill,
  last,
  editable,
  onError,
}: {
  bill: BillType;
  last: boolean;
  editable: boolean;
  onError: (m: string | null) => void;
}) {
  const rename = useRenameBillType();
  const setActive = useSetBillTypeActive();
  const remove = useDeleteBillType();
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(bill.name);
  const [confirming, setConfirming] = useState(false);
  const busy = rename.isPending || setActive.isPending || remove.isPending;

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
          <Button type="submit" variant="primary" className="px-3 py-1.5 text-[13px]" disabled={busy}>
            Save
          </Button>
          <Button
            type="button"
            className="px-3 py-1.5 text-[13px]"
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
          <span className={cn("min-w-0 flex-1 text-sm font-medium", !bill.active && "text-muted")}>{bill.name}</span>
          {bill.active ? null : <Pill className="bg-chip text-slate">Retired</Pill>}

          {!editable ? null : confirming ? (
            <span className="flex flex-wrap items-center gap-2 text-[13px] text-muted">
              Remove {bill.name} for good?
              <Button
                className="px-3 py-1.5 text-[13px]"
                disabled={busy}
                onClick={() =>
                  void run(() => remove.mutateAsync(bill.id), "Could not remove that bill.").finally(() =>
                    setConfirming(false),
                  )
                }
              >
                Remove
              </Button>
              <Button className="px-3 py-1.5 text-[13px]" onClick={() => setConfirming(false)}>
                Keep it
              </Button>
            </span>
          ) : (
            <span className="flex flex-wrap items-center gap-2">
              <Button className="px-3 py-1.5 text-[13px]" disabled={busy} onClick={() => setEditing(true)}>
                Rename
              </Button>
              <Button
                className="px-3 py-1.5 text-[13px]"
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
                className="px-3 py-1.5 text-[13px] text-muted"
                disabled={busy}
                onClick={() => setConfirming(true)}
              >
                Remove
              </Button>
            </span>
          )}
        </>
      )}
    </li>
  );
}
