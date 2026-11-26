import { readFileSync } from "node:fs";
import { inArray } from "drizzle-orm";
import { setBillAmount, setRentAmount } from "@/data/ledger";
import { covers, fromPeriod, ordinal, toPeriod, type MonthRef } from "@/data/period";
import type { EntryStatus } from "@/lib/api";
import type { Database } from "./client";
import { auditEvents, billEntries, billTypes, rentEntries, tenancies, tenants, units } from "./schema";
import { parseSheetYear, yearFromFileName, type SheetCell, type SheetYear } from "./sheet-csv";

/**
 * Bringing the owner's spreadsheet into the ledger.
 *
 *   npm run db:import -- "Mirpur House Finance - 2025.csv" "Mirpur House Finance - 2026.csv"
 *
 * Reads, compares with what the database already holds, and prints what would
 * change. Nothing is written without `--write`, and then everything is written
 * in one transaction or nothing is.
 *
 * Running it again is safe: a cell that already matches the sheet is left
 * alone, so a second run reports nothing to do. Where the app and the sheet
 * disagree, the sheet wins — that is what importing it means — and the dry run
 * lists every such cell first.
 *
 * Rent belongs to a tenancy, and the sheet does not say who the tenants were.
 * A month with rent in it but no tenancy covering it in the app is reported,
 * not guessed at. `--create-tenancies` fills those gaps with clearly named
 * placeholder tenants, one per unbroken run of paid months, to be renamed on
 * the tenants screen afterwards.
 */

export type ImportOptions = { createTenancies: boolean };

type CellWrite = { year: number; month: number; from: SheetCell | null; to: SheetCell };

export type ImportPlan = {
  years: number[];
  newBillTypes: string[];
  newUnits: string[];
  /** Units the sheet has rent for that the app does not, when not creating them. */
  missingUnits: { unit: string; total: number }[];
  newTenancies: { unit: string; tenantName: string; start: MonthRef; end: MonthRef | null; expectedRent: number }[];
  /** Runs of rent with no tenancy to hold them, when not creating placeholders. */
  needTenancy: { unit: string; start: MonthRef; end: MonthRef; total: number }[];
  billWrites: (CellWrite & { billType: string })[];
  rentWrites: (CellWrite & { unit: string; tenancy: { id: number } | { newIndex: number } })[];
};

const SHORT = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const label = ({ year, month }: MonthRef) => `${SHORT[month - 1]} ${year}`;
const key = (name: string) => name.trim().replace(/\s+/g, " ").toLowerCase();
const same = (a: SheetCell, b: SheetCell) => a.amount === b.amount && a.status === b.status;
const NOTHING: SheetCell = { amount: 0, status: "upcoming" };

/** The sheet's last month with any money in it — the "now" an open tenancy runs on from. */
function lastActiveMonth(sheets: SheetYear[]): number {
  let last = 0;
  for (const sheet of sheets) {
    for (const column of [...sheet.bills, ...sheet.rent]) {
      column.months.forEach((cell, i) => {
        if (cell.amount > 0) last = Math.max(last, ordinal({ year: sheet.year, month: i + 1 }));
      });
    }
  }
  return last;
}

