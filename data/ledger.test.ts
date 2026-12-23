import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { testDb, acquireSuiteLock, releaseSuiteLock, truncateAll } from "@/test/db";
import type { Database } from "@/db/client";
import { seed, SEED_YEAR } from "@/db/seed";
import { StillReferenced } from "./errors";
import {
  billTypesForYear,
  createBillType,
  deleteBillType,
  listBillTypes,
  monthTotals,
  setAmounts,
  setBillAmount,
  setBillTypeActive,
  setBillTypeMonths,
  setRentAmount,
  tenanciesForMonth,
  yearSheet,
  yearsWithData,
  yearOnYear,
  yearTotals,
} from "./ledger";
import { changeRentFrom, createTenancy, createTenant, createUnit, endTenancy } from "./property";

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

describe("bill types are data", () => {
  it("adds one without a migration", async () => {
    await createBillType(database, "Internet");
    expect((await listBillTypes(database)).map((b) => b.name)).toContain("Internet");
  });

  it("keeps a retired type on the years that already have amounts for it", async () => {
    const internet = await createBillType(database, "Internet");
    await setBillAmount(database, internet.id, 2026, 3, { amount: 1200, status: "paid" });
    await setBillTypeActive(database, internet.id, false);

    expect((await billTypesForYear(database, 2026)).map((b) => b.name)).toContain("Internet");
    expect((await billTypesForYear(database, 2027)).map((b) => b.name)).not.toContain("Internet");
  });

  it("brings a retired type back without touching what it recorded", async () => {
    const internet = await createBillType(database, "Internet");
    await setBillAmount(database, internet.id, 2026, 3, { amount: 1200, status: "paid" });
    await setBillTypeActive(database, internet.id, false);
    await setBillTypeActive(database, internet.id, true);

    const sheet = await yearSheet(database, 2026);
    expect(sheet.months[2].bills[internet.id]).toEqual({ amount: 1200, status: "paid" });
  });

  it("refuses to delete a type with amounts, and allows one without", async () => {
    const used = await createBillType(database, "Internet");
    const unused = await createBillType(database, "Typo");
    await setBillAmount(database, used.id, 2026, 3, { amount: 1200, status: "paid" });

    await expect(deleteBillType(database, used.id)).rejects.toThrow(StillReferenced);
    await deleteBillType(database, unused.id);
    expect((await listBillTypes(database)).map((b) => b.name)).toEqual(["Internet"]);
  });
});

