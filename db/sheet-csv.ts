import { isEntryStatus, type EntryStatus } from "@/lib/api";

/**
 * Reading one year tab of the owner's spreadsheet, as Google Sheets exports it
 * with File → Download → Comma-separated values.
 *
 * Pure: text in, figures out. Nothing here touches the database, so the shape
 * of the sheet can be pinned down by tests without one.
 *
 * Columns are found by their heading, never by position. The sheet merges each
 * amount across two columns, and the CSV export writes a merged cell as its
 * value followed by an empty cell, so counting columns would land on the gap.
 * Reading headings also means a column added or moved in the sheet is either
 * understood or refused by name, never silently read as the wrong figure.
 */

export type SheetCell = { amount: number; status: EntryStatus };

export type SheetYear = {
  year: number;
  /** One per "<Name> Bill" column, in sheet order. Each holds twelve cells, January first. */
  bills: { name: string; months: SheetCell[] }[];
  /** One per "<Unit> Rent" column, in sheet order. Each holds twelve cells, January first. */
  rent: { unit: string; months: SheetCell[] }[];
};

export class SheetFormatError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "SheetFormatError";
  }
}

const MONTHS = [
  "january",
  "february",
  "march",
  "april",
  "may",
  "june",
  "july",
  "august",
  "september",
  "october",
  "november",
  "december",
];

/** RFC 4180, which is what Google writes: quoted fields, doubled quotes, CRLF. */
export function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let quoted = false;

  const body = text.replace(/^﻿/, "");
  for (let i = 0; i < body.length; i++) {
    const ch = body[i];
    if (quoted) {
      if (ch === '"' && body[i + 1] === '"') {
        field += '"';
        i++;
      } else if (ch === '"') {
        quoted = false;
      } else {
        field += ch;
      }
    } else if (ch === '"') {
      quoted = true;
    } else if (ch === ",") {
      row.push(field);
      field = "";
    } else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && body[i + 1] === "\n") i++;
      row.push(field);
      rows.push(row);
      row = [];
      field = "";
    } else {
      field += ch;
    }
  }
  if (field !== "" || row.length > 0) {
    row.push(field);
    rows.push(row);
  }
  return rows;
}

function monthIndex(label: string): number {
  const key = label.trim().toLowerCase();
  if (key.length < 3) return -1;
  return MONTHS.findIndex((m) => m === key || m.slice(0, 3) === key);
}

const MONTH_LABEL = (i: number) => MONTHS[i][0].toUpperCase() + MONTHS[i].slice(1, 3);

/**
 * "1,080", "৳1080" and " 1080 " are all 1080. Anything that is not a whole,
 * non-negative number is refused rather than rounded: the ledger stores whole
 * taka, and guessing at "12.5" or "1O80" would put a figure in it nobody wrote.
 */
function readAmount(raw: string, where: string): number {
  const cleaned = raw.replace(/[\s,৳]/g, "").replace(/^tk\.?/i, "");
  if (cleaned === "") return 0;
  if (!/^\d+$/.test(cleaned)) {
    throw new SheetFormatError(`${where}: "${raw.trim()}" is not a whole number of taka.`);
  }
  return Number(cleaned);
}

function readStatus(raw: string, where: string): EntryStatus {
  const key = raw.trim().toLowerCase();
  /* A blank status is what an untouched template row looks like: not due yet. */
  if (key === "") return "upcoming";
  if (!isEntryStatus(key)) {
    throw new SheetFormatError(
      `${where}: the status "${raw.trim()}" is not one the app knows. Use Paid, Pending or Upcoming.`,
    );
  }
  return key;
}

type Column = { kind: "bill" | "rent"; name: string; amountAt: number; statusAt: number; heading: string };

