import { describe, it, expect } from "vitest";
import { PGlite } from "@electric-sql/pglite";
import { readFileSync } from "node:fs";
import {
  encryptMailbox,
  decryptMailbox,
  mailboxAad,
  mailboxReadable,
  mailboxAdminAllowed,
  MAILBOX_LIFETIME_MS,
  MAILBOX_PURGE_MS,
  MAIL_TM_DISPATCH_DEADLINE_MS,
} from "./mail-tm-storage.server";

describe("Novas regras do armazenamento Mail.tm — sem transporte externo", () => {
  it("mantém credenciais cifradas e recusa AAD de outro Admin", async () => {
    const fixture = {
      id: "fixture",
      address: "fixture@example.invalid",
      password: "not-a-real-password",
      token: "not-a-real-token",
    };
    const secret = "test-only-key".repeat(8);
    const encrypted = await encryptMailbox(fixture, mailboxAad("a", "session"), secret);
    expect(encrypted.ciphertext.includes(fixture.password)).toBe(false);
    expect(await decryptMailbox(encrypted, mailboxAad("a", "session"), secret)).toEqual(fixture);
    await expect(decryptMailbox(encrypted, mailboxAad("b", "session"), secret)).rejects.toThrow(
      "credentials_unavailable",
    );
  });
  it("expira exatamente em uma hora, inclusive no limite", () => {
    expect(MAILBOX_LIFETIME_MS).toBe(3600000);
    const expiry = new Date(3600000).toISOString();
    expect(mailboxReadable("active", expiry, 3599999)).toBe(true);
    expect(mailboxReadable("active", expiry, 3600000)).toBe(false);
  });
  it("retém pacote local somente até 24 horas antes da limpeza", () => {
    expect(MAILBOX_PURGE_MS).toBe(86400000);
  });
  it("limita despacho da permissão a 4s com janela conjunta de 5s", () => {
    expect(MAIL_TM_DISPATCH_DEADLINE_MS).toBe(4000);
  });
  it("somente Admin/Super Admin ativos podem usar", () => {
    expect(mailboxAdminAllowed(["admin"], true)).toBe(true);
    expect(mailboxAdminAllowed(["super_admin"], true)).toBe(true);
    expect(mailboxAdminAllowed(["support_agent"], true)).toBe(false);
    expect(mailboxAdminAllowed(["admin"], false)).toBe(false);
  });
  it("banco isolado: permissões fechadas, limite conjunto, lease e limpeza", async () => {
    const db = new PGlite();
    try {
      await db.exec(`CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role;
        CREATE TABLE public.user_roles(user_id uuid,role text); CREATE TABLE public.profiles(user_id uuid,account_status text);`);
      await db.exec(
        readFileSync(
          ".lovable/migrate-external-project/drizzle-source/0047_temp_email_admin_secure_storage.sql",
          "utf8",
        ),
      );
      await db.exec(`INSERT INTO temp_email_mail_tm_gate(id) VALUES(true);
        INSERT INTO profiles VALUES('00000000-0000-0000-0000-000000000001','active');
        INSERT INTO user_roles VALUES('00000000-0000-0000-0000-000000000001','admin');`);
      const privileges = await db.query<{ browser: boolean }>(
        `SELECT has_table_privilege('authenticated','temp_email_mailboxes','SELECT') AS browser`,
      );
      expect(privileges.rows[0]?.browser).toBe(false);
      for (let i = 0; i < 8; i++)
        expect(
          (await db.query<{ allowed: boolean }>("SELECT * FROM temp_email_mail_tm_take_permit()"))
            .rows[0]?.allowed,
        ).toBe(true);
      expect(
        (await db.query<{ allowed: boolean }>("SELECT * FROM temp_email_mail_tm_take_permit()"))
          .rows[0]?.allowed,
      ).toBe(false);
      const claim = `SELECT temp_email_mailbox_claim('00000000-0000-0000-0000-000000000001','00000000-0000-0000-0000-000000000002') AS claimed`;
      expect((await db.query<{ claimed: boolean }>(claim)).rows[0]?.claimed).toBe(true);
      expect((await db.query<{ claimed: boolean }>(claim)).rows[0]?.claimed).toBe(false);
      await db.exec(
        `UPDATE temp_email_mailboxes SET created_at=now()-interval '25 hours',expires_at=now()-interval '24 hours',purge_after=now()-interval '1 hour',lease_id=NULL,lease_until=NULL;`,
      );
      expect(
        (await db.query<{ removed: number }>("SELECT temp_email_mailbox_purge() AS removed"))
          .rows[0]?.removed,
      ).toBe(1);
    } finally {
      await db.close();
    }
  });
});
