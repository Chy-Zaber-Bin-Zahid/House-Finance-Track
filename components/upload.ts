import { api, ApiError } from "@/lib/api";

type Ticket = { mode: "direct"; key: string; url: string; contentType: string } | { mode: "server" };

/**
 * Uploads one tenant file.
 *
 * The app is asked first where the bytes should go. With R2 configured that is
 * a short-lived URL to send them straight to storage, which keeps large files
 * clear of Vercel's 4.5 MB limit on a function's request body; the app then
 * checks they arrived and records them. Without R2 (local development) the
 * file is posted to the app as before.
 */
export async function uploadFile(file: File, tenantId: number, kind: "photo" | "document"): Promise<void> {
  const ticket = await api<Ticket>("/api/files/uploads", {
    method: "POST",
    body: JSON.stringify({
      tenantId,
      kind,
      name: file.name,
      contentType: file.type || "application/octet-stream",
      size: file.size,
    }),
  });

  if (ticket.mode === "server") {
    const form = new FormData();
    form.set("file", file);
    form.set("tenantId", String(tenantId));
    form.set("kind", kind);
    await api("/api/files", { method: "POST", body: form });
    return;
  }

  let sent: Response;
  try {
    /* The type must match the one the URL was signed for, exactly. */
    sent = await fetch(ticket.url, { method: "PUT", headers: { "Content-Type": ticket.contentType }, body: file });
  } catch {
    /*
     * A refused cross-origin request looks exactly like a dropped connection
     * from here. On a fresh deployment it is almost always the bucket's CORS
     * rule not yet listing this site's address.
     */
    throw new ApiError(
      0,
      "Could not reach file storage. Check your connection; if it keeps happening, the storage bucket needs this site's address in its CORS settings.",
    );
  }
  if (!sent.ok) throw new ApiError(sent.status, "File storage refused the upload. Try again.");

  await api("/api/files", {
    method: "POST",
    body: JSON.stringify({ tenantId, kind, key: ticket.key, name: file.name }),
  });
}
