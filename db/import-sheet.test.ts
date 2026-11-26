import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import type { Database } from "@/db/client";
import { auditEvents, tenancies, tenants } from "@/db/schema";
import { createBillType, setBillAmount, yearSheet } from "@/data/ledger";
import { fromPeriod } from "@/data/period";
import { createTenancy, createTenant, createUnit } from "@/data/property";
import { acquireSuiteLock, releaseSuiteLock, testDb, truncateAll } from "@/test/db";
import { every, from, sheetCsv, type FixtureColumn } from "@/test/sheet-fixture";
import { applyImport, describePlan, hasWork, IMPORT_ACTOR, planImport } from "./import-sheet";
import { parseSheetYear } from "./sheet-csv";

const { db, close } = testDb();
const database = db as unknown as Database;

beforeAll(async () => {
  await acquireSuiteLock(db);
});

beforeEach(async () => {
  await truncateAll(db);
});

afterAll(async () => {
  await releaseSuiteLock(db);
  await close();
});

/*
 * Shaped like the real thing: F1(B) let from July of the first year and still
 * let; F1(F) let for three months, empty for four, then let again; one bill
 * pending in the last month with figures.
 */
const gas2025: FixtureColumn = { heading: "Gas Bill", cells: every(1080) };
const f1b2025: FixtureColumn = { heading: "F1(B) Rent", cells: from(7, 5500) };
const f1f2025: FixtureColumn = {
  heading: "F1(F) Rent",
  cells: Array.from({ length: 12 }, (_, i) =>
    i + 1 === 9 ? [2600, "Paid"] : i + 1 >= 10 && i + 1 <= 11 ? [6000, "Paid"] : [0, "Upcoming"],
  ),
};
const gas2026: FixtureColumn = {
  heading: "Gas Bill",
  cells: [...every(1080).slice(0, 10), [1080, "Pending"], [0, "Upcoming"]],
};
const f1b2026: FixtureColumn = {
  heading: "F1(B) Rent",
  cells: [...every(6000).slice(0, 9), [7000, "Paid"], [7000, "Paid"], [0, "Upcoming"]],
};
const f1f2026: FixtureColumn = {
  heading: "F1(F) Rent",
  cells: Array.from({ length: 12 }, (_, i) => (i + 1 >= 4 && i + 1 <= 11 ? [6500, "Paid"] : [0, "Upcoming"])),
};

const sheets = () => [
  parseSheetYear(sheetCsv([gas2025, f1b2025, f1f2025]), 2025),
  parseSheetYear(sheetCsv([gas2026, f1b2026, f1f2026]), 2026),
];

describe("planning", () => {
  it("writes nothing while it plans", async () => {
    const plan = await planImport(database, sheets(), { createTenancies: true });
    expect(hasWork(plan)).toBe(true);
    expect(await database.select().from(tenancies)).toHaveLength(0);
  });

  it("reports rent nobody holds instead of guessing a tenant", async () => {
    await createUnit(database, "F1(B)", "back");
    await createUnit(database, "F1(F)", "front");

    const plan = await planImport(database, sheets(), { createTenancies: false });

    expect(plan.rentWrites).toHaveLength(0);
    expect(plan.newTenancies).toHaveLength(0);
    expect(plan.needTenancy.map((n) => [n.unit, n.start, n.end])).toEqual([
      ["F1(B)", { year: 2025, month: 7 }, { year: 2026, month: 11 }],
      ["F1(F)", { year: 2025, month: 9 }, { year: 2025, month: 11 }],
      ["F1(F)", { year: 2026, month: 4 }, { year: 2026, month: 11 }],
    ]);
    expect(describePlan(plan)).toContain("no tenancy covering it");
  });

  it("names a unit the app does not have, rather than inventing it", async () => {
    const plan = await planImport(database, sheets(), { createTenancies: false });
    expect(plan.missingUnits.map((m) => m.unit)).toEqual(["F1(B)", "F1(F)"]);
    expect(plan.newUnits).toEqual([]);
  });

  it("puts rent on the tenancy that already covers the month", async () => {
    const unit = await createUnit(database, "F1(B)", "back");
    const tenant = await createTenant(database, "Anwar Hossain");
    const tenancy = await createTenancy(database, {
      unitId: unit.id,
      tenantId: tenant.id,
      start: { year: 2025, month: 7 },
      end: null,
      expectedRent: 5500,
    });

    const plan = await planImport(database, sheets(), { createTenancies: false });
    const f1b = plan.rentWrites.filter((w) => w.unit === "F1(B)");
    expect(f1b.length).toBe(6 + 11);
    expect(f1b.every((w) => "id" in w.tenancy && w.tenancy.id === tenancy.id)).toBe(true);
  });
});

