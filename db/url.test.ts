import { describe, expect, it } from "vitest";
import { cleanDatabaseUrl, clientOptions, isPooledUrl, migrationUrl } from "./url";

const NEON_POOLED =
  "postgresql://neondb_owner:secret@ep-quiet-sun-a1b2c3d4-pooler.ap-southeast-1.aws.neon.tech/neondb?sslmode=require&channel_binding=require";
const NEON_DIRECT =
  "postgresql://neondb_owner:secret@ep-quiet-sun-a1b2c3d4.ap-southeast-1.aws.neon.tech/neondb?sslmode=require&channel_binding=require";

describe("Neon connection strings", () => {
  it("drops channel_binding, which postgres.js would send to the server as a setting", () => {
    const cleaned = cleanDatabaseUrl(NEON_POOLED);
    expect(cleaned).not.toContain("channel_binding");
    expect(cleaned).toContain("sslmode=require");
    expect(new URL(cleaned).password).toBe("secret");
  });

  it("turns prepared statements off only behind the pooler", () => {
    expect(isPooledUrl(NEON_POOLED)).toBe(true);
    expect(isPooledUrl(NEON_DIRECT)).toBe(false);
    expect(clientOptions(NEON_POOLED, 10).prepare).toBe(false);
    expect(clientOptions("postgres://house:house@localhost:5437/house", 10).prepare).toBe(true);
  });

  it("migrates over the direct connection when one is given", () => {
    expect(migrationUrl({ DATABASE_URL: NEON_POOLED, DATABASE_URL_UNPOOLED: NEON_DIRECT })).toBe(
      cleanDatabaseUrl(NEON_DIRECT),
    );
    expect(migrationUrl({ DATABASE_URL: NEON_DIRECT })).toBe(cleanDatabaseUrl(NEON_DIRECT));
    expect(migrationUrl({})).toBe("");
  });
});
