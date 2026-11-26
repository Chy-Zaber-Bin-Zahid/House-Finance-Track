import { randomUUID } from "node:crypto";
import { and, asc, eq } from "drizzle-orm";
import type { Database } from "@/db/client";
import { documents, tenants } from "@/db/schema";
import { NotFound } from "./errors";
import { objectStore } from "./storage";

/** Above this an upload is refused rather than streamed anywhere. */
export const MAX_UPLOAD_BYTES = 10 * 1024 * 1024;

/**
 * What may be rendered in the browser. Anything else is sent as an attachment.
 *
 * Serving files from the application's own origin is what makes this matter: an
 * uploaded SVG or HTML file returned inline would run as this app, with the
 * signed-in account's access. Tenant identity documents arrive from outside the
 * family, so this is the untrusted-input path.
 */
const INLINE_TYPES = new Set(["image/jpeg", "image/png", "image/webp", "application/pdf"]);

export class UploadTooLarge extends Error {
  constructor() {
    super("That file is larger than 10 MB.");
    this.name = "UploadTooLarge";
  }
}

export type StoredDocument = typeof documents.$inferSelect;

export async function listDocuments(db: Database, tenantId: number): Promise<StoredDocument[]> {
  return db
    .select()
    .from(documents)
    .where(eq(documents.tenantId, tenantId))
    .orderBy(asc(documents.createdAt));
}

export async function photoFor(db: Database, tenantId: number): Promise<StoredDocument | null> {
  const [row] = await db
    .select()
    .from(documents)
    .where(and(eq(documents.tenantId, tenantId), eq(documents.kind, "photo")))
    .limit(1);
  return row ?? null;
}

export type DocumentKind = "photo" | "document";

/** An upload the app will not record: wrong tenant, never arrived, empty. */
export class InvalidUpload extends Error {
  constructor(message: string) {
    super(message);
    this.name = "InvalidUpload";
  }
}

/** How long a browser has to start an upload once it has been told where to send it. */
const UPLOAD_URL_SECONDS = 5 * 60;

const newObjectKey = (tenantId: number, kind: DocumentKind) => `tenants/${tenantId}/${kind}/${randomUUID()}`;

