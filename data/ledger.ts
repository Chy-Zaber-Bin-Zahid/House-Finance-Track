import { and, asc, eq, sql } from "drizzle-orm";
import type { Database } from "@/db/client";
import { billEntries, billTypes, rentEntries, tenancies, tenants, units } from "@/db/schema";
import { NotFound, StillReferenced } from "./errors";
import type { EntryStatus } from "@/lib/api";
import { covers, fromPeriod } from "./period";

export type { EntryStatus };

/* ------------------------------- bill types ------------------------------ */

export async function listBillTypes(db: Database) {
  return db.select().from(billTypes).orderBy(asc(billTypes.id));
}

export async function createBillType(db: Database, name: string) {
  const [row] = await db.insert(billTypes).values({ name: name.trim() }).returning();
  return row;
}

export async function renameBillType(db: Database, id: number, name: string) {
  const [row] = await db.update(billTypes).set({ name: name.trim() }).where(eq(billTypes.id, id)).returning();
  if (!row) throw new NotFound("No such bill type.");
  return row;
}

/** Retiring hides a type from future months and leaves the ones it already has. */
export async function setBillTypeActive(db: Database, id: number, active: boolean) {
  const [row] = await db.update(billTypes).set({ active }).where(eq(billTypes.id, id)).returning();
  if (!row) throw new NotFound("No such bill type.");
  return row;
}

export async function deleteBillType(db: Database, id: number) {
  try {
    const deleted = await db.delete(billTypes).where(eq(billTypes.id, id)).returning();
    if (deleted.length === 0) throw new NotFound("No such bill type.");
  } catch (error) {
    if (error instanceof NotFound) throw error;
    const cause = (error as { cause?: { constraint_name?: string } }).cause;
    if (cause?.constraint_name) {
      throw new StillReferenced(
        "This bill type has amounts recorded against it, so it cannot be deleted. Retire it instead — old months keep showing it.",
      );
    }
    throw error;
  }
}

/* --------------------------------- money --------------------------------- */

export async function setRentAmount(
  db: Database,
  tenancyId: number,
  year: number,
  month: number,
  patch: { amount?: number; status?: EntryStatus },
) {
  const [row] = await db
    .insert(rentEntries)
    .values({
      tenancyId,
      year,
      month,
      amount: patch.amount ?? 0,
      status: patch.status ?? "upcoming",
    })
    .onConflictDoUpdate({
      target: [rentEntries.tenancyId, rentEntries.year, rentEntries.month],
      set: {
        ...(patch.amount === undefined ? {} : { amount: patch.amount }),
        ...(patch.status === undefined ? {} : { status: patch.status }),
      },
    })
    .returning();
  return row;
}

export async function setBillAmount(
  db: Database,
  billTypeId: number,
  year: number,
  month: number,
  patch: { amount?: number; status?: EntryStatus },
) {
  const [row] = await db
    .insert(billEntries)
    .values({
      billTypeId,
      year,
      month,
      amount: patch.amount ?? 0,
      status: patch.status ?? "upcoming",
    })
    .onConflictDoUpdate({
      target: [billEntries.billTypeId, billEntries.year, billEntries.month],
      set: {
        ...(patch.amount === undefined ? {} : { amount: patch.amount }),
        ...(patch.status === undefined ? {} : { status: patch.status }),
      },
    })
    .returning();
  return row;
}

/* --------------------------------- views --------------------------------- */

/** Which bill types a year shows: active ones, plus retired ones that carry amounts. */
export async function billTypesForYear(db: Database, year: number) {
  const all = await listBillTypes(db);
  const used = await db
    .selectDistinct({ id: billEntries.billTypeId })
    .from(billEntries)
    .where(eq(billEntries.year, year));
  const usedIds = new Set(used.map((u) => u.id));
  return all.filter((type) => type.active || usedIds.has(type.id));
}

/** Which tenancies were running in a given month — a unit with none records nothing. */
export async function tenanciesForMonth(db: Database, year: number, month: number) {
  const rows = await db
    .select({
      id: tenancies.id,
      period: tenancies.period,
      expectedRent: tenancies.expectedRent,
      unitId: units.id,
      unitLabel: units.label,
      tenantName: tenants.name,
    })
    .from(tenancies)
    .innerJoin(units, eq(units.id, tenancies.unitId))
    .innerJoin(tenants, eq(tenants.id, tenancies.tenantId))
    .orderBy(asc(units.id));

  return rows.filter((r) => covers(r.period, year, month));
}

export type SheetCell = { amount: number; status: EntryStatus };

const MONTHS = Array.from({ length: 12 }, (_, i) => i + 1);

