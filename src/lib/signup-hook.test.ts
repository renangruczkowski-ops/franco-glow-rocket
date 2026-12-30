import { PGlite } from "@electric-sql/pglite";
import { readFileSync } from "node:fs";
import { expect, it } from "vitest";
it("staged Auth hook blocks other domains and missing phone on server", async () => {
  const db = new PGlite();
  try {
    await db.exec("create role anon; create role authenticated; create role supabase_auth_admin;");
    await db.exec(
      readFileSync(
        new URL("../../docs/security-hardening/signup-hook.staged.sql", import.meta.url),
        "utf8",
      ),
    );
    const call = async (email: string, phone: string) => {
      const { rows } = await db.query<{ result: Record<string, unknown> }>(
        "select public.franco_before_user_created($1::jsonb) as result",
        [JSON.stringify({ user: { email, user_metadata: { phone } } })],
      );
      return rows[0]?.result;
    };
    expect(await call("test@gmail.com", "+5511999999999")).toEqual({});
    expect(await call("test@outlook.com", "+5511999999999")).toEqual({});
    expect(await call("test@icloud.com", "+5511999999999")).toEqual({});
    expect(await call("test@mailinator.com", "+5511999999999")).toHaveProperty("error");
    expect(await call("test@gmail.com.evil.invalid", "+5511999999999")).toHaveProperty("error");
    expect(await call("test@gmail.com", "")).toHaveProperty("error");
    await db.exec("set role authenticated");
    await expect(
      db.query("select public.franco_before_user_created('{}'::jsonb)"),
    ).rejects.toThrow();
  } finally {
    await db.close();
  }
}, 20000);
