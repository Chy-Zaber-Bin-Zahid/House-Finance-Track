import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { documents } from "@/db/schema";
import { testDb, acquireSuiteLock, releaseSuiteLock, truncateAll } from "@/test/db";
import type { Database } from "@/db/client";
import { NotFound, StillReferenced } from "./errors";
import {
  completeUpload,
  InvalidUpload,
  listDocuments,
  MAX_UPLOAD_BYTES,
  openDocument,
  photoFor,
  prepareUpload,
  removeDocument,
  saveDocument,
  UploadTooLarge,
} from "./files";
import { createTenancy, createTenant, createUnit, deleteTenant } from "./property";
import { MemoryStore, useObjectStore } from "./storage";

const { db, close } = testDb();
const database = db as unknown as Database;
let store: MemoryStore;

beforeAll(async () => {
  await acquireSuiteLock(db);
});

beforeEach(async () => {
  await truncateAll(db);
  store = new MemoryStore();
  useObjectStore(store);
});

afterEach(() => {
  useObjectStore(null);
});

afterAll(async () => {
  await releaseSuiteLock(db);
  await close();
});

const bytes = (text: string) => new TextEncoder().encode(text);

async function aTenant() {
  return createTenant(database, "Anwar Hossain");
}

describe("uploading", () => {
  it("puts the bytes in storage and the details in the database", async () => {
    const tenant = await aTenant();
    const doc = await saveDocument(database, tenant.id, {
      name: "lease.pdf",
      contentType: "application/pdf",
      bytes: bytes("%PDF-1.4"),
    });

    expect(doc.name).toBe("lease.pdf");
    expect(store.objects.has(doc.objectKey)).toBe(true);
    expect(await listDocuments(database, tenant.id)).toHaveLength(1);
  });

  it("refuses a file over the size cap without writing anything", async () => {
    const tenant = await aTenant();
    await expect(
      saveDocument(database, tenant.id, {
        name: "huge.pdf",
        contentType: "application/pdf",
        bytes: new Uint8Array(MAX_UPLOAD_BYTES + 1),
      }),
    ).rejects.toThrow(UploadTooLarge);
    expect(store.objects.size).toBe(0);
  });

  it("replaces a photo rather than accumulating them", async () => {
    const tenant = await aTenant();
    const first = await saveDocument(
      database,
      tenant.id,
      { name: "old.jpg", contentType: "image/jpeg", bytes: bytes("one") },
      "photo",
    );
    const second = await saveDocument(
      database,
      tenant.id,
      { name: "new.jpg", contentType: "image/jpeg", bytes: bytes("two") },
      "photo",
    );

    expect((await photoFor(database, tenant.id))?.id).toBe(second.id);
    expect(store.objects.has(first.objectKey)).toBe(false);
    expect(await listDocuments(database, tenant.id)).toHaveLength(1);
  });

  it("refuses a tenant that does not exist", async () => {
    await expect(
      saveDocument(database, 9_999, { name: "x.pdf", contentType: "application/pdf", bytes: bytes("x") }),
    ).rejects.toThrow(NotFound);
  });
});

/** R2 without the network: hands out a URL and lets the test play the browser's PUT. */
class PresigningStore extends MemoryStore {
  presignPut(key: string, contentType: string, expiresInSeconds: number): string {
    return `https://storage.test/${key}?type=${encodeURIComponent(contentType)}&expires=${expiresInSeconds}`;
  }
}