function findColumns(header: string[], year: number): Column[] {
  const columns: Column[] = [];
  for (let i = 0; i < header.length; i++) {
    const heading = header[i].trim();
    if (heading === "" || /^month$/i.test(heading) || /^status$/i.test(heading) || /^total\b/i.test(heading)) {
      continue;
    }

    const bill = /^(.*\S)\s+bill$/i.exec(heading);
    const rent = /^(.*\S)\s+rent$/i.exec(heading);
    if (!bill && !rent) {
      throw new SheetFormatError(
        `${year}: the column "${heading}" is neither a bill ("… Bill") nor a unit's rent ("… Rent"). ` +
          "Rename it in the sheet, or remove it before importing.",
      );
    }

    /* Its status is the next heading along, past the empty cell a merge leaves. */
    let statusAt = -1;
    for (let j = i + 1; j < header.length; j++) {
      if (header[j].trim() === "") continue;
      if (/^status$/i.test(header[j].trim())) statusAt = j;
      break;
    }
    if (statusAt === -1) {
      throw new SheetFormatError(`${year}: the column "${heading}" has no Status column after it.`);
    }

    columns.push({
      kind: bill ? "bill" : "rent",
      name: (bill ?? rent)![1].trim(),
      amountAt: i,
      statusAt,
      heading,
    });
  }
  if (columns.length === 0) {
    throw new SheetFormatError(`${year}: found the Month heading but no bill or rent columns beside it.`);
  }
  return columns;
}

export function parseSheetYear(text: string, year: number): SheetYear {
  const rows = parseCsv(text);

  const headerAt = rows.findIndex((r) => /^month$/i.test((r[0] ?? "").trim()));
  if (headerAt === -1) {
    throw new SheetFormatError(
      `${year}: no row starts with "Month". Is this a CSV download of one year's tab of the sheet?`,
    );
  }
  const columns = findColumns(rows[headerAt], year);

  const byMonth: (string[] | undefined)[] = Array(12).fill(undefined);
  let totals: string[] | undefined;
  for (const row of rows.slice(headerAt + 1)) {
    const label = (row[0] ?? "").trim();
    const m = monthIndex(label);
    if (m !== -1) {
      if (byMonth[m]) throw new SheetFormatError(`${year}: ${MONTH_LABEL(m)} appears twice.`);
      byMonth[m] = row;
    } else if (/^total individual/i.test(label)) {
      totals = row;
    }
  }
  const missing = byMonth.flatMap((row, m) => (row ? [] : [MONTH_LABEL(m)]));
  if (missing.length > 0) {
    throw new SheetFormatError(`${year}: no row for ${missing.join(", ")}.`);
  }

  const read = (column: Column): SheetCell[] =>
    byMonth.map((row, m) => {
      const where = `${year} · ${column.heading} · ${MONTH_LABEL(m)}`;
      return {
        amount: readAmount(row![column.amountAt] ?? "", where),
        status: readStatus(row![column.statusAt] ?? "", where),
      };
    });

  const parsed = columns.map((column) => ({ column, months: read(column) }));

  /*
   * The sheet totals every column itself. When that row is there, agreeing
   * with it is the proof that each figure was read from the column it belongs
   * to — a misread merge would shift a whole column and fail this loudly.
   */
  if (totals) {
    for (const { column, months } of parsed) {
      const stated = (totals[column.amountAt] ?? "").trim();
      if (stated === "") continue;
      const expected = readAmount(stated, `${year} · ${column.heading} · Total Individual`);
      const sum = months.reduce((total, cell) => total + cell.amount, 0);
      if (sum !== expected) {
        throw new SheetFormatError(
          `${year}: the ${column.heading} months add up to ${sum}, but the sheet's own total says ${expected}. ` +
            "Nothing was imported — check that column in the sheet.",
        );
      }
    }
  }

  return {
    year,
    bills: parsed.filter((p) => p.column.kind === "bill").map((p) => ({ name: p.column.name, months: p.months })),
    rent: parsed.filter((p) => p.column.kind === "rent").map((p) => ({ unit: p.column.name, months: p.months })),
  };
}

/** "Mirpur House Finance - 2025.csv" is the 2025 tab: Google names a download after its tab. */
export function yearFromFileName(fileName: string): number | null {
  const base = fileName.split(/[\\/]/).pop() ?? fileName;
  const match = /(?:^|\D)(20\d{2})(?:\D|$)/.exec(base);
  return match ? Number(match[1]) : null;
}
