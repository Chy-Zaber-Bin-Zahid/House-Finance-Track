import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

/**
 * `cookies()` is request-scoped and throws outside a request, so it is replaced
 * with a jar the harness controls. Everything else — the guards, the data
 * layer, the database — is real.
 */
vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: (name: string) => {
      const value = jar.get(name);
      return value === undefined ? undefined : { name, value };
    },
    set: (name: string, value: string) => jar.set(name, value),
    delete: (name: string) => jar.delete(name),
  }),
}));

import { jar, jsonRequest, params, signedInAs, signedOut } from "./route-harness";
import { testDb, acquireSuiteLock, releaseSuiteLock, truncateAll } from "./db";

const { db, close } = testDb();

beforeAll(async () => {
  await acquireSuiteLock(db);
});

beforeEach(async () => {
  await truncateAll(db);
  signedOut();
});

afterAll(async () => {
  await releaseSuiteLock(db);
  await close();
});

const YEAR = new Date().getFullYear();

describe("a signed-out caller reaches nothing", () => {
  it("is refused on a read", async () => {
    const { GET } = await import("@/app/api/units/route");
    expect((await GET()).status).toBe(401);
  });

  it("is refused on a write", async () => {
    const { POST } = await import("@/app/api/units/route");
    const response = await POST(jsonRequest("http://t/api/units", "POST", { label: "X", floor: "y" }));
    expect(response.status).toBe(401);
  });
});

describe("a viewer reads and cannot write", () => {
  it("reads the unit list", async () => {
    await signedInAs("viewer");
    const { GET } = await import("@/app/api/units/route");
    expect((await GET()).status).toBe(200);
  });

  it("is refused creating a unit, at the server", async () => {
    await signedInAs("viewer");
    const { POST } = await import("@/app/api/units/route");
    const response = await POST(
      jsonRequest("http://t/api/units", "POST", { label: "F2", floor: "back" }),
    );
    expect(response.status).toBe(403);
    expect((await response.json()).reason).toBe("read-only");
  });

  it("is refused recording money", async () => {
    await signedInAs("viewer");
    const { POST } = await import("@/app/api/entries/route");
    const response = await POST(
      jsonRequest("http://t/api/entries", "POST", {
        kind: "bill",
        targetId: 1,
        year: YEAR,
        month: 1,
        amount: 500,
      }),
    );
    expect(response.status).toBe(403);
  });

  it("is refused approving an account", async () => {
    await signedInAs("viewer");
    const { PATCH } = await import("@/app/api/accounts/[id]/route");
    const response = await PATCH(
      jsonRequest("http://t/api/accounts/1", "PATCH", { action: "approve", role: "viewer" }),
      params({ id: "1" }),
    );
    expect(response.status).toBe(403);
  });
});

describe("account administration is the owner's alone", () => {
  it("refuses a super-admin the approvals list", async () => {
    await signedInAs("super_admin");
    const { GET } = await import("@/app/api/accounts/route");
    const response = await GET();
    expect(response.status).toBe(403);
    expect((await response.json()).reason).toBe("owner-only");
  });

  it("allows the owner", async () => {
    await signedInAs("owner");
    const { GET } = await import("@/app/api/accounts/route");
    expect((await GET()).status).toBe(200);
  });
});

describe("the entries endpoint checks who before it checks what", () => {
  it("refuses a signed-out caller sending a malformed body, rather than validating it", async () => {
    const { POST } = await import("@/app/api/entries/route");
    const response = await POST(jsonRequest("http://t/api/entries", "POST", { nonsense: true }));
    expect(response.status).toBe(401);
  });

  it("rejects a malformed body from someone who may write", async () => {
    await signedInAs("super_admin");
    const { POST } = await import("@/app/api/entries/route");
    const response = await POST(jsonRequest("http://t/api/entries", "POST", { kind: "wrong" }));
    expect(response.status).toBe(400);
  });

  it("refuses a negative amount", async () => {
    await signedInAs("super_admin");
    const { POST } = await import("@/app/api/entries/route");
    const response = await POST(
      jsonRequest("http://t/api/entries", "POST", {
        kind: "bill",
        targetId: 1,
        year: YEAR,
        month: 1,
        amount: -5,
      }),
    );
    expect(response.status).toBe(400);
  });

  it("refuses a status the sheet does not use", async () => {
    await signedInAs("super_admin");
    const { POST } = await import("@/app/api/entries/route");
    const response = await POST(
      jsonRequest("http://t/api/entries", "POST", {
        kind: "bill",
        targetId: 1,
        year: YEAR,
        month: 1,
        status: "overdue",
      }),
    );
    expect(response.status).toBe(400);
  });
});

