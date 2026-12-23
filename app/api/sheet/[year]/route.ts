import { requireApproved } from "@/data/guard";
import { currentActor, toResponse } from "@/data/http";
import { currentYear } from "@/data/guard";
import { yearOnYear, yearSheet, yearsWithData, yearTotals } from "@/data/ledger";
import { db } from "@/db/client";

export async function GET(request: Request, context: { params: Promise<{ year: string }> }) {
  try {
    requireApproved(await currentActor());
    const year = Number((await context.params).year);
    if (!Number.isInteger(year) || year < 2000 || year > 2100) {
      return Response.json({ error: "That is not a year." }, { status: 400 });
    }

    /* A bill that is for no month of this year is left out, unless a screen is about to offer it one. */
    const everyBill = new URL(request.url).searchParams.has("everyBill");
    const [sheet, totals, years, history] = await Promise.all([
      yearSheet(db, year, { everyBill }),
      yearTotals(db, year),
      yearsWithData(db),
      yearOnYear(db),
    ]);
    /* The server's year, so the picker does not offer one the browser invented. */
    return Response.json({ sheet, totals, years, currentYear: currentYear(), history });
  } catch (error) {
    return toResponse(error);
  }
}
