import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { describe, expect, it } from "vitest";

// Banco isolado em memória: nada do estoque real é lido ou alterado aqui.
// Cobre a leitura da data de criação da BM (3 formatos + datas inválidas),
// a ordem de entrega (fornecedor recebe as recentes, cliente final as antigas,
// sem data por último) e a separação entre produção e Sandbox.

const BATCH_PROD = "00000000-0000-0000-0000-0000000000b1";
const BATCH_SANDBOX = "00000000-0000-0000-0000-0000000000b2";
const USER_SUP = "00000000-0000-0000-0000-0000000000d1";
const USER_FIN = "00000000-0000-0000-0000-0000000000d2";
const ORDER_SUP = "00000000-0000-0000-0000-0000000000e1";
const ORDER_FIN = "00000000-0000-0000-0000-0000000000e2";
const ORDER_SB = "00000000-0000-0000-0000-0000000000e3";

const MIGRATIONS = [
  "../../.lovable/migrate-external-project/drizzle-source/0042_bm_age_delivery_order.sql",
  "../../.lovable/migrate-external-project/drizzle-source/0043_bm_created_on_numeric_date_formats.sql",
];

const SCHEMA = `
  CREATE TABLE products(id integer PRIMARY KEY, delivery_type text, stock integer DEFAULT 0, is_sandbox boolean DEFAULT false);
  CREATE TABLE inventory_batches(id uuid PRIMARY KEY, product_id integer, status text, environment text);
  CREATE TABLE inventory_items(id uuid PRIMARY KEY, batch_id uuid, product_id integer, status text, secret_payload jsonb, created_at timestamptz, reserved_until timestamptz, sold_order_item_id uuid);
  CREATE TABLE inventory_reservations(inventory_item_id uuid UNIQUE, order_id uuid, status text, expires_at timestamptz);
  CREATE TABLE inventory_movements(inventory_item_id uuid, product_id integer, batch_id uuid, from_status text, to_status text, order_id uuid, reason text);
  CREATE TABLE orders(id uuid PRIMARY KEY, environment text, user_id uuid);
  CREATE TABLE supplier_profiles(user_id uuid PRIMARY KEY, active boolean);
`;

// Espelho do gatilho guard_inventory_environment do banco real (BEFORE INSERT em inventory_items).
const GUARD = `
  CREATE OR REPLACE FUNCTION guard_inventory_environment() RETURNS trigger
  LANGUAGE plpgsql SECURITY DEFINER SET search_path TO public
  AS $g$
  DECLARE v_sb boolean; v_env text;
  BEGIN
    IF NEW.batch_id IS NULL THEN RETURN NEW; END IF;
    SELECT is_sandbox INTO v_sb FROM public.products WHERE id = NEW.product_id;
    SELECT environment INTO v_env FROM public.inventory_batches WHERE id = NEW.batch_id;
    IF coalesce(v_sb,false) <> (v_env = 'sandbox') THEN RAISE EXCEPTION 'INVENTORY_ENVIRONMENT_MISMATCH'; END IF;
    RETURN NEW;
  END $g$;
  CREATE TRIGGER guard_inventory_environment BEFORE INSERT ON inventory_items FOR EACH ROW EXECUTE FUNCTION guard_inventory_environment();
`;