export async function planImport(db: Database, sheets: SheetYear[], options: ImportOptions): Promise<ImportPlan> {
  const years = [...new Set(sheets.map((s) => s.year))].sort();
  if (years.length !== sheets.length) throw new Error("The same year was given twice.");

  const existingTypes = await db.select().from(billTypes);
  const existingUnits = await db.select().from(units);
  const existingTenancies = await db.select().from(tenancies);
  const existingBills = years.length
    ? await db.select().from(billEntries).where(inArray(billEntries.year, years))
    : [];
  const existingRent = years.length
    ? await db.select().from(rentEntries).where(inArray(rentEntries.year, years))
    : [];

  const plan: ImportPlan = {
    years,
    newBillTypes: [],
    newUnits: [],
    missingUnits: [],
    newTenancies: [],
    needTenancy: [],
    billWrites: [],
    rentWrites: [],
  };

  /* ---------------------------------- bills --------------------------------- */

  for (const sheet of sheets) {
    for (const column of sheet.bills) {
      const type = existingTypes.find((t) => key(t.name) === key(column.name));
      if (!type && !plan.newBillTypes.some((n) => key(n) === key(column.name))) {
        plan.newBillTypes.push(column.name);
      }
      column.months.forEach((to, i) => {
        const month = i + 1;
        const row = type
          ? existingBills.find((b) => b.billTypeId === type.id && b.year === sheet.year && b.month === month)
          : undefined;
        const from = row ? { amount: row.amount, status: row.status as EntryStatus } : null;
        if (!same(from ?? NOTHING, to)) {
          plan.billWrites.push({ billType: type?.name ?? column.name, year: sheet.year, month, from, to });
        }
      });
    }
  }

  /* ---------------------------------- rent ---------------------------------- */

  /* One timeline per unit across every year given, so a run of rent that
   * crosses New Year becomes one tenancy rather than two. */
  const timelines = new Map<string, { unit: string; cells: { at: MonthRef; cell: SheetCell }[] }>();
  for (const sheet of sheets) {
    for (const column of sheet.rent) {
      const k = key(column.unit);
      const line = timelines.get(k) ?? { unit: column.unit, cells: [] };
      column.months.forEach((cell, i) => line.cells.push({ at: { year: sheet.year, month: i + 1 }, cell }));
      timelines.set(k, line);
    }
  }

  const now = lastActiveMonth(sheets);

  for (const [k, line] of timelines) {
    line.cells.sort((a, b) => ordinal(a.at) - ordinal(b.at));
    const unit = existingUnits.find((u) => key(u.label) === k);

    if (!unit && !options.createTenancies) {
      const total = line.cells.reduce((sum, c) => sum + c.cell.amount, 0);
      if (total > 0) plan.missingUnits.push({ unit: line.unit, total });
      continue;
    }
    if (!unit) plan.newUnits.push(line.unit);

    const held = unit ? existingTenancies.filter((t) => t.unitId === unit.id) : [];
    const uncovered: { at: MonthRef; cell: SheetCell }[] = [];

    for (const { at, cell } of line.cells) {
      const tenancy = held.find((t) => covers(t.period, at.year, at.month));
      if (tenancy) {
        const row = existingRent.find(
          (r) => r.tenancyId === tenancy.id && r.year === at.year && r.month === at.month,
        );
        const from = row ? { amount: row.amount, status: row.status as EntryStatus } : null;
        if (!same(from ?? NOTHING, cell)) {
          plan.rentWrites.push({ unit: unit!.label, ...at, from, to: cell, tenancy: { id: tenancy.id } });
        }
      } else if (cell.amount > 0) {
        uncovered.push({ at, cell });
      }
      /* A zero in a month nobody was renting records nothing, and the sheet
       * shows it as zero anyway. */
    }

    /* Unbroken runs of months: each is one stretch somebody was paying. */
    const runs: { at: MonthRef; cell: SheetCell }[][] = [];
    for (const entry of uncovered) {
      const run = runs.at(-1);
      if (run && ordinal(entry.at) === ordinal(run.at(-1)!.at) + 1) run.push(entry);
      else runs.push([entry]);
    }

    for (const run of runs) {
      const start = run[0].at;
      const last = run.at(-1)!.at;
      const total = run.reduce((sum, c) => sum + c.cell.amount, 0);

      if (!options.createTenancies) {
        plan.needTenancy.push({ unit: line.unit, start, end: last, total });
        continue;
      }

      /*
       * Still paying at the sheet's latest month, with no later tenancy in the
       * app to collide with: they are still there, so leave it open. Anything
       * else ended when the money stopped.
       */
      const ongoing =
        ordinal(last) === now && !held.some((t) => ordinal(fromPeriod(t.period).start) > ordinal(last));
      const newIndex = plan.newTenancies.length;
      plan.newTenancies.push({
        unit: unit?.label ?? line.unit,
        tenantName: `${unit?.label ?? line.unit} tenant from ${label(start)}`,
        start,
        end: ongoing ? null : last,
        expectedRent: run.at(-1)!.cell.amount,
      });
      for (const { at, cell } of run) {
        plan.rentWrites.push({ unit: unit?.label ?? line.unit, ...at, from: null, to: cell, tenancy: { newIndex } });
      }
    }
  }

  return plan;
}