/** The browser's claim about a file's type, kept only if it looks like one. */
function cleanContentType(contentType: string): string {
  const type = contentType.trim().toLowerCase();
  return type.length <= 255 && /^[a-z0-9!#$&^_.+-]+\/[a-z0-9!#$&^_.+-]+$/.test(type)
    ? type
    : "application/octet-stream";
}

async function requireTenant(db: Database, tenantId: number): Promise<void> {
  const [tenant] = await db.select({ id: tenants.id }).from(tenants).where(eq(tenants.id, tenantId)).limit(1);
  if (!tenant) throw new NotFound("No such tenant.");
}

/** An upload that passes through the app: local development, and any store without presigned URLs. */
export async function saveDocument(
  db: Database,
  tenantId: number,
  file: { name: string; contentType: string; bytes: Uint8Array },
  kind: DocumentKind = "document",
): Promise<StoredDocument> {
  if (file.bytes.byteLength > MAX_UPLOAD_BYTES) throw new UploadTooLarge();
  await requireTenant(db, tenantId);

  const objectKey = newObjectKey(tenantId, kind);
  await objectStore().put(objectKey, file.bytes, file.contentType);

  return recordDocument(db, tenantId, kind, {
    objectKey,
    name: file.name,
    contentType: file.contentType,
    size: file.bytes.byteLength,
  });
}

export type UploadTicket =
  | { mode: "direct"; key: string; url: string; contentType: string }
  | { mode: "server" };

/**
 * Step one of an upload that goes straight from the browser to storage.
 *
 * On Vercel a function refuses a request body over 4.5 MB, and a phone photo
 * of an ID card can be more than that, so the bytes cannot pass through the
 * app. The app checks who is asking and what they are sending, then hands out
 * a URL that accepts one PUT, of that type, to a key it chose, for five
 * minutes. A store that cannot do this answers "server", and the browser
 * posts the file to the app as before.
 */
export async function prepareUpload(
  db: Database,
  tenantId: number,
  file: { name: string; contentType: string; size: number },
  kind: DocumentKind,
): Promise<UploadTicket> {
  if (!Number.isFinite(file.size) || file.size <= 0) throw new InvalidUpload("That file is empty.");
  if (file.size > MAX_UPLOAD_BYTES) throw new UploadTooLarge();
  await requireTenant(db, tenantId);

  const store = objectStore();
  if (!store.presignPut) return { mode: "server" };

  const key = newObjectKey(tenantId, kind);
  const contentType = cleanContentType(file.contentType);
  return { mode: "direct", key, url: store.presignPut(key, contentType, UPLOAD_URL_SECONDS), contentType };
}

/**
 * Step two: the browser says the bytes are in. Nothing it claims is taken on
 * trust. The key must be one this tenant's uploads are issued under, and the
 * size and type recorded are what storage reports holding, not what the
 * browser said it would send.
 *
 * A browser that uploads and never comes back leaves an object no row points
 * at. That costs a few megabytes of storage, and nothing can reach it.
 */
export async function completeUpload(
  db: Database,
  tenantId: number,
  upload: { key: string; name: string },
  kind: DocumentKind,
): Promise<StoredDocument> {
  const issued = new RegExp(`^tenants/${tenantId}/${kind}/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$`);
  if (!issued.test(upload.key)) throw new InvalidUpload("That upload does not belong to this tenant.");

  const stored = await objectStore().head(upload.key);
  if (!stored) throw new InvalidUpload("The file did not reach storage. Try uploading it again.");

  const discard = () =>
    objectStore()
      .delete(upload.key)
      .catch(() => console.error("Object left in storage after a refused upload", { key: upload.key }));

  if (stored.size > MAX_UPLOAD_BYTES) {
    await discard();
    throw new UploadTooLarge();
  }
  try {
    await requireTenant(db, tenantId);
  } catch (error) {
    await discard();
    throw error;
  }

  return recordDocument(db, tenantId, kind, {
    objectKey: upload.key,
    name: upload.name,
    contentType: stored.contentType,
    size: stored.size,
  });
}

/** The row for bytes already in storage, by whichever route they arrived. */
async function recordDocument(
  db: Database,
  tenantId: number,
  kind: DocumentKind,
  file: { objectKey: string; name: string; contentType: string; size: number },
): Promise<StoredDocument> {
  let row: StoredDocument;
  try {
    [row] = await db
      .insert(documents)
      .values({
        tenantId,
        kind,
        objectKey: file.objectKey,
        /* Bounded so a hostile name cannot make its own row unservable. */
        name: file.name.slice(0, 255),
        contentType: file.contentType,
        size: file.size,
      })
      .returning();
  } catch (error) {
    /*
     * The bytes are already stored. Without this they would sit in the bucket
     * forever with no row referencing them and nothing recording the leak.
     */
    await objectStore()
      .delete(file.objectKey)
      .catch(() => console.error("Orphaned object left in storage", { objectKey: file.objectKey }));
    throw error;
  }

  /*
   * A photo replaces the previous one, and the replacement is stored before the
   * old one is removed. The other order loses the existing photo whenever the
   * upload fails, leaving the tenant with none at all.
   */
  if (kind === "photo") {
    const previous = await db
      .select()
      .from(documents)
      .where(and(eq(documents.tenantId, tenantId), eq(documents.kind, "photo")))
      .orderBy(asc(documents.id));
    for (const old of previous) {
      if (old.id !== row.id) await removeDocument(db, old.id);
    }
  }

  return row;
}

/**
 * The object keys a tenant's files live under.
 *
 * `documents.tenant_id` cascades, so deleting a tenant takes these rows with it
 * and leaves the objects in the bucket with nothing left to name them — paid
 * for, unreachable, and invisible to any later sweep. Read the keys before the
 * delete, hand them to `removeObjects` after it.
 */
export async function documentKeysFor(db: Database, tenantId: number): Promise<string[]> {
  const rows = await db
    .select({ objectKey: documents.objectKey })
    .from(documents)
    .where(eq(documents.tenantId, tenantId));
  return rows.map((row) => row.objectKey);
}

/**
 * Remove objects whose rows have already gone. Failures are logged rather than
 * thrown: the rows are the record, and bytes left behind are sweepable, whereas
 * failing here would report a delete that the database has already committed.
 */
export async function removeObjects(keys: string[]): Promise<void> {
  await Promise.all(
    keys.map((key) =>
      objectStore()
        .delete(key)
        .catch(() => console.error("Object left in storage after its row was removed", { key })),
    ),
  );
}

export async function removeDocument(db: Database, id: number): Promise<void> {
  const [row] = await db.select().from(documents).where(eq(documents.id, id)).limit(1);
  if (!row) throw new NotFound("No such file.");

  /*
   * The row goes first. A failure between the two then leaves bytes in the
   * bucket that nothing references - invisible and sweepable - rather than a
   * live row pointing at bytes that are gone, which surfaces to the user as a
   * file that is listed but will not open.
   */
  await db.delete(documents).where(eq(documents.id, id));
  await objectStore()
    .delete(row.objectKey)
    .catch(() => console.error("Object left in storage after its row was removed", { key: row.objectKey }));
}

/**
 * The bytes, plus the headers that make serving them safe. Never a bucket URL:
 * a link handed out would outlive the access of the account that fetched it.
 */
export async function openDocument(
  db: Database,
  id: number,
): Promise<{ stream: ReadableStream<Uint8Array>; headers: Headers }> {
  const [row] = await db.select().from(documents).where(eq(documents.id, id)).limit(1);
  if (!row) throw new NotFound("No such file.");

  const stream = await objectStore().get(row.objectKey);
  if (!stream) throw new NotFound("That file is no longer in storage.");

  const inline = INLINE_TYPES.has(row.contentType);

  /*
   * The stored name came from whoever uploaded the file. Stripping only quotes
   * left semicolons and backslashes able to shape the header's parameters, and
   * a newline made `new Headers` throw — permanently 500-ing that one document
   * with no way to rename it. An ASCII fallback carries the shape; the real
   * name rides along encoded.
   */
  const safe = row.name.replace(/[^\w .\-()]/g, "_").slice(0, 120) || "file";
  const headers = new Headers({
    "Content-Type": inline ? row.contentType : "application/octet-stream",
    "Content-Length": String(row.size),
    "X-Content-Type-Options": "nosniff",
    "Content-Disposition":
      `${inline ? "inline" : "attachment"}; filename="${safe}"; ` +
      `filename*=UTF-8''${encodeURIComponent(row.name)}`,
    "Cache-Control": "private, no-store",
  });

  return { stream, headers };
}

/** One document row by id, for naming it before it is removed. */
export async function documentById(db: Database, id: number): Promise<StoredDocument | null> {
  const [row] = await db.select().from(documents).where(eq(documents.id, id)).limit(1);
  return row ?? null;
}
