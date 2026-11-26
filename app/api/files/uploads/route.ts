import { prepareUpload } from "@/data/files";
import { requireEditor } from "@/data/guard";
import { currentActor, toResponse } from "@/data/http";
import { db } from "@/db/client";

/**
 * Step one of an upload: where should the bytes go?
 *
 * Answers with a short-lived URL for the browser to PUT the file to directly
 * (so it never passes through a Vercel function and its 4.5 MB body limit),
 * or with "server" when storage cannot issue one and the file should be posted
 * to /api/files instead. Either way the second step is a POST to /api/files.
 */
export async function POST(request: Request) {
  try {
    requireEditor(await currentActor());
    const body = (await request.json()) as {
      tenantId?: unknown;
      kind?: unknown;
      name?: unknown;
      contentType?: unknown;
      size?: unknown;
    };
    const tenantId = Number(body.tenantId);
    if (!Number.isInteger(tenantId)) return Response.json({ error: "Which tenant?" }, { status: 400 });
    if (typeof body.name !== "string" || typeof body.size !== "number") {
      return Response.json({ error: "Which file?" }, { status: 400 });
    }

    const ticket = await prepareUpload(
      db,
      tenantId,
      {
        name: body.name,
        contentType: typeof body.contentType === "string" ? body.contentType : "",
        size: body.size,
      },
      body.kind === "photo" ? "photo" : "document",
    );
    return Response.json(ticket);
  } catch (error) {
    return toResponse(error);
  }
}