async function setup() {
  const db = new PGlite();
  await db.exec(SCHEMA);
  for (const file of MIGRATIONS) {
    // PGlite não tem os papéis anon/authenticated do banco publicado.
    await db.exec(readFileSync(new URL(file, import.meta.url), "utf8").replace(/^REVOKE.*$/gm, ""));
  }
  await db.exec(GUARD);
  await db.exec(`
    INSERT INTO products VALUES (1, 'digital_stock', 0, false), (2, 'digital_stock', 0, true);
    INSERT INTO inventory_batches VALUES ('${BATCH_PROD}', 1, 'active', 'production'), ('${BATCH_SANDBOX}', 2, 'active', 'sandbox');
    INSERT INTO orders VALUES ('${ORDER_SUP}', 'production', '${USER_SUP}'), ('${ORDER_FIN}', 'production', '${USER_FIN}'), ('${ORDER_SB}', 'sandbox', '${USER_FIN}');
    INSERT INTO supplier_profiles VALUES ('${USER_SUP}', true);
  `);
  const units: Array<[number, string, string, number]> = [
    [1, BATCH_PROD, "BM-A|criada 03/06/2026", 1],
    [1, BATCH_PROD, "BM-B|criada 2026-05-11", 2],
    [1, BATCH_PROD, "BM-C|criada 3 de jun de 2026", 3],
    [1, BATCH_PROD, "BM-D|sem data", 4],
    [1, BATCH_PROD, "BM-E|criada 32/02/2026", 5],
    [1, BATCH_PROD, "BM-F|criada 2026-02-30", 6],
    [2, BATCH_SANDBOX, "BM-S1|criada 03/06/2026", 1],
    [2, BATCH_SANDBOX, "BM-S2|sem data", 2],
  ];
  for (const [product, batch, value, offset] of units) {
    await db.query(
      "INSERT INTO inventory_items VALUES (gen_random_uuid(), $2, $1, 'available', jsonb_build_object('value', $3::text), now() + $4 * interval '1 ms', NULL, NULL)",
      [product, batch, value, offset],
    );
  }
  return db;
}

function label(value: string) {
  return value.split("|")[0] ?? value;
}

async function takeOne(db: PGlite, product: number, order: string): Promise<string> {
  const before = new Set(
    (
      await db.query<{ id: string }>(
        "SELECT id::text id FROM inventory_items WHERE status='reserved'",
      )
    ).rows.map((r) => r.id),
  );
  await db.query("SELECT reserve_inventory_items_service($1, 1, $2, 20)", [product, order]);
  const after = await db.query<{ id: string; v: string }>(
    "SELECT id::text id, secret_payload->>'value' v FROM inventory_items WHERE status='reserved'",
  );
  const picked = after.rows.filter((r) => !before.has(r.id));
  expect(picked).toHaveLength(1);
  const value = picked[0]?.v;
  if (!value) throw new Error("nenhuma unidade foi reservada");
  return label(value);
}

describe("data de criação da BM nos três formatos", () => {
  it("lê 03/06/2026, 2026-06-03 e '3 de jun de 2026' como a mesma data", async () => {
    const db = await setup();
    const cases: Array<[string, string | null]> = [
      ["BM|3 de jun de 2026", "2026-06-03"],
      ["BM|3 de junho de 2026", "2026-06-03"],
      ["BM|03/06/2026", "2026-06-03"],
      ["BM|3/6/2026", "2026-06-03"],
      ["BM|2026-06-03", "2026-06-03"],
      ["BM|11/05/2026", "2026-05-11"],
      ["BM|2026-05-11", "2026-05-11"],
      ["Data de criação: 28/02/2024", "2024-02-28"],
      ["criada em 2024-02-28 10:30", "2024-02-28"],
      ["BM|29/02/2024", "2024-02-29"],
    ];
    for (const [value, expected] of cases) {
      const rows = await db.query<{ d: string | null }>(
        "SELECT public.inventory_unit_created_on(jsonb_build_object('value', $1::text))::text d",
        [value],
      );
      expect(rows.rows[0]?.d, value).toBe(expected);
    }
    await db.exec("SELECT 1");
    await db.close();
  });

  it("trata data inválida, ano impossível ou ausência de data como sem data", async () => {
    const db = await setup();
    const bad: string[] = [
      "BM|32/02/2026",
      "BM|31/04/2026",
      "BM|13/13/2026",
      "BM|00/00/0000",
      "BM|2026-02-30",
      "BM|2025-02-29",
      "BM|2026-13-01",
      "BM|2026-00-10",
      "BM|03/06/1200",
      "BM|03/06/20260",
      "BM|senha 12/34/5678",
      "BM|3 de foo de 2026",
      "BM|sem data aqui",
      "BM|",
      "BM|1 de jan de",
    ];
    for (const value of bad) {
      const rows = await db.query<{ d: string | null }>(
        "SELECT public.inventory_unit_created_on(jsonb_build_object('value', $1::text))::text d",
        [value],
      );
      expect(rows.rows[0]?.d, value).toBeNull();
    }
    const nullPayload = await db.query<{ d: string | null }>(
      "SELECT public.inventory_unit_created_on(NULL::jsonb)::text d",
    );
    expect(nullPayload.rows[0]?.d).toBeNull();
    await db.close();
  });
});