export function hasWork(plan: ImportPlan): boolean {
  return (
    plan.newBillTypes.length + plan.newUnits.length + plan.newTenancies.length + plan.billWrites.length + plan.rentWrites.length >
    0
  );
}

/* --------------------------------- reporting -------------------------------- */

const cellText = (c: SheetCell | null) => (c ? `${c.amount} ${c.status}` : "nothing");

export function describePlan(plan: ImportPlan, verbose = false): string {
  const out: string[] = [];
  const line = (s = "") => out.push(s);

  line(`Years: ${plan.years.join(", ")}`);
  line();

  if (plan.newBillTypes.length) line(`New bill types: ${plan.newBillTypes.join(", ")}`);
  if (plan.newUnits.length) line(`New units: ${plan.newUnits.join(", ")}`);
  if (plan.newBillTypes.length || plan.newUnits.length) line();

  for (const year of plan.years) {
    const bills = plan.billWrites.filter((w) => w.year === year);
    const rent = plan.rentWrites.filter((w) => w.year === year);
    line(`${year}: ${bills.length} bill ${bills.length === 1 ? "cell" : "cells"} and ${rent.length} rent ${rent.length === 1 ? "cell" : "cells"} to write`);

    const groups = new Map<string, CellWrite[]>();
    for (const w of bills) groups.set(`${w.billType} bill`, [...(groups.get(`${w.billType} bill`) ?? []), w]);
    for (const w of rent) groups.set(`${w.unit} rent`, [...(groups.get(`${w.unit} rent`) ?? []), w]);
    for (const [name, writes] of groups) {
      const changed = writes.filter((w) => w.from !== null).length;
      line(`  ${name.padEnd(16)} ${writes.length} ${writes.length === 1 ? "month" : "months"}${changed ? ` (${changed} already in the app, will be overwritten)` : ""}`);
      if (verbose) {
        for (const w of writes) line(`      ${label(w).padEnd(9)} ${cellText(w.from)} → ${cellText(w.to)}`);
      }
    }
  }

  if (plan.newTenancies.length) {
    line();
    line("Placeholder tenancies to create (rename the tenants on the tenants screen afterwards):");
    for (const t of plan.newTenancies) {
      const range = `${label(t.start)} – ${t.end ? label(t.end) : "still renting"}`;
      line(`  ${t.unit.padEnd(8)} ${range.padEnd(26)} "${t.tenantName}", rent ${t.expectedRent}`);
    }
  }

  if (plan.needTenancy.length || plan.missingUnits.length) {
    line();
    line("Not imported — rent with nobody to hold it:");
    for (const m of plan.missingUnits) line(`  ${m.unit}: there is no unit with this name in the app (${m.total} in rent).`);
    for (const n of plan.needTenancy) {
      line(`  ${n.unit}: ${label(n.start)} – ${label(n.end)} has ${n.total} in rent but no tenancy covering it.`);
    }
    line("  Let the unit to the right tenant for those months on the units screen and run this again,");
    line("  or run again with --create-tenancies to add placeholder tenants you can rename later.");
  }

  return out.join("\n");
}

/* ---------------------------------- writing --------------------------------- */

/** The name the audit log shows for changes this script made. */
export const IMPORT_ACTOR = "sheet import";