describe("uploading straight to storage", () => {
  let direct: PresigningStore;
  beforeEach(() => {
    direct = new PresigningStore();
    useObjectStore(direct);
  });

  it("hands out a short-lived URL for a key under this tenant", async () => {
    const tenant = await aTenant();
    const ticket = await prepareUpload(
      database,
      tenant.id,
      { name: "agreement.docx", contentType: "application/vnd.openxmlformats-officedocument.wordprocessingml.document", size: 6_000_000 },
      "document",
    );
    expect(ticket.mode).toBe("direct");
    if (ticket.mode !== "direct") return;
    expect(ticket.key).toMatch(new RegExp(`^tenants/${tenant.id}/document/[0-9a-f-]{36}$`));
    expect(ticket.url).toContain("expires=300");
    /* Larger than a Vercel function accepts, which is the point. */
    expect(6_000_000).toBeGreaterThan(4.5 * 1024 * 1024);
  });

  it("records what storage holds, not what the browser claimed", async () => {
    const tenant = await aTenant();
    const ticket = await prepareUpload(database, tenant.id, { name: "id.jpg", contentType: "image/jpeg", size: 10 }, "document");
    if (ticket.mode !== "direct") throw new Error("expected a direct upload");
    await direct.put(ticket.key, bytes("actual bytes here"), "image/jpeg");

    const doc = await completeUpload(database, tenant.id, { key: ticket.key, name: "id.jpg" }, "document");
    expect(doc.size).toBe("actual bytes here".length);
    expect(doc.contentType).toBe("image/jpeg");
    expect(await listDocuments(database, tenant.id)).toHaveLength(1);
  });

  it("keeps a type it cannot read from reaching the signature", async () => {
    const tenant = await aTenant();
    const ticket = await prepareUpload(database, tenant.id, { name: "x", contentType: "text/html\r\nX-Evil: 1", size: 10 }, "document");
    if (ticket.mode !== "direct") throw new Error("expected a direct upload");
    expect(ticket.contentType).toBe("application/octet-stream");
  });

  it("refuses a key issued for another tenant", async () => {
    const mine = await aTenant();
    const theirs = await createTenant(database, "Someone else");
    const ticket = await prepareUpload(database, theirs.id, { name: "a.pdf", contentType: "application/pdf", size: 10 }, "document");
    if (ticket.mode !== "direct") throw new Error("expected a direct upload");
    await direct.put(ticket.key, bytes("%PDF"), "application/pdf");

    await expect(
      completeUpload(database, mine.id, { key: ticket.key, name: "a.pdf" }, "document"),
    ).rejects.toBeInstanceOf(InvalidUpload);
  });

  it("refuses an upload that never arrived", async () => {
    const tenant = await aTenant();
    const ticket = await prepareUpload(database, tenant.id, { name: "a.pdf", contentType: "application/pdf", size: 10 }, "document");
    if (ticket.mode !== "direct") throw new Error("expected a direct upload");
    await expect(
      completeUpload(database, tenant.id, { key: ticket.key, name: "a.pdf" }, "document"),
    ).rejects.toBeInstanceOf(InvalidUpload);
  });

  it("deletes and refuses a file over the cap, whatever size was promised", async () => {
    const tenant = await aTenant();
    const ticket = await prepareUpload(database, tenant.id, { name: "big.pdf", contentType: "application/pdf", size: 10 }, "document");
    if (ticket.mode !== "direct") throw new Error("expected a direct upload");
    await direct.put(ticket.key, new Uint8Array(MAX_UPLOAD_BYTES + 1), "application/pdf");

    await expect(
      completeUpload(database, tenant.id, { key: ticket.key, name: "big.pdf" }, "document"),
    ).rejects.toBeInstanceOf(UploadTooLarge);
    expect(direct.objects.has(ticket.key)).toBe(false);
    expect(await listDocuments(database, tenant.id)).toHaveLength(0);
  });

  it("refuses up front a file the browser says is over the cap", async () => {
    const tenant = await aTenant();
    await expect(
      prepareUpload(database, tenant.id, { name: "big.pdf", contentType: "application/pdf", size: MAX_UPLOAD_BYTES + 1 }, "document"),
    ).rejects.toBeInstanceOf(UploadTooLarge);
  });

  it("replaces a photo this way too", async () => {
    const tenant = await aTenant();
    for (const label of ["first", "second"]) {
      const ticket = await prepareUpload(database, tenant.id, { name: `${label}.jpg`, contentType: "image/jpeg", size: 5 }, "photo");
      if (ticket.mode !== "direct") throw new Error("expected a direct upload");
      await direct.put(ticket.key, bytes(label), "image/jpeg");
      await completeUpload(database, tenant.id, { key: ticket.key, name: `${label}.jpg` }, "photo");
    }
    expect((await photoFor(database, tenant.id))?.name).toBe("second.jpg");
    expect(direct.objects.size).toBe(1);
  });

  it("tells the browser to post the file instead when storage cannot presign", async () => {
    useObjectStore(new MemoryStore());
    const tenant = await aTenant();
    const ticket = await prepareUpload(database, tenant.id, { name: "a.pdf", contentType: "application/pdf", size: 10 }, "document");
    expect(ticket).toEqual({ mode: "server" });
  });
});

