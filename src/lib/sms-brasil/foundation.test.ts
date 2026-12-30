import { PGlite } from "@electric-sql/pglite";
import { readFileSync } from "node:fs";
import { beforeAll, afterAll, describe, expect, it } from "vitest";

let db: PGlite;
const owner = "00000000-0000-4000-8000-000000000001";
const other = "00000000-0000-4000-8000-000000000002";
const sql = readFileSync(
  ".lovable/migrate-external-project/drizzle-source/0020_sms_brasil_readonly_foundation.sql",
  "utf8",
);
beforeAll(async () => {
  db = new PGlite();
  await db.exec(`CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role BYPASSRLS;
    CREATE SCHEMA auth; CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql AS $$ SELECT nullif(current_setting('test.uid',true),'')::uuid $$;
    GRANT USAGE ON SCHEMA public,auth TO anon,authenticated,service_role;
    CREATE TABLE public.wallet_ledger(id uuid PRIMARY KEY);`);
  await db.exec(sql);
  await db.exec(`INSERT INTO sms_services(code,name,allowed,verified,available) VALUES ('qa','Serviço fictício',true,true,6),('hidden','Oculto',false,true,4);
    INSERT INTO sms_activations(user_id,service_code,service_name,idempotency_key,status,sms_code) VALUES ('${owner}','qa','Serviço fictício','00000000-0000-4000-8000-000000000003','received','123456');`);
});
afterAll(async () => {
  await db?.close();
});
async function asRole(role: string, uid: string, query: string) {
  await db.exec(`SET ROLE ${role}; SELECT set_config('test.uid','${uid}',false);`);
  try {
    return await db.query(query);
  } finally {
    await db.exec("RESET ROLE;");
  }
}
describe("SMS actual foundation SQL, isolated fictitious PostgreSQL", () => {
  it("every new public table has grants before RLS", () => {
    const tables = [...sql.matchAll(/CREATE TABLE public\.(\w+)/g)].map((m) => m[1]);
    expect(tables).toHaveLength(8);
    for (const table of tables) {
      const create = sql.indexOf(`CREATE TABLE public.${table}`);
      const grant = sql.indexOf(`ON public.${table} TO`, create);
      const rls = sql.indexOf(`ALTER TABLE public.${table} ENABLE`, create);
      expect(grant).toBeGreaterThan(create);
      expect(grant).toBeLessThan(rls);
    }
  });
  it("anon sees only verified permitted catalogue, never private SMS", async () => {
    const result = await asRole("anon", "", "SELECT code FROM sms_services ORDER BY code");
    expect(result.rows).toEqual([{ code: "qa" }]);
    await expect(asRole("anon", "", "SELECT * FROM sms_activations")).rejects.toThrow(
      /permission denied/,
    );
  });
  it("owner can reread code; other client sees none", async () => {
    const query = "SELECT sms_code FROM sms_activations";
    expect((await asRole("authenticated", owner, query)).rows).toEqual([{ sms_code: "123456" }]);
    expect((await asRole("authenticated", other, query)).rows).toEqual([]);
    expect((await asRole("authenticated", owner, query)).rows).toEqual([{ sms_code: "123456" }]);
  });
  it("client cannot write activations, finance, costs or settings", async () => {
    for (const query of [
      "UPDATE sms_activations SET sms_code='999999'",
      "SELECT * FROM sms_activation_finance",
      "SELECT * FROM sms_service_costs",
      "SELECT * FROM sms_settings",
      "TRUNCATE sms_services",
    ])
      await expect(asRole("authenticated", owner, query)).rejects.toThrow(/permission denied/);
  });
  it("favorites owner scoped, rejects impersonation and hidden services", async () => {
    await asRole(
      "authenticated",
      owner,
      `INSERT INTO sms_favorites(user_id,service_code) VALUES ('${owner}','qa') ON CONFLICT DO NOTHING`,
    );
    await asRole(
      "authenticated",
      owner,
      `INSERT INTO sms_favorites(user_id,service_code) VALUES ('${owner}','qa') ON CONFLICT DO NOTHING`,
    );
    expect(
      (await asRole("authenticated", owner, "SELECT service_code FROM sms_favorites")).rows,
    ).toHaveLength(1);
    expect((await asRole("authenticated", other, "SELECT * FROM sms_favorites")).rows).toHaveLength(
      0,
    );
    await expect(
      asRole(
        "authenticated",
        owner,
        `INSERT INTO sms_favorites(user_id,service_code) VALUES ('${other}','qa')`,
      ),
    ).rejects.toThrow(/row-level security/);
    await expect(
      asRole(
        "authenticated",
        owner,
        `INSERT INTO sms_favorites(user_id,service_code) VALUES ('${owner}','hidden')`,
      ),
    ).rejects.toThrow(/row-level security/);
  });
  it("fixed price, Brazil and idempotency constraints", async () => {
    await expect(
      db.exec("INSERT INTO sms_services(code,name,country_code) VALUES('foreign','Foreign','1')"),
    ).rejects.toThrow(/check constraint/);
    await expect(
      db.exec("UPDATE sms_services SET price_cents=200 WHERE code='qa'"),
    ).rejects.toThrow(/check constraint/);
    await expect(
      db.exec(
        `INSERT INTO sms_activations(user_id,service_code,service_name,idempotency_key) VALUES ('${owner}','qa','QA','00000000-0000-4000-8000-000000000003')`,
      ),
    ).rejects.toThrow(/unique constraint/);
  });
  it("rate limit restricted to backend, one slot succeeds and repetition blocks", async () => {
    await expect(
      asRole("authenticated", owner, "SELECT sms_take_rate_slot('qa',1,60)"),
    ).rejects.toThrow(/permission denied/);
    expect(
      (await asRole("service_role", "", "SELECT sms_take_rate_slot('qa',1,60) AS allowed")).rows,
    ).toEqual([{ allowed: true }]);
    expect(
      (await asRole("service_role", "", "SELECT sms_take_rate_slot('qa',1,60) AS allowed")).rows,
    ).toEqual([{ allowed: false }]);
  });
});
