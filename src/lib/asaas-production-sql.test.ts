import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { expect, it } from "vitest";
it("Asaas new production payment completes original unit once and preserves historical records", async () => {
  const db = new PGlite();
  try {
    await db.exec(`CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role; CREATE SCHEMA private;
 CREATE TABLE products(id integer PRIMARY KEY,is_sandbox boolean,delivery_type text);
 CREATE TABLE orders(id uuid PRIMARY KEY,status text,payment_status text,environment text,created_at timestamptz DEFAULT now(),paid_at timestamptz);
 CREATE TABLE order_items(id uuid PRIMARY KEY,order_id uuid,product_id integer,quantity integer);
 CREATE TABLE payment_attempts(id uuid PRIMARY KEY,order_id uuid,external_reference text,status text,environment text,failure_reason text,amount_cents bigint);
 CREATE TABLE inventory_batches(id uuid PRIMARY KEY,product_id integer,environment text);
 CREATE TABLE inventory_items(id uuid PRIMARY KEY,batch_id uuid,product_id integer,status text,secret_payload jsonb,created_at timestamptz DEFAULT now(),sold_order_item_id uuid,delivered_at timestamptz,reserved_until timestamptz);
 CREATE TABLE inventory_reservations(inventory_item_id uuid,order_id uuid,status text,expires_at timestamptz);
 CREATE TABLE order_item_deliveries(id uuid DEFAULT gen_random_uuid(),order_item_id uuid UNIQUE,status text,secure_payload jsonb,environment text,inventory_item_id uuid,available_at timestamptz,delivered_at timestamptz);
 CREATE TABLE inventory_movements(inventory_item_id uuid,product_id integer,batch_id uuid,from_status text,to_status text,order_id uuid,reason text);
 CREATE TABLE order_events(order_id uuid,event_type text,from_status text,to_status text,description text);`);
    const root = new URL(
      "../../.lovable/migrate-external-project/drizzle-source/",
      import.meta.url,
    );
    const first = readFileSync(new URL("0007_digital_delivery_content_quantity.sql", root), "utf8");
    await db.exec(first.split("CREATE OR REPLACE FUNCTION private.create_sandbox_order")[0] ?? "");
    for (const f of [
      "0009_digital_delivery_safe_retry_content.sql",
      "0015_asaas_original_units_recovery.sql",
    ])
      await db.exec(readFileSync(new URL(f, root), "utf8"));
    const o = "00000000-0000-0000-0000-000000000001",
      i = "00000000-0000-0000-0000-000000000002",
      b = "00000000-0000-0000-0000-000000000003";
    await db.exec(
      `INSERT INTO products VALUES(1,false,'digital_stock'); INSERT INTO orders(id,status,payment_status,environment) VALUES('${o}','awaiting_delivery','confirmed','production'); INSERT INTO order_items VALUES('${i}','${o}',1,1); INSERT INTO payment_attempts VALUES(gen_random_uuid(),'${o}','asaas-prd:isolated','confirmed','production',NULL,500); INSERT INTO inventory_batches VALUES('${b}',1,'production'); INSERT INTO inventory_items(id,batch_id,product_id,status,secret_payload) VALUES(gen_random_uuid(),'${b}',1,'reserved','{"value":"ISOLATED"}'); INSERT INTO inventory_reservations SELECT id,'${o}','active',now() FROM inventory_items;`,
    );
    await db.query(`SELECT asaas_retry_digital_delivery_service('${o}','asaas-prd:isolated')`);
    const saved = (await db.query("SELECT secure_payload FROM order_item_deliveries")).rows;
    await db.query(`SELECT asaas_retry_digital_delivery_service('${o}','asaas-prd:isolated')`);
    expect((await db.query("SELECT status FROM orders")).rows).toEqual([{ status: "completed" }]);
    expect((await db.query("SELECT secure_payload FROM order_item_deliveries")).rows).toEqual(
      saved,
    );
    expect((await db.query("SELECT count(*)::int n FROM inventory_movements")).rows).toEqual([
      { n: 1 },
    ]);
    expect(
      (await db.query("SELECT count(*)::int n FROM order_events WHERE event_type='completed'"))
        .rows,
    ).toEqual([{ n: 1 }]);
    await db.exec(`UPDATE orders SET created_at='2026-10-08',status='awaiting_delivery';`);
    expect(
      (
        await db.query(
          `SELECT asaas_retry_digital_delivery_service('${o}','asaas-prd:isolated') result`,
        )
      ).rows,
    ).toEqual([{ result: "historical_skipped" }]);
  } finally {
    await db.close();
  }
}, 30000);
