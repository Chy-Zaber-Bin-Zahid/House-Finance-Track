import type { Options } from "postgres";

/**
 * Connection details shared by the app, the scripts and drizzle-kit, so a
 * Neon connection string works everywhere it is pasted.
 *
 * Kept free of `server-only` and of any connection: drizzle.config.ts and the
 * test suite import it too.
 */

/**
 * Neon's copy-paste strings end in `channel_binding=require`. postgres.js does
 * not know that setting and forwards every query parameter it does not know to
 * the server as a session setting, which then refuses to start the connection.
 * `sslmode=require`, which postgres.js does understand, stays.
 */
export function cleanDatabaseUrl(raw: string): string {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    return raw;
  }
  url.searchParams.delete("channel_binding");
  return url.toString();
}

/**
 * Neon's pooled endpoint has `-pooler` in its host. It is PgBouncer in
 * transaction mode, where consecutive statements can land on different server
 * connections, so a statement prepared on one cannot be relied on from the
 * next. Prepared statements are turned off there and nowhere else.
 */
export function isPooledUrl(raw: string): boolean {
  try {
    return new URL(raw).hostname.includes("-pooler");
  } catch {
    return false;
  }
}

export function clientOptions(raw: string, max: number): Options<Record<string, never>> {
  return {
    max,
    prepare: !isPooledUrl(raw),
    /*
     * A serverless instance can be frozen between requests. Letting idle
     * connections go after a short while means a thawed instance reconnects
     * cleanly instead of writing to a socket Neon has already closed.
     */
    idle_timeout: 20,
  };
}

/**
 * Migrations want the direct (unpooled) connection: DDL and drizzle's
 * migration lock do not belong behind a transaction-mode pooler. Neon's Vercel
 * integration provides it as DATABASE_URL_UNPOOLED; elsewhere DATABASE_URL is
 * already direct.
 */
export function migrationUrl(env: Record<string, string | undefined> = process.env): string {
  const raw = env.DATABASE_URL_UNPOOLED || env.DATABASE_URL || "";
  return raw ? cleanDatabaseUrl(raw) : "";
}
