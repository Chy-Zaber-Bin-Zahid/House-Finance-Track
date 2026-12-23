import { record } from "@/data/audit";
import { requireApproved, requireEditor } from "@/data/guard";
import { currentActor, toResponse } from "@/data/http";
import { billMonths, createBillType, listBillTypes } from "@/data/ledger";
import { db } from "@/db/client";
import { billMonthsLabel, parseBillMonths } from "@/lib/bill-months";

export async function GET() {
  try {
    requireApproved(await currentActor());
    const [types, months] = await Promise.all([listBillTypes(db), billMonths(db)]);
    return Response.json({ billTypes: types.map((type) => ({ ...type, months: months.get(type.id) })) });
  } catch (error) {
    return toResponse(error);
  }
}

export async function POST(request: Request) {
  try {
    const actor = requireEditor(await currentActor());
    const body = (await request.json()) as { name?: unknown; months?: unknown };
    if (typeof body.name !== "string" || body.name.trim() === "") {
      return Response.json({ error: "A bill needs a name." }, { status: 400 });
    }
    const months = body.months === undefined ? null : parseBillMonths(body.months);
    if (body.months !== undefined && !months) {
      return Response.json({ error: "Choose which months this bill is for." }, { status: 400 });
    }
    const billType = await createBillType(db, body.name, months);
    await record(db, actor, "billType.created", billType.name, months ? billMonthsLabel(months) : "");
    return Response.json({ billType }, { status: 201 });
  } catch (error) {
    return toResponse(error);
  }
}