describe("the year lock reaches the routes, not just the guard", () => {
  it("refuses a past-year write with no unlock", async () => {
    await signedInAs("super_admin");
    const { POST } = await import("@/app/api/entries/route");
    const response = await POST(
      jsonRequest("http://t/api/entries", "POST", {
        kind: "bill",
        targetId: 1,
        year: YEAR - 1,
        month: 1,
        amount: 100,
      }),
    );
    expect(response.status).toBe(409);
    expect((await response.json()).reason).toBe("year-locked");
  });

  it("refuses opening a tenancy in a locked year through the route", async () => {
    await signedInAs("super_admin");
    const units = await import("@/app/api/units/route");
    const tenants = await import("@/app/api/tenants/route");
    const unit = (await (
      await units.POST(jsonRequest("http://t/api/units", "POST", { label: "F1", floor: "b" }))
    ).json()) as { unit: { id: number } };
    const tenant = (await (
      await tenants.POST(jsonRequest("http://t/api/tenants", "POST", { name: "Anwar" }))
    ).json()) as { tenant: { id: number } };

    const { POST } = await import("@/app/api/tenancies/route");
    const response = await POST(
      jsonRequest("http://t/api/tenancies", "POST", {
        unitId: unit.unit.id,
        tenantId: tenant.tenant.id,
        start: { year: YEAR - 1, month: 1 },
        end: null,
        expectedRent: 6000,
      }),
    );
    expect(response.status).toBe(409);
  });

  it("allows it once that session holds the unlock", async () => {
    await signedInAs("super_admin", { unlockedYear: YEAR - 1 });
    const units = await import("@/app/api/units/route");
    const tenants = await import("@/app/api/tenants/route");
    const unit = (await (
      await units.POST(jsonRequest("http://t/api/units", "POST", { label: "F1", floor: "b" }))
    ).json()) as { unit: { id: number } };
    const tenant = (await (
      await tenants.POST(jsonRequest("http://t/api/tenants", "POST", { name: "Anwar" }))
    ).json()) as { tenant: { id: number } };

    const { POST } = await import("@/app/api/tenancies/route");
    const response = await POST(
      jsonRequest("http://t/api/tenancies", "POST", {
        unitId: unit.unit.id,
        tenantId: tenant.tenant.id,
        start: { year: YEAR - 1, month: 1 },
        end: null,
        expectedRent: 6000,
      }),
    );
    expect(response.status).toBe(201);
  });
});

describe("refusals map to the status a client can branch on", () => {
  it("returns 400 for a tenancy that ends before it starts", async () => {
    await signedInAs("super_admin");
    const units = await import("@/app/api/units/route");
    const tenants = await import("@/app/api/tenants/route");
    const unit = (await (
      await units.POST(jsonRequest("http://t/api/units", "POST", { label: "F1", floor: "b" }))
    ).json()) as { unit: { id: number } };
    const tenant = (await (
      await tenants.POST(jsonRequest("http://t/api/tenants", "POST", { name: "Anwar" }))
    ).json()) as { tenant: { id: number } };

    const { POST } = await import("@/app/api/tenancies/route");
    const response = await POST(
      jsonRequest("http://t/api/tenancies", "POST", {
        unitId: unit.unit.id,
        tenantId: tenant.tenant.id,
        start: { year: YEAR, month: 6 },
        end: { year: YEAR, month: 1 },
        expectedRent: 6000,
      }),
    );
    expect(response.status).toBe(400);
  });

  it("returns 404 for a record that does not exist", async () => {
    await signedInAs("super_admin");
    const { PATCH } = await import("@/app/api/units/[id]/route");
    const response = await PATCH(
      jsonRequest("http://t/api/units/9999", "PATCH", { label: "X" }),
      params({ id: "9999" }),
    );
    expect(response.status).toBe(404);
  });
});