describe("placeholder tenancies", () => {
  it("makes one per unbroken run, across New Year, and leaves the current one open", async () => {
    const plan = await planImport(database, sheets(), { createTenancies: true });

    expect(plan.newUnits).toEqual(["F1(B)", "F1(F)"]);
    expect(plan.newTenancies.map((t) => [t.unit, t.start, t.end, t.expectedRent])).toEqual([
      ["F1(B)", { year: 2025, month: 7 }, null, 7000],
      ["F1(F)", { year: 2025, month: 9 }, { year: 2025, month: 11 }, 6000],
      ["F1(F)", { year: 2026, month: 4 }, null, 6500],
    ]);
    expect(plan.newTenancies[0].tenantName).toBe("F1(B) tenant from Jul 2025");
  });

  it("closes a run that stops before the sheet does", async () => {
    const plan = await planImport(database, [parseSheetYear(sheetCsv([gas2025, f1f2025]), 2025)], {
      createTenancies: true,
    });
    /* Gas runs to December, so the sheet's "now" is December and F1(F) left in November. */
    expect(plan.newTenancies[0].end).toEqual({ year: 2025, month: 11 });
  });
});

describe("writing", () => {
  it("lands every figure where the year sheet reads it, in one go", async () => {
    await applyImport(database, await planImport(database, sheets(), { createTenancies: true }));

    const y2025 = await yearSheet(database, 2025);
    const y2026 = await yearSheet(database, 2026);
    const gas = y2026.billTypes.find((b) => b.name === "Gas")!;
    const f1b = y2026.units.find((u) => u.label === "F1(B)")!;
    const f1f = y2025.units.find((u) => u.label === "F1(F)")!;

    expect(y2026.months[10].bills[gas.id]).toEqual({ amount: 1080, status: "pending" });
    expect(y2026.months[9].rent[f1b.id]).toMatchObject({ amount: 7000, status: "paid" });
    expect(y2025.months[8].rent[f1f.id]).toMatchObject({ amount: 2600, status: "paid" });
    expect(y2025.months[11].rent[f1f.id]).toMatchObject({ amount: 0, tenantName: null });

    const periods = (await database.select().from(tenancies)).map((t) => fromPeriod(t.period));
    expect(periods).toContainEqual({ start: { year: 2025, month: 9 }, end: { year: 2025, month: 11 } });
    expect((await database.select().from(tenants))[0].notes).toMatch(/Rename them/);
  });

  it("is a no-op the second time", async () => {
    await applyImport(database, await planImport(database, sheets(), { createTenancies: true }));
    const again = await planImport(database, sheets(), { createTenancies: true });
    expect(hasWork(again)).toBe(false);
  });

  it("says which figures already in the app it will overwrite", async () => {
    const gas = await createBillType(database, "Gas");
    await setBillAmount(database, gas.id, 2026, 11, { amount: 1080, status: "paid" });

    const plan = await planImport(database, sheets(), { createTenancies: true });
    const november = plan.billWrites.find((w) => w.year === 2026 && w.month === 11)!;
    expect(november.from).toEqual({ amount: 1080, status: "paid" });
    expect(november.to).toEqual({ amount: 1080, status: "pending" });
    expect(describePlan(plan)).toContain("1 already in the app, will be overwritten");
  });

  it("leaves a line in the audit log for each year, signed by the import", async () => {
    await applyImport(database, await planImport(database, sheets(), { createTenancies: true }));
    const events = await database.select().from(auditEvents);
    expect(events.map((e) => [e.action, e.actorEmail, e.subject])).toEqual([
      ["sheet.imported", IMPORT_ACTOR, "2025 from the spreadsheet"],
      ["sheet.imported", IMPORT_ACTOR, "2026 from the spreadsheet"],
    ]);
  });
});
