/**
 * A year tab of the owner's spreadsheet, written as Google Sheets exports it.
 *
 * `merged` reproduces the export of the real sheet, where each amount spans two
 * columns and the CSV writes the merge as the value followed by an empty cell.
 * Without it the columns sit side by side, which is what a hand-made CSV or a
 * re-laid-out sheet looks like. The importer has to read both the same way.
 */

export type FixtureColumn = { heading: string; cells: [amount: number | string, status: string][] };

const MONTHS = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];

const quote = (value: string) => (/[",\n]/.test(value) ? `"${value.replace(/"/g, '""')}"` : value);

export function sheetCsv(
  columns: FixtureColumn[],
  { merged = true, totals = true }: { merged?: boolean; totals?: boolean } = {},
): string {
  const header = ["Month"];
  for (const column of columns) {
    header.push(column.heading);
    if (merged) header.push("");
    header.push("Status");
  }
  header.push("Total Monthly Bill");

  const rows = MONTHS.map((month, m) => {
    const row = [month];
    for (const column of columns) {
      const [amount, status] = column.cells[m];
      row.push(String(amount));
      if (merged) row.push("");
      row.push(status);
    }
    row.push("");
    return row;
  });

  const lines = [header, ...rows];
  if (totals) {
    const total = ["Total Individual"];
    for (const column of columns) {
      const sum = column.cells.reduce((s, [amount]) => s + Number(String(amount).replace(/[^\d]/g, "") || 0), 0);
      total.push(String(sum));
      if (merged) total.push("");
      total.push("");
    }
    lines.push(total);
    /* The real sheet's second totals row spans many columns; it must be ignored. */
    lines.push(["Total Yearly Bill", "99999"]);
  }

  return lines.map((row) => row.map(quote).join(",")).join("\r\n") + "\r\n";
}

/** Twelve cells of the same figure and status. */
export const every = (amount: number, status = "Paid"): [number, string][] =>
  Array.from({ length: 12 }, () => [amount, status]);

/** Zero and Upcoming until `from` (1-based month), then `amount` and Paid. */
export const from = (month: number, amount: number): [number, string][] =>
  Array.from({ length: 12 }, (_, i) => (i + 1 < month ? [0, "Upcoming"] : [amount, "Paid"]));