describe("recording money", () => {
  async function aTenancy() {
    const unit = await createUnit(database, "F1(B)", "back");
    const tenant = await createTenant(database, "Anwar");
    return createTenancy(database, {
      unitId: unit.id,
      tenantId: tenant.id,
      start: { year: 2026, month: 1 },
      end: null,
      expectedRent: 6000,
    });
  }

  it("creates a cell on first write and updates it after", async () => {
    const tenancy = await aTenancy();
    await setRentAmount(database, tenancy.id, 2026, 7, { amount: 5500, status: "paid" });
    expect((await monthTotals(database, 2026, 7)).rent).toBe(5500);

    await setRentAmount(database, tenancy.id, 2026, 7, { amount: 6000 });
    const totals = await monthTotals(database, 2026, 7);
    expect(totals.rent).toBe(6000);
  });

  it("changes a status without disturbing the amount", async () => {
    const tenancy = await aTenancy();
    await setRentAmount(database, tenancy.id, 2026, 7, { amount: 5500, status: "upcoming" });
    await setRentAmount(database, tenancy.id, 2026, 7, { status: "paid" });

    const sheet = await yearSheet(database, 2026);
    const unitId = sheet.units[0].id;
    expect(sheet.months[6].rent[unitId]).toMatchObject({ amount: 5500, status: "paid" });
  });

  it("stores pending as its own status, the way the owner's sheet marks a bill that is in but unpaid", async () => {
    const gas = await createBillType(database, "Gas");
    await setBillAmount(database, gas.id, 2026, 11, { amount: 1080, status: "pending" });

    const sheet = await yearSheet(database, 2026);
    expect(sheet.months[10].bills[gas.id]).toEqual({ amount: 1080, status: "pending" });
  });

  it("saves several months together, or none of them", async () => {
    const waste = await createBillType(database, "Waste");
    const month = (n: number, targetId = waste.id) => ({ targetId, month: n, amount: 300, status: "paid" as const });
    await setAmounts(database, "bill", 2026, [month(1), month(2), month(3)]);
    expect((await yearTotals(database, 2026)).bills).toBe(900);

    await expect(setAmounts(database, "bill", 2026, [month(4), month(5, 9999)])).rejects.toThrow();
    expect((await yearTotals(database, 2026)).bills).toBe(900);
  });

  it("names the tenancy each month's rent belongs to, so a column can be filled in", async () => {
    const tenancy = await aTenancy();
    await endTenancy(database, tenancy.id, { year: 2026, month: 6 });
    const sheet = await yearSheet(database, 2026);
    const cell = (month: number) => sheet.months[month - 1].rent[sheet.units[0].id];
    expect(cell(6)).toMatchObject({ tenancyId: tenancy.id, expectedRent: 6000 });
    expect(cell(7)).not.toHaveProperty("tenancyId");
  });

  it("leaves the second of two writes standing, with no lock", async () => {
    const tenancy = await aTenancy();
    await Promise.all([
      setRentAmount(database, tenancy.id, 2026, 7, { amount: 1 }),
      setRentAmount(database, tenancy.id, 2026, 7, { amount: 2 }),
    ]);
    expect([1, 2]).toContain((await monthTotals(database, 2026, 7)).rent);
  });
});

describe("a month only lists units someone was renting", () => {
  it("leaves out a unit whose tenancy had already ended", async () => {
    const unit = await createUnit(database, "F1(B)", "back");
    const tenant = await createTenant(database, "Anwar");
    const tenancy = await createTenancy(database, {
      unitId: unit.id,
      tenantId: tenant.id,
      start: { year: 2026, month: 1 },
      end: null,
      expectedRent: 6000,
    });
    await endTenancy(database, tenancy.id, { year: 2026, month: 6 });

    expect(await tenanciesForMonth(database, 2026, 3)).toHaveLength(1);
    expect(await tenanciesForMonth(database, 2026, 9)).toHaveLength(0);
  });
});

describe("the sheet reads the year the seed produced", () => {
  it("reports the same totals the app shows today", async () => {
    await seed(database);
    expect(await yearTotals(database, SEED_YEAR)).toEqual({
      rent: 115_100,
      bills: 34_110,
      kept: 80_990,
    });
  });

  it("gives every month a cell for every unit and bill type", async () => {
    await seed(database);
    const sheet = await yearSheet(database, SEED_YEAR);
    expect(sheet.months).toHaveLength(12);
    expect(sheet.units).toHaveLength(3);
    expect(sheet.billTypes.map((b) => b.name)).toEqual(["Water", "Gas", "Current"]);
    for (const month of sheet.months) {
      expect(Object.keys(month.rent)).toHaveLength(3);
      expect(Object.keys(month.bills)).toHaveLength(3);
    }
  });

  it("offers the years that hold data, newest first", async () => {
    await seed(database);
    const internet = await createBillType(database, "Internet");
    await setBillAmount(database, internet.id, 2027, 1, { amount: 900, status: "paid" });
    expect(await yearsWithData(database)).toEqual([2027, 2026]);
  });

  it("renders an untouched year as empty rather than failing", async () => {
    await seed(database);
    const sheet = await yearSheet(database, 2028);
    expect(sheet.months).toHaveLength(12);
    expect(await yearTotals(database, 2028)).toEqual({ rent: 0, bills: 0, kept: 0 });
  });

  it("shows an empty sheet when every unit and bill type is gone", async () => {
    const sheet = await yearSheet(database, 2026);
    expect(sheet.units).toEqual([]);
    expect(sheet.billTypes).toEqual([]);
    expect(sheet.months).toHaveLength(12);
  });
});

