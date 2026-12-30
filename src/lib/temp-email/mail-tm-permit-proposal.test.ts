import { describe, expect, it } from "vitest";
import { PGlite } from "@electric-sql/pglite";
import { readFileSync } from "node:fs";

// Runs only the staged SQL in an isolated database; no hosted changes or HTTP.
describe("Proposta de margem para latência Mail.tm — SQL não aplicado", () => {
  it("preserva limite de oito e retém reservas antigas por cinco segundos", async () => {
    const db = new PGlite();
    try {
      await db.exec(`CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role;
        CREATE TABLE public.user_roles(user_id uuid,role text);
        CREATE TABLE public.profiles(user_id uuid,account_status text);`);
      await db.exec(
        readFileSync(
          ".lovable/migrate-external-project/drizzle-source/0047_temp_email_admin_secure_storage.sql",
          "utf8",
        ),
      );
      await db.exec(readFileSync("docs/temp-email/mail-tm-permit-latency.proposed.sql", "utf8"));
      await db.exec("INSERT INTO temp_email_mail_tm_gate(id) VALUES(true)");
      for (let i = 0; i < 8; i++) {
        expect(
          (await db.query<{ allowed: boolean }>("SELECT * FROM temp_email_mail_tm_take_permit()"))
            .rows[0]?.allowed,
        ).toBe(true);
      }
      expect(
        (await db.query<{ allowed: boolean }>("SELECT * FROM temp_email_mail_tm_take_permit()"))
          .rows[0]?.allowed,
      ).toBe(false);
      // More than the old 1.1s window, but still within the proposed safety margin.
      await db.exec(
        `UPDATE temp_email_mail_tm_gate SET permits=array_fill(clock_timestamp()-interval '2 seconds',ARRAY[8]);`,
      );
      const blocked = (
        await db.query<{ allowed: boolean; retry_after_ms: number }>(
          "SELECT * FROM temp_email_mail_tm_take_permit()",
        )
      ).rows[0];
      expect(blocked?.allowed).toBe(false);
      expect(blocked?.retry_after_ms).toBeGreaterThan(2500);
      await db.exec(
        `UPDATE temp_email_mail_tm_gate SET permits=array_fill(clock_timestamp()-interval '6 seconds',ARRAY[8]);`,
      );
      expect(
        (await db.query<{ allowed: boolean }>("SELECT * FROM temp_email_mail_tm_take_permit()"))
          .rows[0]?.allowed,
      ).toBe(true);
    } finally {
      await db.close();
    }
  });

  it("mantém pausa conjunta e execução inacessível ao navegador", async () => {
    const db = new PGlite();
    try {
      await db.exec(`CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role;
        CREATE TABLE public.user_roles(user_id uuid,role text);
        CREATE TABLE public.profiles(user_id uuid,account_status text);`);
      await db.exec(
        readFileSync(
          ".lovable/migrate-external-project/drizzle-source/0047_temp_email_admin_secure_storage.sql",
          "utf8",
        ),
      );
      await db.exec(readFileSync("docs/temp-email/mail-tm-permit-latency.proposed.sql", "utf8"));
      await db.exec(
        "INSERT INTO temp_email_mail_tm_gate(id) VALUES(true); SELECT temp_email_mail_tm_backoff(60);",
      );
      expect(
        (await db.query<{ allowed: boolean }>("SELECT * FROM temp_email_mail_tm_take_permit()"))
          .rows[0]?.allowed,
      ).toBe(false);
      const privileges = (
        await db.query<{ browser: boolean; server: boolean }>(`SELECT
        has_function_privilege('authenticated','temp_email_mail_tm_take_permit()','EXECUTE') AS browser,
        has_function_privilege('service_role','temp_email_mail_tm_take_permit()','EXECUTE') AS server`)
      ).rows[0];
      expect(privileges?.browser).toBe(false);
      expect(privileges?.server).toBe(true);
    } finally {
      await db.close();
    }
  });
});