/** The whole year, in the shape the sheet reads. */
export async function yearSheet(db: Database, year: number) {
  const types = await billTypesForYear(db, year);
  const allUnits = await db.select().from(units).orderBy(asc(units.id));

  const held = await db
    .select({
      id: tenancies.id,
      period: tenancies.period,
      unitId: tenancies.unitId,
      tenantId: tenancies.tenantId,
      tenantName: tenants.name,
    })
    .from(tenancies)
    .innerJoin(tenants, eq(tenants.id, tenancies.tenantId));

  const rent = await db.select().from(rentEntries).where(eq(rentEntries.year, year));
  const bills = await db.select().from(billEntries).where(eq(billEntries.year, year));

  const months = Array.from({ length: 12 }, (_, i) => {
    const month = i + 1;

    const billCells: Record<number, SheetCell> = {};
    for (const type of types) {
      const found = bills.find((b) => b.billTypeId === type.id && b.month === month);
      billCells[type.id] = { amount: found?.amount ?? 0, status: found?.status ?? "upcoming" };
    }

    const rentCells: Record<number, SheetCell & { tenantName: string | null }> = {};
    for (const unit of allUnits) {
      const running = held.find((t) => t.unitId === unit.id && covers(t.period, year, month));
      const found = running
        ? rent.find((r) => r.tenancyId === running.id && r.month === month)
        : undefined;
      rentCells[unit.id] = {
        amount: found?.amount ?? 0,
        status: found?.status ?? "upcoming",
        tenantName: running?.tenantName ?? null,
      };
    }

    return { month, bills: billCells, rent: rentCells };
  });

  return {
    year,
    billTypes: types,
    units: allUnits,
    months,
    /*
     * Only tenancies that touch this year. Filtering by unit alone marks a unit
     * that changed hands in 2023 as having changed hands in 2026, which is the
     * opposite of what the marker on the sheet says.
     */
    handovers: allUnits
      .map((unit) => ({
        unitId: unit.id,
        running: held.filter(
          (t) => t.unitId === unit.id && MONTHS.some((month) => covers(t.period, year, month)),
        ),
      }))
      /*
       * Distinct tenants, not distinct tenancies. A rent change splits one
       * tenancy in two with nobody moving, and counting rows would mark that
       * unit as having changed hands when it only changed price.
       */
      .filter((h) => new Set(h.running.map((t) => t.tenantId)).size > 1)
      .map((h) => ({
        unitId: h.unitId,
        tenancies: h.running.map((t) => ({ tenantName: t.tenantName, ...fromPeriod(t.period) })),
      })),
  };
}

export async function yearTotals(db: Database, year: number) {
  const [rent] = await db
    .select({ total: sql<number>`coalesce(sum(${rentEntries.amount}), 0)::int` })
    .from(rentEntries)
    .where(eq(rentEntries.year, year));
  const [bill] = await db
    .select({ total: sql<number>`coalesce(sum(${billEntries.amount}), 0)::int` })
    .from(billEntries)
    .where(eq(billEntries.year, year));
  return { rent: rent.total, bills: bill.total, kept: rent.total - bill.total };
}

export type YearTotals = { rent: number; bills: number; kept: number };

/** Rent and bills summed per year, over January to `throughMonth` when given. */
async function totalsPerYear(db: Database, throughMonth?: number): Promise<Map<number, YearTotals>> {
  const rentFilter = throughMonth ? sql`${rentEntries.month} <= ${throughMonth}` : undefined;
  const billFilter = throughMonth ? sql`${billEntries.month} <= ${throughMonth}` : undefined;
  const [rent, bills] = await Promise.all([
    db
      .select({ year: rentEntries.year, total: sql<number>`coalesce(sum(${rentEntries.amount}), 0)::int` })
      .from(rentEntries)
      .where(rentFilter)
      .groupBy(rentEntries.year),
    db
      .select({ year: billEntries.year, total: sql<number>`coalesce(sum(${billEntries.amount}), 0)::int` })
      .from(billEntries)
      .where(billFilter)
      .groupBy(billEntries.year),
  ]);
  const out = new Map<number, YearTotals>();
  const row = (year: number) => out.get(year) ?? out.set(year, { rent: 0, bills: 0, kept: 0 }).get(year)!;
  for (const r of rent) row(r.year).rent = r.total;
  for (const b of bills) row(b.year).bills = b.total;
  for (const t of out.values()) t.kept = t.rent - t.bills;
  return out;
}

export type YearOnYear = {
  year: number;
  /** The year still running: its figures and its comparison stop at `throughMonth`. */
  partial: boolean;
  throughMonth: number;
  totals: YearTotals;
  /** The year before, over the same months, or null when it holds nothing. */
  previous: YearTotals | null;
};

/**
 * Every year with figures, oldest first, each beside the year before it.
 *
 * A finished year is compared with the whole of the year before. The year
 * still running is compared with the same months of the year before — its
 * January to November against the previous January to November — because a
 * year that has eleven months in it set against one that has twelve always
 * looks like a fall.
 */
export async function yearOnYear(db: Database, now: Date = new Date()): Promise<YearOnYear[]> {
  const thisYear = now.getFullYear();
  const thisMonth = now.getMonth() + 1;
  const [whole, soFar] = await Promise.all([totalsPerYear(db), totalsPerYear(db, thisMonth)]);

  return [...whole.keys()]
    .sort((a, b) => a - b)
    .map((year) => {
      const partial = year === thisYear;
      const source = partial ? soFar : whole;
      return {
        year,
        partial,
        throughMonth: partial ? thisMonth : 12,
        totals: source.get(year) ?? { rent: 0, bills: 0, kept: 0 },
        previous: source.get(year - 1) ?? null,
      };
    });
}

/** Which years hold any data, so the app can offer them. */
export async function yearsWithData(db: Database): Promise<number[]> {
  const rent = await db.selectDistinct({ year: rentEntries.year }).from(rentEntries);
  const bills = await db.selectDistinct({ year: billEntries.year }).from(billEntries);
  return [...new Set([...rent, ...bills].map((r) => r.year))].sort((a, b) => b - a);
}

export async function monthTotals(db: Database, year: number, month: number) {
  const [rent] = await db
    .select({ total: sql<number>`coalesce(sum(${rentEntries.amount}), 0)::int` })
    .from(rentEntries)
    .where(and(eq(rentEntries.year, year), eq(rentEntries.month, month)));
  const [bill] = await db
    .select({ total: sql<number>`coalesce(sum(${billEntries.amount}), 0)::int` })
    .from(billEntries)
    .where(and(eq(billEntries.year, year), eq(billEntries.month, month)));
  return { rent: rent.total, bills: bill.total, kept: rent.total - bill.total };
}
