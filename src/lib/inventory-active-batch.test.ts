import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { describe, expect, it } from "vitest";

// Isolated in-memory PostgreSQL: reproduces order #40 (leftover unit in a closed batch).
describe("reservation uses only active batches", () => {
  it("delivers the exact block of the reserved item from the active batch and decrements once", async () => {
    const db = new PGlite();
    await db.exec(
      `
      CREATE TABLE products(id integer PRIMARY KEY, delivery_type text, stock integer DEFAULT 0);
      CREATE TABLE inventory_batches(id uuid PRIMARY KEY, product_id integer, status text);
      CREATE TABLE inventory_items(id uuid PRIMARY KEY, batch_id uuid, product_id integer, status text, secret_payload jsonb, created_at timestamptz, reserved_until timestamptz);
      CREATE TABLE inventory_reservations(inventory_item_id uuid UNIQUE, order_id uuid, status text, expires_at timestamptz);
      CREATE TABLE inventory_movements(inventory_item_id uuid, product_id integer, batch_id uuid, from_status text, to_status text, order_id uuid, reason text);
      CREATE TRIGGER x AFTER INSERT ON products FOR EACH ROW EXECUTE FUNCTION suppress_redundant_updates_trigger();
    `.replace(/CREATE TRIGGER x[^;]+;/, ""),
    );
    await db.exec(
      readFileSync(
        new URL(
          "../../.lovable/migrate-external-project/drizzle-source/0021_reserve_only_active_batches.sql",
          import.meta.url,
        ),
        "utf8",
      ),
    );
    await db.exec(`CREATE TRIGGER s AFTER INSERT OR UPDATE OR DELETE ON inventory_items FOR EACH ROW EXECUTE FUNCTION sync_product_stock_from_inventory();
      INSERT INTO products(id,delivery_type) VALUES(1,'digital_stock');
      INSERT INTO inventory_batches VALUES('00000000-0000-0000-0000-0000000000a1',1,'closed'),('00000000-0000-0000-0000-0000000000a2',1,'active');
      INSERT INTO inventory_items VALUES(gen_random_uuid(),'00000000-0000-0000-0000-0000000000a1',1,'available','{"value":"TESTE-PROD-005|antigo"}',now()-interval '4 days',NULL);`);
    for (let n = 1; n <= 14; n++) {
      const block = `Produto: GMAIL TESTE — LOTE FICTÍCIO\nE-mail: teste${String(n).padStart(2, "0")}@example.com\nSenha: Teste!${n}\nChave de configuração do 2FA: CHAVE-${n}\nID Google: 000-000-${n}`;
      await db.query(
        "INSERT INTO inventory_items VALUES(gen_random_uuid(),'00000000-0000-0000-0000-0000000000a2',1,'available',$1::jsonb,now()+$2*interval '1 ms',NULL)",
        [JSON.stringify({ value: block }), n],
      );
    }
    expect((await db.query("SELECT stock FROM products")).rows).toEqual([{ stock: 14 }]);
    await db.query(
      "SELECT reserve_inventory_items_service(1,1,'00000000-0000-0000-0000-000000000040',4)",
    );
    const r = (
      await db.query<{ v: string }>(
        "SELECT i.secret_payload->>'value' v FROM inventory_reservations r JOIN inventory_items i ON i.id=r.inventory_item_id",
      )
    ).rows;
    expect(r).toHaveLength(1);
    expect(r[0]?.v).toContain("E-mail: teste01@example.com");
    expect(r[0]?.v).not.toContain("TESTE-PROD-005");
    expect((await db.query("SELECT stock FROM products")).rows).toEqual([{ stock: 13 }]);
    await db.exec("UPDATE inventory_batches SET status='paused' WHERE status='active'");
    expect((await db.query("SELECT stock FROM products")).rows).toEqual([{ stock: 0 }]);
    await expect(
      db.query("SELECT reserve_inventory_items_service(1,1,gen_random_uuid(),4)"),
    ).rejects.toThrow("Estoque insuficiente");
    await db.exec(
      "UPDATE inventory_batches SET status='active' WHERE id='00000000-0000-0000-0000-0000000000a2'",
    );
    expect((await db.query("SELECT stock FROM products")).rows).toEqual([{ stock: 13 }]);
    expect(
      (await db.query("SELECT count(*)::int n FROM inventory_items WHERE status='reserved'")).rows,
    ).toEqual([{ n: 1 }]);
  });
});