describe("ordem de entrega pela idade da BM", () => {
  it("cliente final recebe as mais antigas primeiro e as sem data por último", async () => {
    const db = await setup();
    const picked: string[] = [];
    for (let n = 0; n < 6; n++) picked.push(await takeOne(db, 1, ORDER_FIN));
    expect(picked).toEqual(["BM-B", "BM-A", "BM-C", "BM-D", "BM-E", "BM-F"]);
    await db.close();
  });

  it("fornecedor recebe as mais recentes primeiro e as sem data por último", async () => {
    const db = await setup();
    const picked: string[] = [];
    for (let n = 0; n < 6; n++) picked.push(await takeOne(db, 1, ORDER_SUP));
    expect(picked).toEqual(["BM-A", "BM-C", "BM-B", "BM-D", "BM-E", "BM-F"]);
    await db.close();
  });
});

describe("separação entre produção e Sandbox", () => {
  it("impede unidade de produto real em lote Sandbox e de produto Sandbox em lote de produção", async () => {
    const db = await setup();
    await expect(
      db.query(
        "INSERT INTO inventory_items VALUES (gen_random_uuid(), $1, 1, 'available', jsonb_build_object('value','X'), now(), NULL, NULL)",
        [BATCH_SANDBOX],
      ),
    ).rejects.toThrow("INVENTORY_ENVIRONMENT_MISMATCH");
    await expect(
      db.query(
        "INSERT INTO inventory_items VALUES (gen_random_uuid(), $1, 2, 'available', jsonb_build_object('value','Y'), now(), NULL, NULL)",
        [BATCH_PROD],
      ),
    ).rejects.toThrow("INVENTORY_ENVIRONMENT_MISMATCH");
    await db.close();
  });

  it("pedido Sandbox usa só unidades do lote Sandbox e não toca no estoque de produção", async () => {
    const db = await setup();
    const prodBefore = await db.query<{ n: number }>(
      "SELECT count(*)::int n FROM inventory_items i JOIN inventory_batches b ON b.id=i.batch_id WHERE b.environment='production' AND i.status<>'available'",
    );
    expect(prodBefore.rows[0]?.n).toBe(0);
    const picked = [await takeOne(db, 2, ORDER_SB), await takeOne(db, 2, ORDER_SB)];
    expect(picked).toEqual(["BM-S1", "BM-S2"]);
    const reserved = await db.query<{ env: string; n: number }>(
      "SELECT b.environment env, count(*)::int n FROM inventory_reservations r JOIN inventory_items i ON i.id=r.inventory_item_id JOIN inventory_batches b ON b.id=i.batch_id WHERE r.order_id=$1 GROUP BY 1",
      [ORDER_SB],
    );
    expect(reserved.rows).toEqual([{ env: "sandbox", n: 2 }]);
    const prodAfter = await db.query<{ n: number }>(
      "SELECT count(*)::int n FROM inventory_items i JOIN inventory_batches b ON b.id=i.batch_id WHERE b.environment='production' AND i.status<>'available'",
    );
    expect(prodAfter.rows[0]?.n).toBe(0);
    await db.close();
  });

  it("pedido de produção usa só unidades do lote de produção", async () => {
    const db = await setup();
    const picked = [await takeOne(db, 1, ORDER_FIN), await takeOne(db, 1, ORDER_FIN)];
    expect(picked).toEqual(["BM-B", "BM-A"]);
    const reserved = await db.query<{ env: string; n: number }>(
      "SELECT b.environment env, count(*)::int n FROM inventory_reservations r JOIN inventory_items i ON i.id=r.inventory_item_id JOIN inventory_batches b ON b.id=i.batch_id WHERE r.order_id=$1 GROUP BY 1",
      [ORDER_FIN],
    );
    expect(reserved.rows).toEqual([{ env: "production", n: 2 }]);
    const sandbox = await db.query<{ n: number }>(
      "SELECT count(*)::int n FROM inventory_items i JOIN inventory_batches b ON b.id=i.batch_id WHERE b.environment='sandbox' AND i.status<>'available'",
    );
    expect(sandbox.rows[0]?.n).toBe(0);
    await db.close();
  });
});
