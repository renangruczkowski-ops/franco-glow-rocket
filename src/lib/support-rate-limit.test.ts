import { PGlite } from "@electric-sql/pglite";
import { readFileSync } from "node:fs";
import { expect, it } from "vitest";
it("staged support quota rejects mass ticket creation and preserves other accounts", async () => {
  const db = new PGlite();
  try {
    await db.exec(`
  create role anon; create role authenticated;
  create schema auth;
  create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;
  create function auth.role() returns text language sql stable as $$ select current_setting('request.jwt.claim.role',true) $$;
  create table public.support_tickets(user_id uuid,created_at timestamptz default now());
  create table public.support_messages(sender_user_id uuid,sender_kind text,created_at timestamptz default now());
  grant usage on schema auth,public to authenticated;
  grant insert on public.support_tickets,public.support_messages to authenticated;
  `);
    await db.exec(
      readFileSync(
        new URL("../../docs/security-hardening/support-rate-limit.staged.sql", import.meta.url),
        "utf8",
      ),
    );
    await db.exec(
      "set role authenticated; set request.jwt.claim.role='authenticated'; set request.jwt.claim.sub='00000000-0000-0000-0000-000000000001';",
    );
    for (let i = 0; i < 5; i++)
      await db.exec(
        "insert into support_tickets(user_id,created_at) values(auth.uid(),'2000-01-01')",
      );
    await expect(
      db.exec("insert into support_tickets(user_id) values(auth.uid())"),
    ).rejects.toThrow();
    await expect(
      db.exec(
        "insert into support_messages(sender_user_id,sender_kind) values(auth.uid(),'admin')",
      ),
    ).rejects.toThrow();
    await db.exec("set request.jwt.claim.sub='00000000-0000-0000-0000-000000000002';");
    await db.exec("insert into support_tickets(user_id) values(auth.uid())");
  } finally {
    await db.close();
  }
}, 20000);
