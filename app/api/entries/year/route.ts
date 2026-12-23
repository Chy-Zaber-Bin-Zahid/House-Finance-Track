import { describeEntry, monthLabel, record } from "@/data/audit";
import { requireEditor, requireEditorForYear } from "@/data/guard";
import { currentActor, toResponse } from "@/data/http";
import { setAmounts, type EntryChange } from "@/data/ledger";
import { db } from "@/db/client";
import { isEntryStatus } from "@/lib/api";

function readChange(value: unknown): EntryChange | null {
  if (typeof value !== "object" || value === null) return null;
  const { targetId, month, amount, status } = value as Record<string, unknown>;
  if (!Number.isInteger(targetId) || !Number.isInteger(month) || !Number.isInteger(amount)) return null;
  if ((month as number) < 1 || (month as number) > 12 || (amount as number) < 0) return null;
  if (typeof status !== "string" || !isEntryStatus(status)) return null;
  return { targetId: targetId as number, month: month as number, amount: amount as number, status };
}

/** Several months of one bill, or of one unit's rent, saved together: all of them or none. */
export async function POST(request: Request) {
  try {
    requireEditor(await currentActor());

    const body = (await request.json()) as { kind?: unknown; year?: unknown; entries?: unknown };
    const { kind, year } = body;
    const entries = Array.isArray(body.entries) ? body.entries.map(readChange) : [];
    if (
      (kind !== "rent" && kind !== "bill") ||
      typeof year !== "number" ||
      !Number.isInteger(year) ||
      entries.length === 0 ||
      entries.length > 12 ||
      entries.some((entry) => entry === null)
    ) {
      return Response.json({ error: "Those are not months on the sheet." }, { status: 400 });
    }

    const actor = requireEditorForYear(await currentActor(), year);
    const changes = entries as EntryChange[];
    await setAmounts(db, kind, year, changes);

    /* One line for the whole act, under each name it touched — a unit that changed hands has two. */
    for (const targetId of new Set(changes.map((change) => change.targetId))) {
      const own = changes.filter((change) => change.targetId === targetId);
      await record(
        db,
        actor,
        kind === "rent" ? "entry.rent_set" : "entry.bill_set",
        `${await describeEntry(db, kind, targetId)} · ${own.length === 1 ? monthLabel(year, own[0].month) : `${own.length} months of ${year}`}`,
        own.map((c) => `${monthLabel(year, c.month).slice(0, 3)} ${c.amount} ${c.status}`).join(", "),
      );
    }

    return Response.json({ saved: changes.length });
  } catch (error) {
    return toResponse(error);
  }
}