describe("a bill is only wanted in the months it is for", () => {
  const december = { now: new Date(2026, 11, 23) };
  /** The months of a year in which the bill is not expected to have a figure. */
  async function untracked(billId: number, year: number, options = december) {
    const sheet = await yearSheet(database, year, { everyBill: true, ...options });
    return sheet.months.filter((row) => row.bills[billId].untracked).map((row) => row.month);
  }

  it("goes by the months chosen, whatever has been recorded", async () => {
    const waste = await createBillType(database, "Waste", { from: { year: 2026, month: 12 } });
    await setBillAmount(database, waste.id, 2026, 9, { amount: 250, status: "paid" });
    /* September's figure still shows and counts; October and November are still not asked for. */
    expect(await untracked(waste.id, 2026)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 10, 11]);
    expect((await yearTotals(database, 2026)).bills).toBe(250);

    await setBillTypeMonths(database, waste.id, { only: [3, 9].map((month) => ({ year: 2026, month })) });
    expect(await untracked(waste.id, 2026)).toEqual([1, 2, 4, 5, 6, 7, 8, 10, 11, 12]);
    expect((await yearSheet(database, 2027, december)).billTypes).toEqual([]);

    await setBillTypeMonths(database, waste.id, { every: true });
    expect(await untracked(waste.id, 2026)).toEqual([]);
    expect(await untracked(waste.id, 2025)).toEqual([]);
  });

  /* The rest have no months chosen: bills from before there was a choice. */
  it("asks nothing of the months before a bill added in December", async () => {
    const waste = await createBillType(database, "Waste");
    /* Added and not yet recorded: this month is wanted, the eleven before it are not. */
    expect(await untracked(waste.id, 2026)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11]);

    await setBillAmount(database, waste.id, 2026, 12, { amount: 300, status: "paid" });
    expect(await untracked(waste.id, 2026)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11]);
    expect(await untracked(waste.id, 2027)).toEqual([]);
  });

  it("starts earlier once an earlier month is filled in, and then wants the months between", async () => {
    const waste = await createBillType(database, "Waste");
    await setBillAmount(database, waste.id, 2026, 12, { amount: 300, status: "paid" });
    await setBillAmount(database, waste.id, 2026, 9, { amount: 250 });
    expect(await untracked(waste.id, 2026)).toEqual([1, 2, 3, 4, 5, 6, 7, 8]);
  });

  it("keeps wanting a month missed after the bill started", async () => {
    const gas = await createBillType(database, "Gas");
    await setBillAmount(database, gas.id, 2025, 7, { amount: 1080, status: "paid" });
    expect(await untracked(gas.id, 2025)).toEqual([1, 2, 3, 4, 5, 6]);
    expect(await untracked(gas.id, 2026)).toEqual([]);
  });

  it("does not take a zero marked paid for the start, and still shows it as recorded", async () => {
    const waste = await createBillType(database, "Waste");
    await setBillAmount(database, waste.id, 2026, 2, { amount: 0, status: "paid" });
    await setBillAmount(database, waste.id, 2026, 12, { amount: 300, status: "paid" });
    expect(await untracked(waste.id, 2026)).toEqual([1, 3, 4, 5, 6, 7, 8, 9, 10, 11]);
  });

  it("leaves the bill out of a year that ended before it started, except where it can be typed in", async () => {
    const gas = await createBillType(database, "Gas");
    const waste = await createBillType(database, "Waste");
    await setBillAmount(database, gas.id, 2025, 1, { amount: 1080, status: "paid" });
    await setBillAmount(database, waste.id, 2026, 12, { amount: 300, status: "paid" });

    const names = async (everyBill: boolean) =>
      (await yearSheet(database, 2025, { everyBill, ...december })).billTypes.map((b) => b.name);
    expect(await names(false)).toEqual(["Gas"]);
    expect(await names(true)).toEqual(["Gas", "Waste"]);
  });
});

