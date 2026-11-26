import { record, tenantName } from "@/data/audit";
import { requireApproved, requireEditor } from "@/data/guard";
import { currentActor, toResponse } from "@/data/http";
import { completeUpload, listDocuments, MAX_UPLOAD_BYTES, saveDocument } from "@/data/files";
import { db } from "@/db/client";

export async function GET(request: Request) {
  try {
    requireApproved(await currentActor());
    const tenantId = Number(new URL(request.url).searchParams.get("tenantId"));
    if (!Number.isInteger(tenantId)) {
      return Response.json({ error: "Which tenant?" }, { status: 400 });
    }
    return Response.json({ documents: await listDocuments(db, tenantId) });
  } catch (error) {
    return toResponse(error);
  }
}

/**
 * Records an uploaded file, by either route:
 *
 * - JSON `{ tenantId, kind, key, name }` — the browser has already sent the
 *   bytes straight to storage with a URL from /api/files/uploads, and the app
 *   checks they arrived before recording them;
 * - multipart, with the file itself — for a store with no presigned URLs, such
 *   as the in-memory one used in development.
 */
export async function POST(request: Request) {
  try {
    const actor = requireEditor(await currentActor());

    let document;
    let tenantId: number;
    let kind: "photo" | "document";

    if (request.headers.get("content-type")?.startsWith("application/json")) {
      const body = (await request.json()) as { tenantId?: unknown; kind?: unknown; key?: unknown; name?: unknown };
      tenantId = Number(body.tenantId);
      kind = body.kind === "photo" ? "photo" : "document";
      if (!Number.isInteger(tenantId)) return Response.json({ error: "Which tenant?" }, { status: 400 });
      if (typeof body.key !== "string" || typeof body.name !== "string") {
        return Response.json({ error: "Which upload?" }, { status: 400 });
      }
      document = await completeUpload(db, tenantId, { key: body.key, name: body.name }, kind);
    } else {
      const form = await request.formData();
      const file = form.get("file");
      tenantId = Number(form.get("tenantId"));
      kind = form.get("kind") === "photo" ? "photo" : "document";

      if (!(file instanceof File)) return Response.json({ error: "No file was sent." }, { status: 400 });
      if (!Number.isInteger(tenantId)) return Response.json({ error: "Which tenant?" }, { status: 400 });
      if (file.size > MAX_UPLOAD_BYTES) {
        return Response.json({ error: "That file is larger than 10 MB." }, { status: 413 });
      }

      document = await saveDocument(
        db,
        tenantId,
        {
          name: file.name,
          /* The browser's claim about type is not trusted for rendering; openDocument decides. */
          contentType: file.type || "application/octet-stream",
          bytes: new Uint8Array(await file.arrayBuffer()),
        },
        kind,
      );
    }

    await record(
      db,
      actor,
      "document.added",
      document.name,
      `${kind === "photo" ? "Photo" : "Document"} for ${await tenantName(db, tenantId)}`,
    );
    return Response.json({ document }, { status: 201 });
  } catch (error) {
    return toResponse(error);
  }
}
