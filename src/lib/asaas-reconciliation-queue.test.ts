import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { expect, it } from "vitest";

it("new recovery queue includes completion-only failures, excludes manual/review/history and drains", async () => {
  const db = new PGlite();
  try {
    await db.exec(`CREATE TABLE products(id int,delivery_type text);
      CREATE TABLE orders(id int,environment text,created_at timestamptz,status text);
      CREATE TABLE order_items(id int,order_id int,product_id int,quantity int);
      CREATE TABLE order_item_deliveries(id int,order_item_id int,status text,environment text,secure_payload jsonb);
      CREATE TABLE payment_attempts(id int,order_id int,environment text,external_reference text,method text,status text,failure_reason text,created_at timestamptz);
      CREATE FUNCTION digital_delivery_complete(jsonb,int) RETURNS boolean LANGUAGE sql AS 'SELECT true';
      INSERT INTO products VALUES(1,'digital_stock'),(2,'manual');
      INSERT INTO orders VALUES(1,'production','2026-10-10','delivered'),(2,'production','2026-10-10','awaiting_delivery'),(3,'production','2026-10-10','awaiting_payment'),(4,'production','2026-10-08','awaiting_payment');
      INSERT INTO order_items VALUES(1,1,1,1),(2,2,2,1);
      INSERT INTO order_item_deliveries VALUES(1,1,'delivered','production','{"value":"isolated"}');
      INSERT INTO payment_attempts VALUES(1,1,'production','asaas-prd:p1','pix','confirmed',NULL,'2026-10-10'),(2,2,'production','asaas-prd:p2','pix','confirmed',NULL,'2026-10-10'),(3,3,'production','asaas-prd:p3','pix','pending','Asaas: pagamento sem prova temporal','2026-10-10'),(4,4,'production','asaas-prd:p4','pix','pending',NULL,'2026-10-08');`);
    await db.exec(
      readFileSync(
        new URL(
          "../../.lovable/migrate-external-project/drizzle-source/0017_asaas_reconcile_registered_content_completion.sql",
          import.meta.url,
        ),
        "utf8",
      ),
    );
    expect((await db.query("select id from asaas_prd_recovery_candidates(4)")).rows).toEqual([
      { id: 1 },
    ]);
    await db.exec("update orders set status='completed' where id=1");
    expect((await db.query("select id from asaas_prd_recovery_candidates(4)")).rows).toEqual([]);
    await db.exec(
      "update payment_attempts set failure_reason=NULL,external_reference='asaas-prd-pending:3' where id=3",
    );
    expect((await db.query("select id from asaas_prd_recovery_candidates(4)")).rows).toEqual([
      { id: 3 },
    ]);
  } finally {
    await db.close();
  }
}, 30000);
