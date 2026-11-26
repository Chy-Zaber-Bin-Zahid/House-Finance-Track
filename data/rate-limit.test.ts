import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { sql } from "drizzle-orm";
import type { Database } from "@/db/client";
import { rateLimits } from "@/db/schema";
import { acquireSuiteLock, releaseSuiteLock, testDb, truncateAll } from "@/test/db";
import { consume, consumePerCaller, reset, sweepExpired, type Limit } from "./rate-limit";

const { db, close } = testDb();
const database = db as unknown as Database;
/* A second connection pool stands in for a second Vercel instance. */
const other = testDb();
const otherDatabase = other.db as unknown as Database;

beforeAll(async () => {
  await acquireSuiteLock(db);
});

beforeEach(async () => {
  await truncateAll(db);
});

afterAll(async () => {
  await releaseSuiteLock(db);
  await close();
  await other.close();
});

const FIVE: Limit = { max: 5, windowMs: 15 * 60 * 1000 };

describe("the limiter kept in the database", () => {
  it("allows the limit and refuses the next", async () => {
    const results = [];
    for (let i = 0; i < 6; i += 1) results.push(await consume(database, "k", FIVE));
    expect(results).toEqual([true, true, true, true, true, false]);
  });

  it("shares one count between instances, which is why it moved out of memory", async () => {
    for (let i = 0; i < 3; i += 1) await consume(database, "k", FIVE);
    for (let i = 0; i < 2; i += 1) await consume(otherDatabase, "k", FIVE);
    expect(await consume(otherDatabase, "k", FIVE)).toBe(false);
  });

  it("counts attempts made at the same moment exactly once each", async () => {
    const results = await Promise.all(
      Array.from({ length: 12 }, (_, i) => consume(i % 2 ? database : otherDatabase, "k", FIVE)),
    );
    expect(results.filter(Boolean)).toHaveLength(5);
  });

  it("starts a fresh window once the old one has ended", async () => {
    for (let i = 0; i < 6; i += 1) await consume(database, "k", FIVE);
    await database.update(rateLimits).set({ resetAt: sql`now() - interval '1 second'` });
    expect(await consume(database, "k", FIVE)).toBe(true);
  });

  it("clears a key on reset", async () => {
    for (let i = 0; i < 6; i += 1) await consume(database, "k", FIVE);
    await reset(database, "k");
    expect(await consume(database, "k", FIVE)).toBe(true);
  });

  it("sweeps only windows that have ended", async () => {
    await consume(database, "live", FIVE);
    await consume(database, "dead", FIVE);
    await database.update(rateLimits).set({ resetAt: sql`now() - interval '1 second'` }).where(sql`key = 'dead'`);
    await sweepExpired(database);
    expect((await database.select().from(rateLimits)).map((r) => r.key)).toEqual(["live"]);
  });

  it("does not limit a caller it cannot identify", async () => {
    for (let i = 0; i < 10; i += 1) expect(await consumePerCaller(database, "p", null, FIVE)).toBe(true);
    expect(await database.select().from(rateLimits)).toHaveLength(0);
  });
});
