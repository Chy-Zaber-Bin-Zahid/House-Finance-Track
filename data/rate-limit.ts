import { eq, lte, sql } from "drizzle-orm";
import type { Database } from "@/db/client";
import { rateLimits } from "@/db/schema";

/**
 * A fixed-window limiter kept in Postgres.
 *
 * It used to live in process memory, which was right for one long-running
 * server. On Vercel a request can land on any of several short-lived
 * instances, each of which would have started its own count from zero — five
 * attempts per instance is no limit at all. One row per key, updated in a
 * single statement, so two instances counting the same key at once cannot both
 * see a fresh window.
 */

export type Limit = { max: number; windowMs: number };

export const SIGN_IN_PER_EMAIL: Limit = { max: 5, windowMs: 15 * 60 * 1000 };
export const SIGN_IN_PER_ADDRESS: Limit = { max: 20, windowMs: 15 * 60 * 1000 };
export const REGISTER_PER_ADDRESS: Limit = { max: 5, windowMs: 60 * 60 * 1000 };
export const PASSWORD_CHANGE_PER_ACCOUNT: Limit = { max: 5, windowMs: 15 * 60 * 1000 };

/**
 * Keys embed caller-supplied text, so expired rows are swept now and then
 * rather than left to accumulate. Occasional rather than every call: the sweep
 * is a write, and sign-in should not pay for it each time.
 */
const SWEEP_CHANCE = 0.02;

/** Returns false when the caller has run out of attempts in the current window. */
export async function consume(db: Database, key: string, limit: Limit): Promise<boolean> {
  const seconds = limit.windowMs / 1000;
  const freshWindow = sql`now() + make_interval(secs => ${seconds}::double precision)`;
  const expired = sql`${rateLimits.resetAt} <= now()`;

  const [row] = await db
    .insert(rateLimits)
    .values({ key, count: 1, resetAt: freshWindow })
    .onConflictDoUpdate({
      target: rateLimits.key,
      set: {
        count: sql`case when ${expired} then 1 else ${rateLimits.count} + 1 end`,
        resetAt: sql`case when ${expired} then ${freshWindow} else ${rateLimits.resetAt} end`,
      },
    })
    .returning({ count: rateLimits.count });

  if (Math.random() < SWEEP_CHANCE) await sweepExpired(db);
  return row.count <= limit.max;
}

/**
 * A limit keyed on *who* is calling, applied only where that is actually known.
 *
 * With no address every caller collapses into a single bucket and the limit
 * stops protecting accounts and starts denying service to them. Where the
 * caller cannot be identified this allows the request: the bound is left to the
 * limits that key on something real — the email, the account — and to whatever
 * sits in front of the app. A limit that cannot tell callers apart must not
 * punish one for another's behaviour.
 */
export async function consumePerCaller(
  db: Database,
  prefix: string,
  address: string | null,
  limit: Limit,
): Promise<boolean> {
  if (address === null) return true;
  return consume(db, `${prefix}:${address}`, limit);
}

/** Undoes a `consumePerCaller`, for a caller that turned out to be legitimate. */
export async function resetPerCaller(db: Database, prefix: string, address: string | null): Promise<void> {
  if (address !== null) await reset(db, `${prefix}:${address}`);
}

/** Called after a success, so a legitimate sign-in clears the failure count. */
export async function reset(db: Database, key: string): Promise<void> {
  await db.delete(rateLimits).where(eq(rateLimits.key, key));
}

/** Drops windows that have ended. Also run once per server start. */
export async function sweepExpired(db: Database): Promise<void> {
  await db.delete(rateLimits).where(lte(rateLimits.resetAt, sql`now()`));
}

/** Test seam only. */
export async function clearAllWindows(db: Database): Promise<void> {
  await db.delete(rateLimits);
}