describe("serving", () => {
  it("streams a PDF inline with sniffing turned off", async () => {
    const tenant = await aTenant();
    const doc = await saveDocument(database, tenant.id, {
      name: "lease.pdf",
      contentType: "application/pdf",
      bytes: bytes("%PDF-1.4"),
    });

    const { headers } = await openDocument(database, doc.id);
    expect(headers.get("Content-Type")).toBe("application/pdf");
    expect(headers.get("X-Content-Type-Options")).toBe("nosniff");
    expect(headers.get("Content-Disposition")).toContain("inline");
    expect(headers.get("Cache-Control")).toContain("no-store");
  });

  it("forces an SVG to download rather than run on this origin", async () => {
    const tenant = await aTenant();
    const doc = await saveDocument(database, tenant.id, {
      name: "sneaky.svg",
      contentType: "image/svg+xml",
      bytes: bytes("<svg onload=\"alert(1)\"/>"),
    });

    const { headers } = await openDocument(database, doc.id);
    expect(headers.get("Content-Type")).toBe("application/octet-stream");
    expect(headers.get("Content-Disposition")).toContain("attachment");
  });

  it("forces an HTML upload to download too", async () => {
    const tenant = await aTenant();
    const doc = await saveDocument(database, tenant.id, {
      name: "page.html",
      contentType: "text/html",
      bytes: bytes("<script>alert(1)</script>"),
    });
    const { headers } = await openDocument(database, doc.id);
    expect(headers.get("Content-Disposition")).toContain("attachment");
  });

  it("hands a Word agreement back as a download under its own name", async () => {
    const tenant = await aTenant();
    const doc = await saveDocument(database, tenant.id, {
      name: "Rent agreement.docx",
      contentType: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
      bytes: bytes("PK\u0003\u0004"),
    });

    const { headers } = await openDocument(database, doc.id);
    expect(headers.get("Content-Type")).toBe("application/octet-stream");
    expect(headers.get("Content-Disposition")).toContain("attachment");
    expect(headers.get("Content-Disposition")).toContain("Rent agreement.docx");
  });

  it("returns the bytes that were stored", async () => {
    const tenant = await aTenant();
    const doc = await saveDocument(database, tenant.id, {
      name: "note.pdf",
      contentType: "application/pdf",
      bytes: bytes("hello"),
    });
    const { stream } = await openDocument(database, doc.id);
    const read = await new Response(stream).text();
    expect(read).toBe("hello");
  });

  it("refuses an id that does not exist rather than guessing", async () => {
    await expect(openDocument(database, 9_999)).rejects.toThrow(NotFound);
  });

  it("refuses a row whose object has vanished from storage", async () => {
    const tenant = await aTenant();
    const doc = await saveDocument(database, tenant.id, {
      name: "gone.pdf",
      contentType: "application/pdf",
      bytes: bytes("x"),
    });
    store.objects.clear();
    await expect(openDocument(database, doc.id)).rejects.toThrow(NotFound);
  });
});

describe("removing", () => {
  it("takes the row and the object together", async () => {
    const tenant = await aTenant();
    const doc = await saveDocument(database, tenant.id, {
      name: "lease.pdf",
      contentType: "application/pdf",
      bytes: bytes("x"),
    });

    await removeDocument(database, doc.id);
    expect(store.objects.size).toBe(0);
    expect(await listDocuments(database, tenant.id)).toHaveLength(0);
  });

  it("takes a tenant's files with them when the tenant goes", async () => {
    const tenant = await aTenant();
    await saveDocument(database, tenant.id, {
      name: "lease.pdf",
      contentType: "application/pdf",
      bytes: bytes("x"),
    });
    await saveDocument(
      database,
      tenant.id,
      { name: "face.png", contentType: "image/png", bytes: bytes("y") },
      "photo",
    );
    expect(store.objects.size).toBe(2);

    await deleteTenant(database, tenant.id);

    expect(await db.select().from(documents)).toHaveLength(0);
    /*
     * The rows cascade on their own; the objects do not. Without this the
     * bucket keeps paying for bytes nothing can name or reach.
     */
    expect(store.objects.size).toBe(0);
  });

  it("leaves the files alone when the tenant cannot be deleted", async () => {
    const tenant = await aTenant();
    const unit = await createUnit(database, "F1(B)", "back");
    await createTenancy(database, {
      unitId: unit.id,
      tenantId: tenant.id,
      start: { year: 2026, month: 1 },
      end: null,
      expectedRent: 6000,
    });
    await saveDocument(database, tenant.id, {
      name: "lease.pdf",
      contentType: "application/pdf",
      bytes: bytes("x"),
    });

    await expect(deleteTenant(database, tenant.id)).rejects.toBeInstanceOf(StillReferenced);

    /* The delete was refused, so the tenant still holds their documents. */
    expect(await listDocuments(database, tenant.id)).toHaveLength(1);
    expect(store.objects.size).toBe(1);
  });
});