describe("choosing the months a bill is for", () => {
  const post = async (body: unknown) =>
    (await import("@/app/api/bill-types/route")).POST(jsonRequest("http://t/api/bill-types", "POST", body));
  const patch = async (id: number, body: unknown) =>
    (await import("@/app/api/bill-types/[id]/route")).PATCH(
      jsonRequest(`http://t/api/bill-types/${id}`, "PATCH", body),
      params({ id: String(id) }),
    );
  const listed = async () => {
    const { GET } = await import("@/app/api/bill-types/route");
    return (await (await GET()).json()).billTypes as { id: number; name: string; months: unknown }[];
  };

  it("keeps the choice made when adding one, and lets it be changed", async () => {
    await signedInAs("super_admin");
    const response = await post({ name: "Waste", months: { from: { year: YEAR, month: 12 } } });
    expect(response.status).toBe(201);
    const { billType } = await response.json();
    expect((await listed())[0].months).toEqual({ from: { year: YEAR, month: 12 } });

    expect((await patch(billType.id, { months: { every: true } })).status).toBe(200);
    expect((await listed())[0].months).toEqual({ every: true });
  });

  it("refuses a choice with no month in it, and adds nothing", async () => {
    await signedInAs("super_admin");
    expect((await post({ name: "Waste", months: { only: [] } })).status).toBe(400);
    expect(await listed()).toEqual([]);
  });

  it("refuses a viewer", async () => {
    await signedInAs("viewer");
    expect((await patch(1, { months: { every: true } })).status).toBe(403);
  });
});

describe("filling in several months at once", () => {
  const months = (targetId: number, ...list: number[]) =>
    list.map((month) => ({ targetId, month, amount: 300, status: "paid" }));
  const post = async (body: unknown) =>
    (await import("@/app/api/entries/year/route")).POST(jsonRequest("http://t/api/entries/year", "POST", body));
  const waste = async () => {
    const { createBillType } = await import("@/data/ledger");
    return (await createBillType(db as unknown as Parameters<typeof createBillType>[0], "Waste")).id;
  };
  const recorded = async (year = YEAR) => {
    const { yearTotals } = await import("@/data/ledger");
    return (await yearTotals(db as unknown as Parameters<typeof yearTotals>[0], year)).bills;
  };

  it("saves them all, and writes one line in the audit log", async () => {
    const id = await waste();
    await signedInAs("owner");
    const response = await post({ kind: "bill", year: YEAR, entries: months(id, 1, 2, 3) });
    expect(response.status).toBe(200);
    expect(await recorded()).toBe(900);

    const { auditEvents } = await import("@/db/schema");
    const lines = await db.select().from(auditEvents);
    expect(lines.map((line) => [line.subject, line.detail])).toEqual([
      [`Waste · 3 months of ${YEAR}`, "Jan 300 paid, Feb 300 paid, Mar 300 paid"],
    ]);
  });

  it("refuses a viewer, and a locked year", async () => {
    const id = await waste();
    await signedInAs("viewer");
    expect((await post({ kind: "bill", year: YEAR, entries: months(id, 1) })).status).toBe(403);
    await signedInAs("super_admin");
    expect((await post({ kind: "bill", year: YEAR - 1, entries: months(id, 1) })).status).toBe(409);
    expect(await recorded(YEAR - 1)).toBe(0);
  });

  it("refuses the lot when one month is wrong", async () => {
    const id = await waste();
    await signedInAs("super_admin");
    for (const wrong of [{ month: 13 }, { amount: -5 }, { amount: 1.5 }, { status: "overdue" }, { targetId: "1" }]) {
      const entries = [...months(id, 1), { ...months(id, 2)[0], ...wrong }];
      expect((await post({ kind: "bill", year: YEAR, entries })).status).toBe(400);
    }
    expect((await post({ kind: "bill", year: YEAR, entries: [] })).status).toBe(400);
    expect(await recorded()).toBe(0);
  });
});