describe("the sheet marks a unit that changed hands", () => {
  async function aUnitLetTo(name: string) {
    const unit = await createUnit(database, "F1(B)", "back");
    const tenant = await createTenant(database, name);
    const tenancy = await createTenancy(database, {
      unitId: unit.id,
      tenantId: tenant.id,
      start: { year: 2026, month: 1 },
      end: null,
      expectedRent: 6000,
    });
    return { unit, tenant, tenancy };
  }

  it("marks the unit when a second tenant took it over", async () => {
    const { unit, tenancy } = await aUnitLetTo("Anwar");
    await endTenancy(database, tenancy.id, { year: 2026, month: 6 });
    const rehana = await createTenant(database, "Rehana");
    await createTenancy(database, {
      unitId: unit.id,
      tenantId: rehana.id,
      start: { year: 2026, month: 7 },
      end: null,
      expectedRent: 6500,
    });

    const sheet = await yearSheet(database, 2026);
    expect(sheet.handovers.map((h) => h.unitId)).toEqual([unit.id]);
  });

  it("leaves it unmarked when only the rent changed", async () => {
    const { tenancy } = await aUnitLetTo("Anwar");
    await changeRentFrom(database, tenancy.id, { year: 2026, month: 7 }, 7000);

    /* Two tenancies now, one tenant throughout — nobody moved, so the sheet
     * must not claim the unit changed hands. */
    const sheet = await yearSheet(database, 2026);
    expect(sheet.handovers).toEqual([]);
  });
});

describe("year against year", () => {
  it("compares a finished year with the whole year before it", async () => {
    const gas = await createBillType(database, "Gas");
    for (let month = 1; month <= 12; month += 1) {
      await setBillAmount(database, gas.id, 2024, month, { amount: 1000, status: "paid" });
      await setBillAmount(database, gas.id, 2025, month, { amount: 1100, status: "paid" });
    }
    const rows = await yearOnYear(database, new Date("2026-11-27T12:00:00Z"));
    const y2025 = rows.find((r) => r.year === 2025)!;
    expect(y2025).toMatchObject({ partial: false, throughMonth: 12 });
    expect(y2025.totals.bills).toBe(13_200);
    expect(y2025.previous?.bills).toBe(12_000);
    expect(rows.find((r) => r.year === 2024)!.previous).toBeNull();
  });

  it("compares the running year with the same months of the year before", async () => {
    const unit = await createUnit(database, "B1", "ground");
    const tenant = await createTenant(database, "Kamal");
    const tenancy = await createTenancy(database, {
      unitId: unit.id,
      tenantId: tenant.id,
      start: { year: 2025, month: 1 },
      end: null,
      expectedRent: 11_000,
    });
    for (let month = 1; month <= 12; month += 1) {
      await setRentAmount(database, tenancy.id, 2025, month, { amount: 11_000, status: "paid" });
    }
    for (let month = 1; month <= 11; month += 1) {
      await setRentAmount(database, tenancy.id, 2026, month, { amount: 11_500, status: "paid" });
    }

    const rows = await yearOnYear(database, new Date("2026-11-27T12:00:00Z"));
    const y2026 = rows.find((r) => r.year === 2026)!;
    expect(y2026).toMatchObject({ partial: true, throughMonth: 11 });
    expect(y2026.totals.rent).toBe(11 * 11_500);
    /* January to November of 2025, not all twelve months of it. */
    expect(y2026.previous?.rent).toBe(11 * 11_000);
    expect(y2026.totals.kept).toBe(y2026.totals.rent - y2026.totals.bills);
  });
});
