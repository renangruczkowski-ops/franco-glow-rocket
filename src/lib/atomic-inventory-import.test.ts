import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { describe, expect, it } from "vitest";
const actor = "00000000-0000-4000-8000-000000000001";
async function fixture() {
  const db = new PGlite();
  await db.exec(`
    CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role;
    CREATE TABLE profiles(user_id uuid,account_status text);
    CREATE TABLE user_roles(user_id uuid,role text);
    CREATE TABLE role_permissions(role text,permission text);
    CREATE TABLE products(id integer PRIMARY KEY,is_sandbox boolean);
    CREATE TABLE inventory_batches(id uuid DEFAULT gen_random_uuid(),product_id integer,label text,environment text,status text,source text,created_by uuid);
    CREATE TABLE inventory_items(id uuid DEFAULT gen_random_uuid(),batch_id uuid,product_id integer,status text,secret_payload jsonb,fingerprint text UNIQUE,created_at timestamptz);
    CREATE TABLE inventory_movements(inventory_item_id uuid,product_id integer,batch_id uuid,from_status text,to_status text,actor_user_id uuid,reason text);
    CREATE TABLE admin_audit_log(actor_user_id uuid,action text,entity_type text,entity_id text,after_data jsonb,ip text);
    INSERT INTO profiles VALUES('${actor}','active'); INSERT INTO user_roles VALUES('${actor}','admin');
    INSERT INTO role_permissions VALUES('admin','inventory:write'); INSERT INTO products VALUES(1,true),(2,false);
  `);
  await db.exec(
    readFileSync(
      new URL(
        "../../.lovable/migrate-external-project/drizzle-source/0044_atomic_inventory_batch_import.sql",
        import.meta.url,
      ),
      "utf8",
    ),
  );
  return db;
}
const units = [
  { value: "BM fictícia 03/06/2026", fp: "a".repeat(64) },
  { value: "BM fictícia 2026-05-11", fp: "b".repeat(64) },
];
async function call(db: PGlite, product = 1, input = units) {
  return db.query<{ result: { imported: number; id: string } }>(
    "SELECT import_inventory_batch_service($1::uuid,$2::integer,'Lote QA','sandbox','own',$3::jsonb,0,NULL) result",
    [actor, product, JSON.stringify(input)],
  );
}
async function counts(db: PGlite) {
  const result = await db.query<{
    batches: number;
    items: number;
    movements: number;
    audits: number;
  }>(
    `SELECT (SELECT count(*)::int FROM inventory_batches) batches,(SELECT count(*)::int FROM inventory_items) items,(SELECT count(*)::int FROM inventory_movements) movements,(SELECT count(*)::int FROM admin_audit_log) audits`,
  );
  return result.rows[0];
}
describe("Atomic isolated inventory import", () => {
  it("imports two sandbox units, two movements and one audit, preserving production", async () => {
    const db = await fixture();
    try {
      expect((await call(db)).rows[0]?.result.imported).toBe(2);
      expect(await counts(db)).toEqual({ batches: 1, items: 2, movements: 2, audits: 1 });
      expect(
        (
          await db.query(
            "SELECT secret_payload->>'value' value FROM inventory_items ORDER BY created_at",
          )
        ).rows,
      ).toEqual(units.map((u) => ({ value: u.value })));
      expect(
        (await db.query("SELECT count(*)::int n FROM inventory_items WHERE product_id=2")).rows[0],
      ).toEqual({ n: 0 });
    } finally {
      await db.close();
    }
  });
  it.each(["inventory_items", "inventory_movements", "admin_audit_log"])(
    "rolls every write back when %s fails",
    async (table) => {
      const db = await fixture();
      try {
        await db.exec(`ALTER TABLE ${table} ADD CONSTRAINT isolated_reject CHECK (false)`);
        await expect(call(db)).rejects.toThrow();
        expect(await counts(db)).toEqual({ batches: 0, items: 0, movements: 0, audits: 0 });
      } finally {
        await db.close();
      }
    },
  );
  it("rejects production product in sandbox batch", async () => {
    const db = await fixture();
    try {
      await expect(call(db, 2)).rejects.toThrow("INVENTORY_ENVIRONMENT_MISMATCH");
      expect(await counts(db)).toEqual({ batches: 0, items: 0, movements: 0, audits: 0 });
    } finally {
      await db.close();
    }
  });
  it("rejects invalid units without a partial batch", async () => {
    const db = await fixture();
    try {
      await expect(call(db, 1, [{ value: "", fp: "invalid" }])).rejects.toThrow("Unidade inválida");
      expect(await counts(db)).toEqual({ batches: 0, items: 0, movements: 0, audits: 0 });
    } finally {
      await db.close();
    }
  });
});