export async function applyImport(db: Database, plan: ImportPlan): Promise<void> {
  await db.transaction(async (tx) => {
    const t = tx as unknown as Database;

    const typeIds = new Map<string, number>();
    for (const row of await t.select().from(billTypes)) typeIds.set(key(row.name), row.id);
    for (const name of plan.newBillTypes) {
      const [row] = await t.insert(billTypes).values({ name }).returning();
      typeIds.set(key(name), row.id);
    }

    const unitIds = new Map<string, number>();
    for (const row of await t.select().from(units)) unitIds.set(key(row.label), row.id);
    for (const unitLabel of plan.newUnits) {
      const [row] = await t.insert(units).values({ label: unitLabel }).returning();
      unitIds.set(key(unitLabel), row.id);
    }

    const tenancyIds: number[] = [];
    for (const n of plan.newTenancies) {
      const [tenant] = await t
        .insert(tenants)
        .values({
          name: n.tenantName,
          notes: "Created by the sheet import, which does not know who the tenant was. Rename them and add their phone number.",
        })
        .returning();
      const [tenancy] = await t
        .insert(tenancies)
        .values({
          unitId: unitIds.get(key(n.unit))!,
          tenantId: tenant.id,
          period: toPeriod(n.start, n.end),
          expectedRent: n.expectedRent,
        })
        .returning();
      tenancyIds.push(tenancy.id);
    }

    for (const w of plan.billWrites) {
      await setBillAmount(t, typeIds.get(key(w.billType))!, w.year, w.month, w.to);
    }
    for (const w of plan.rentWrites) {
      const tenancyId = "id" in w.tenancy ? w.tenancy.id : tenancyIds[w.tenancy.newIndex];
      await setRentAmount(t, tenancyId, w.year, w.month, w.to);
    }

    /* One line per year in the audit log, so the owner can see when the
     * sheet's figures arrived and that no person typed them. */
    for (const year of plan.years) {
      const bills = plan.billWrites.filter((w) => w.year === year).length;
      const rent = plan.rentWrites.filter((w) => w.year === year).length;
      if (bills + rent === 0) continue;
      await t.insert(auditEvents).values({
        accountId: null,
        actorEmail: IMPORT_ACTOR,
        action: "sheet.imported",
        subject: `${year} from the spreadsheet`,
        detail: `${bills} bill and ${rent} rent ${bills + rent === 1 ? "cell" : "cells"} written`,
      });
    }
  });
}

/* ------------------------------------ CLI ----------------------------------- */

const USAGE = `Usage: npm run db:import -- <year tab>.csv [more.csv …] [--write] [--create-tenancies] [--verbose] [--year YYYY]

  Download each year's tab from Google Sheets with File → Download → Comma-separated values.
  The year is read from the file name ("Mirpur House Finance - 2025.csv"); pass --year
  when importing a single file whose name has no year in it.

  --write              apply the changes (without it, nothing is written)
  --create-tenancies   add placeholder tenants for rent no tenancy covers
  --verbose            list every cell that would change`;

async function main(argv: string[]) {
  const flags = new Set(argv.filter((a) => a.startsWith("--") && a !== "--year"));
  const yearAt = argv.indexOf("--year");
  const forcedYear = yearAt === -1 ? null : Number(argv[yearAt + 1]);
  const files = argv.filter((a, i) => !a.startsWith("--") && !(yearAt !== -1 && i === yearAt + 1));

  const unknown = [...flags].filter((f) => !["--write", "--create-tenancies", "--verbose", "--help"].includes(f));
  if (files.length === 0 || flags.has("--help") || unknown.length) {
    if (unknown.length) console.error(`Unknown option: ${unknown.join(", ")}\n`);
    console.log(USAGE);
    process.exitCode = files.length === 0 || unknown.length ? 1 : 0;
    return;
  }
  if (forcedYear !== null && (files.length !== 1 || !Number.isInteger(forcedYear))) {
    throw new Error("--year takes a four-digit year and works with a single file.");
  }

  const sheets = files.map((file) => {
    const year = forcedYear ?? yearFromFileName(file);
    if (!year) throw new Error(`Cannot tell which year "${file}" is. Put the year in its name, or pass --year.`);
    return parseSheetYear(readFileSync(file, "utf8"), year);
  });

  /* Read .env.local the way `next dev` does, so this runs without exporting
   * anything first. A DATABASE_URL already in the environment wins. */
  const { loadEnvConfig } = await import("@next/env");
  loadEnvConfig(process.cwd(), true, { info: () => {}, error: console.error });
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL is not set. Copy .env.example to .env.local.");

  const { connect } = await import("./connect");
  const { db, close } = connect(url);
  try {
    const database = db as unknown as Database;
    const plan = await planImport(database, sheets, { createTenancies: flags.has("--create-tenancies") });

    console.log(describePlan(plan, flags.has("--verbose")));
    console.log();

    if (!hasWork(plan)) {
      console.log("The app already matches the sheet. Nothing to do.");
    } else if (!flags.has("--write")) {
      console.log("Dry run — nothing was written. Run again with --write to apply.");
    } else {
      await applyImport(database, plan);
      console.log("Written.");
    }
  } finally {
    await close();
  }
}

if (process.argv[1]?.endsWith("import-sheet.ts")) {
  main(process.argv.slice(2)).catch((error) => {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
  });
}
