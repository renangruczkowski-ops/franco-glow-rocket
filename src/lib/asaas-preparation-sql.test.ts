import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { describe, expect, it } from "vitest";

const actor = "11111111-1111-4111-8111-111111111111";
const other = "22222222-2222-4222-8222-222222222222";
const key = "33333333-3333-4333-8333-333333333333";
async function database() {
  const db = new PGlite();
  await db.exec(`
    CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role;
    CREATE TABLE products(id bigint PRIMARY KEY, name text, active boolean, visible boolean, is_sandbox boolean, archived_at timestamptz, delivery_type text, price_cents bigint);
    CREATE TABLE profiles(user_id uuid PRIMARY KEY, account_status text);
    CREATE TABLE user_roles(user_id uuid,role text);
    CREATE TABLE orders(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),order_number bigint GENERATED ALWAYS AS IDENTITY,user_id uuid,status text,payment_status text,subtotal_cents bigint,total_cents bigint,payment_method text,environment text,idempotency_key text,benefit_snapshot jsonb,created_at timestamptz DEFAULT now());
    CREATE TABLE order_items(id uuid DEFAULT gen_random_uuid(),order_id uuid,product_id bigint,product_name text,quantity integer,unit_price_cents bigint,total_cents bigint);
    CREATE TABLE inventory_batches(id uuid PRIMARY KEY,product_id bigint,environment text);
    CREATE TABLE inventory_items(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),batch_id uuid,product_id bigint,status text,created_at timestamptz DEFAULT now(),reserved_until timestamptz);
    CREATE TABLE inventory_reservations(inventory_item_id uuid UNIQUE,order_id uuid,status text,expires_at timestamptz);
    CREATE TABLE inventory_movements(inventory_item_id uuid,product_id bigint,batch_id uuid,from_status text,to_status text,order_id uuid,reason text);
    CREATE TABLE site_settings(key text PRIMARY KEY,value jsonb,group_name text,is_public boolean,label text,updated_by uuid,updated_at timestamptz);
    CREATE TABLE order_events(order_id uuid,event_type text,description text,actor_user_id uuid);
    CREATE TABLE admin_audit_log(actor_user_id uuid,action text,entity_type text,entity_id text,reason text,after_data jsonb);
    CREATE TABLE payment_attempts(id uuid DEFAULT gen_random_uuid(),order_id uuid,method text,environment text,external_reference text);
  `);
  await db.exec(
    readFileSync(
      new URL(
        "../../.lovable/migrate-external-project/drizzle-source/0019_asaas_admin_preparation.sql",
        import.meta.url,
      ),
      "utf8",
    ),
  );
  await db.exec(`INSERT INTO profiles VALUES('${actor}','active'),('${other}','active');
    INSERT INTO user_roles VALUES('${actor}','super_admin');
    INSERT INTO products VALUES(1,'BM FICTÍCIA',true,true,false,NULL,'digital_stock',50);
    INSERT INTO inventory_batches VALUES('${actor}',1,'production'),('${other}',1,'sandbox');
    INSERT INTO inventory_items(batch_id,product_id,status) SELECT '${actor}',1,'available' FROM generate_series(1,6);
    INSERT INTO inventory_items(batch_id,product_id,status) VALUES('${other}',1,'available');
    INSERT INTO site_settings(key,value,is_public) VALUES('payments.pix_provider','"sicoob"',false);
  `);
  return db;
}
async function prepare(db: PGlite, buyer = actor, amount = 200, quantity = 4, requestKey = key) {
  return (
    await db.query<{ id: string }>(
      "SELECT asaas_prepare_controlled_service($1,$2,1,$3,$4,'Autorização fictícia de preparação',$5) id",
      [actor, buyer, quantity, amount, requestKey],
    )
  ).rows[0]?.id;
}
describe("controlled preparation — new isolated PostgreSQL coverage, no checkout or provider calls", () => {
  it("atomically prepares four units, holds reservation, reuses the same order and cancels once", async () => {
    const db = await database();
    try {
      const id = await prepare(db);
      expect(id).toBeTruthy();
      expect(await prepare(db)).toBe(id);
      expect((await db.query("SELECT count(*)::int n FROM orders")).rows).toEqual([{ n: 1 }]);
      expect(
        (await db.query("SELECT count(*)::int n FROM inventory_items WHERE status='reserved'"))
          .rows,
      ).toEqual([{ n: 4 }]);
      expect(
        (
          await db.query(
            "SELECT count(*)::int n FROM inventory_items i JOIN inventory_batches b ON i.batch_id=b.id WHERE status='available' AND b.environment='production'",
          )
        ).rows,
      ).toEqual([{ n: 2 }]);
      expect(
        (
          await db.query(
            "SELECT count(*)::int n FROM inventory_reservations WHERE expires_at<now()",
          )
        ).rows,
      ).toEqual([{ n: 0 }]);
      expect((await db.query("SELECT count(*)::int n FROM payment_attempts")).rows).toEqual([
        { n: 0 },
      ]);
      const scope = (
        await db.query<{
          value: { orderId: string; userId: string; amountCents: number };
          is_public: boolean;
        }>("SELECT value,is_public FROM site_settings WHERE key='payments.asaas_controlled_test'")
      ).rows[0];
      expect(scope?.value.orderId).toBe(id);
      expect(scope?.value.userId).toBe(actor);
      expect(scope?.value.amountCents).toBe(200);
      expect(scope?.is_public).toBe(false);
      expect(
        (await db.query("SELECT benefit_snapshot->>'provider' provider FROM orders")).rows,
      ).toEqual([{ provider: "asaas" }]);
      expect(
        (await db.query("SELECT value FROM site_settings WHERE key='payments.pix_provider'")).rows,
      ).toEqual([{ value: "sicoob" }]);
      await expect(
        db.query(
          "INSERT INTO payment_attempts(order_id,method,environment,external_reference) VALUES($1,'pix','production',$2)",
          [id, `asaas-prd-pending:${id}`],
        ),
      ).rejects.toThrow("não autoriza cobrança");
      await expect(
        db.query("SELECT asaas_cancel_preparation_service($1,$2)", [other, id]),
      ).rejects.toThrow("Admin ativo");
      await db.query("SELECT asaas_cancel_preparation_service($1,$2)", [actor, id]);
      await db.query("SELECT asaas_cancel_preparation_service($1,$2)", [actor, id]);
      expect(
        (await db.query("SELECT count(*)::int n FROM inventory_items WHERE status='reserved'"))
          .rows,
      ).toEqual([{ n: 0 }]);
      expect(
        (
          await db.query(
            "SELECT count(*)::int n FROM inventory_movements WHERE to_status='available'",
          )
        ).rows,
      ).toEqual([{ n: 4 }]);
      expect(
        (
          await db.query(
            "SELECT count(*)::int n FROM order_events WHERE event_type='asaas_preparation_cancelled'",
          )
        ).rows,
      ).toEqual([{ n: 1 }]);
      await expect(prepare(db)).rejects.toThrow("já cancelada");
      await expect(
        db.query(
          "INSERT INTO payment_attempts(order_id,method,environment,external_reference) VALUES($1,'pix','production',$2)",
          [id, `asaas-prd-pending:${id}`],
        ),
      ).rejects.toThrow("não autoriza cobrança");
    } finally {
      await db.close();
    }
  }, 30000);
  it("fails closed for non-Admin, wrong price, missing units and a second scope without partial writes", async () => {
    const db = await database();
    try {
      await expect(prepare(db, other)).rejects.toThrow("Comprador");
      await expect(prepare(db, actor, 199)).rejects.toThrow("Valor informado");
      await expect(prepare(db, actor, 350, 7)).rejects.toThrow("Estoque de produção insuficiente");
      expect((await db.query("SELECT count(*)::int n FROM orders")).rows).toEqual([{ n: 0 }]);
      await prepare(db);
      await expect(prepare(db, actor, 50, 1, other)).rejects.toThrow("Já existe um escopo");
      await expect(prepare(db, actor, 50, 1)).rejects.toThrow("divergente");
      await db.exec("SET ROLE authenticated");
      await expect(db.query("SELECT * FROM asaas_controlled_preparations")).rejects.toThrow(
        "permission denied",
      );
      await expect(prepare(db)).rejects.toThrow("permission denied");
    } finally {
      await db.close();
    }
  }, 30000);
  it("a creation claim blocks cancellation even before an external payment ID exists", async () => {
    const db = await database();
    try {
      const id = await prepare(db);
      // Only in this test-only database: emulate a future separately approved payment authorization.
      await db.query(
        "UPDATE asaas_controlled_preparations SET status='payment_authorized' WHERE order_id=$1",
        [id],
      );
      await db.query(
        "INSERT INTO payment_attempts(order_id,method,environment,external_reference) VALUES($1,'pix','production',$2)",
        [id, `asaas-prd-pending:${id}`],
      );
      await expect(
        db.query("SELECT asaas_cancel_preparation_service($1,$2)", [actor, id]),
      ).rejects.toThrow("Cancelamento bloqueado");
      expect(
        (await db.query("SELECT count(*)::int n FROM inventory_items WHERE status='reserved'"))
          .rows,
      ).toEqual([{ n: 4 }]);
      expect((await db.query("SELECT status FROM asaas_controlled_preparations")).rows).toEqual([
        { status: "creation_started" },
      ]);
    } finally {
      await db.close();
    }
  }, 30000);
});
