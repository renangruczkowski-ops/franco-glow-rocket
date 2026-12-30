import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { describe, expect, it, vi } from "vitest";

const buyerDb = vi.hoisted(() => ({ from: vi.fn(), rpc: vi.fn() }));
vi.mock("@/integrations/supabase/client.server", () => ({ supabaseAdmin: buyerDb }));
import { readOrderDeliveries } from "./order-delivery.server";

// Real PostgreSQL functions, isolated in memory: no hosted rows, provider or wallet calls.
async function database(completion = false) {
  const db = new PGlite();
  await db.exec(`
    CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role;
    CREATE SCHEMA private;
    CREATE TABLE products(id integer PRIMARY KEY, is_sandbox boolean, delivery_type text);
    CREATE TABLE orders(id uuid PRIMARY KEY, user_id uuid, status text, payment_status text, environment text, paid_at timestamptz, created_at timestamptz DEFAULT now());
    CREATE TABLE order_items(id uuid PRIMARY KEY, order_id uuid, product_id integer, quantity integer);
    CREATE TABLE payment_attempts(id uuid PRIMARY KEY, order_id uuid, external_reference text, environment text, status text, amount_cents bigint, failure_reason text);
    CREATE TABLE inventory_batches(id uuid PRIMARY KEY, product_id integer, environment text);
    CREATE TABLE inventory_items(id uuid PRIMARY KEY, batch_id uuid, product_id integer, status text, secret_payload jsonb, created_at timestamptz DEFAULT now(), sold_order_item_id uuid, delivered_at timestamptz, reserved_until timestamptz);
    CREATE TABLE inventory_reservations(inventory_item_id uuid, order_id uuid, status text, expires_at timestamptz);
    CREATE TABLE order_item_deliveries(id uuid DEFAULT gen_random_uuid(), order_item_id uuid UNIQUE, status text, secure_payload jsonb, environment text, inventory_item_id uuid, available_at timestamptz, delivered_at timestamptz);
    CREATE TABLE inventory_movements(inventory_item_id uuid, product_id integer, batch_id uuid, from_status text, to_status text, order_id uuid, reason text);
    CREATE TABLE order_events(order_id uuid, event_type text, from_status text, to_status text, description text);
  `);
  const original = readFileSync(
    new URL(
      "../../.lovable/migrate-external-project/drizzle-source/0007_digital_delivery_content_quantity.sql",
      import.meta.url,
    ),
    "utf8",
  );
  await db.exec(original.split("CREATE OR REPLACE FUNCTION private.create_sandbox_order")[0] ?? "");
  await db.exec(
    readFileSync(
      new URL(
        "../../.lovable/migrate-external-project/drizzle-source/0009_digital_delivery_safe_retry_content.sql",
        import.meta.url,
      ),
      "utf8",
    ),
  );
  await db.exec(
    readFileSync(
      new URL(
        "../../.lovable/migrate-external-project/drizzle-source/0010_digital_delivery_completion_guard.sql",
        import.meta.url,
      ),
      "utf8",
    ),
  );
  await db.exec(
    readFileSync(
      new URL(
        "../../.lovable/migrate-external-project/drizzle-source/0011_sicoob_retry_original_digital_units.sql",
        import.meta.url,
      ),
      "utf8",
    ),
  );
  if (completion)
    for (const file of [
      "0012_automatic_digital_order_completion.sql",
      "0013_digital_completion_after_content_registration.sql",
      "0014_digital_completion_idempotent_event.sql",
    ])
      await db.exec(
        readFileSync(
          new URL(
            `../../.lovable/migrate-external-project/drizzle-source/${file}`,
            import.meta.url,
          ),
          "utf8",
        ),
      );
  return db;
}
const order = "00000000-0000-0000-0000-000000000001";
const item = "00000000-0000-0000-0000-000000000002";
const batch = "00000000-0000-0000-0000-000000000003";

describe("BM complete lines isolated", () => {
  it("reserves and delivers four of six whole BM lines, persists and rejects another buyer", async () => {
    const db = await database(true);
    const owner = "00000000-0000-0000-0000-000000000004";
    const otherOrder = "00000000-0000-0000-0000-000000000005";
    const lines = Array.from({ length: 6 }, (_, i) => {
      const n = i + 1;
      return `ID-BM-00${n}|EMPRESA-${n}|LINK-FICTICIO-${n}A|LINK-FICTICIO-${n}B|CAMPO-EXTRA-${n}`;
    });
    try {
      // Load the actual reservation and stock-count trigger, not a test reimplementation.
      await db.exec(
        "ALTER TABLE products ADD COLUMN stock integer DEFAULT 0; ALTER TABLE inventory_reservations ADD UNIQUE(inventory_item_id);",
      );
      const reservation = readFileSync(
        new URL(
          "../../supabase/migrations/20260920042242_2ab3ba0a-e725-460f-8501-1b02843e42e0.sql",
          import.meta.url,
        ),
        "utf8",
      );
      await db.exec(
        reservation.slice(
          reservation.indexOf("CREATE OR REPLACE FUNCTION public.reserve_inventory_items_service"),
          reservation.indexOf(
            "CREATE OR REPLACE FUNCTION public.expire_inventory_reservations_service",
          ),
        ),
      );
      const stock = readFileSync(
        new URL(
          "../../supabase/migrations/20261005021943_69268cf0-7b2b-4797-89aa-9db5e0594e64.sql",
          import.meta.url,
        ),
        "utf8",
      );
      await db.exec(
        stock.split("CREATE OR REPLACE FUNCTION public.notify_order_delivered")[0] ?? "",
      );
      await db.exec(`INSERT INTO products(id,is_sandbox,delivery_type) VALUES(1,true,'digital_stock');
        INSERT INTO orders(id,user_id,status,payment_status,environment) VALUES('${order}','${owner}','awaiting_payment','pending','sandbox'),('${otherOrder}',NULL,'awaiting_payment','pending','sandbox');
        INSERT INTO order_items VALUES('${item}','${order}',1,4);
        INSERT INTO inventory_batches VALUES('${batch}',1,'sandbox');
        INSERT INTO payment_attempts VALUES(gen_random_uuid(),'${order}','sicoob:bm-isolated','sandbox','pending',500,NULL);`);
      for (const [index, line] of lines.entries()) {
        await db.query(
          "INSERT INTO inventory_items(id,batch_id,product_id,status,secret_payload,created_at) VALUES(gen_random_uuid(),$1,1,'available',$2::jsonb,now()+$3*interval '1 second')",
          [batch, JSON.stringify({ value: line }), index],
        );
      }
      expect((await db.query("SELECT stock FROM products WHERE id=1")).rows).toEqual([
        { stock: 6 },
      ]);
      await db.query(`SELECT reserve_inventory_items_service(1,4,'${order}',4)`);
      const reserved = (
        await db.query<{ id: string }>(
          "SELECT id FROM inventory_items WHERE status='reserved' ORDER BY created_at,id",
        )
      ).rows.map((u) => u.id);
      expect(reserved).toHaveLength(4);
      expect((await db.query("SELECT stock FROM products WHERE id=1")).rows).toEqual([
        { stock: 2 },
      ]);
      await expect(
        db.query(`SELECT reserve_inventory_items_service(1,3,'${otherOrder}',4)`),
      ).rejects.toThrow("Estoque insuficiente");
      expect(
        (
          await db.query(
            `SELECT count(*)::int n FROM inventory_reservations WHERE order_id='${otherOrder}'`,
          )
        ).rows,
      ).toEqual([{ n: 0 }]);
      await db.query(
        `SELECT private.pix_confirm_order('${order}','sicoob:bm-isolated',500,'CONCLUIDA')`,
      );
      const saved = (
        await db.query<{
          id: string;
          secure_payload: {
            value: string;
            units: Array<{ inventory_item_id: string; value: string }>;
          };
        }>("SELECT id,secure_payload FROM order_item_deliveries")
      ).rows;
      expect(saved[0]?.secure_payload.units.map((u) => u.inventory_item_id)).toEqual(reserved);
      expect(saved[0]?.secure_payload.units.map((u) => u.value)).toEqual(lines.slice(0, 4));
      expect(saved[0]?.secure_payload.value).toBe(lines.slice(0, 4).join("\n\n"));
      expect(new Set(saved[0]?.secure_payload.units.map((u) => u.value.split("|")[0])).size).toBe(
        4,
      );
      // The real owner-authorized reader uses this adapter to read the isolated SQL rows.
      buyerDb.from.mockImplementation((table: string) => {
        const filters: Record<string, unknown> = {};
        const execute = async () => {
          let data: unknown;
          if (table === "orders")
            data = (await db.query("SELECT * FROM orders WHERE id=$1", [filters["id"]])).rows[0];
          else if (table === "order_items")
            data = (
              await db.query(
                "SELECT *, 'BM fictícia' AS product_name, jsonb_build_object('delivery_type','digital_stock') AS products FROM order_items WHERE order_id=$1",
                [filters["order_id"]],
              )
            ).rows;
          else if (table === "order_item_deliveries")
            data = (
              await db.query(
                `SELECT d.*, jsonb_build_object('status',i.status,'sold_order_item_id',i.sold_order_item_id,'batch_id',i.batch_id,'inventory_batches',jsonb_build_object('environment',b.environment)) AS inventory_items FROM order_item_deliveries d JOIN inventory_items i ON i.id=d.inventory_item_id JOIN inventory_batches b ON b.id=i.batch_id WHERE d.order_item_id=ANY($1::uuid[])`,
                [filters["order_item_id"]],
              )
            ).rows;
          else if (table === "inventory_items")
            data = (
              await db.query(
                "SELECT i.*,jsonb_build_object('environment',b.environment) AS inventory_batches FROM inventory_items i JOIN inventory_batches b ON b.id=i.batch_id WHERE sold_order_item_id=ANY($1::uuid[])",
                [filters["sold_order_item_id"]],
              )
            ).rows;
          else throw new Error(`Unexpected isolated read: ${table}`);
          return { data, error: null };
        };
        const chain = {
          select: () => chain,
          eq: (key: string, value: unknown) => {
            filters[key] = value;
            return chain;
          },
          in: (key: string, value: unknown) => {
            filters[key] = value;
            return execute();
          },
          maybeSingle: execute,
          then: (resolve: (value: unknown) => unknown, reject: (reason: unknown) => unknown) =>
            execute().then(resolve, reject),
        };
        return chain;
      });
      const firstRead = await readOrderDeliveries(order, owner);
      expect(firstRead.allowed).toBe(true);
      expect(firstRead.items[0]?.value).toBe(lines.slice(0, 4).join("\n\n"));
      expect(firstRead.items[0]?.status).toBe("delivered");
      await db.query(
        `SELECT private.pix_confirm_order('${order}','sicoob:bm-isolated',500,'CONCLUIDA')`,
      );
      await db.query(
        `SELECT sicoob_retry_digital_delivery_service('${order}','sicoob:bm-isolated')`,
      );
      expect(await readOrderDeliveries(order, owner)).toEqual(firstRead);
      expect((await db.query("SELECT id,secure_payload FROM order_item_deliveries")).rows).toEqual(
        saved,
      );
      expect(
        (await db.query("SELECT status,payment_status FROM orders WHERE id=$1", [order])).rows,
      ).toEqual([{ status: "completed", payment_status: "confirmed" }]);
      expect((await db.query("SELECT stock FROM products WHERE id=1")).rows).toEqual([
        { stock: 2 },
      ]);
      expect(
        (
          await db.query(
            "SELECT secret_payload->>'value' AS value FROM inventory_items WHERE status='available' ORDER BY created_at,id",
          )
        ).rows,
      ).toEqual(lines.slice(4).map((value) => ({ value })));
      expect(
        (
          await db.query(
            "SELECT count(*)::int n FROM inventory_movements WHERE to_status='reserved'",
          )
        ).rows,
      ).toEqual([{ n: 4 }]);
      expect(
        (await db.query("SELECT count(*)::int n FROM inventory_movements WHERE to_status='sold'"))
          .rows,
      ).toEqual([{ n: 4 }]);
      expect(
        (await db.query("SELECT count(*)::int n FROM order_events WHERE event_type='completed'"))
          .rows,
      ).toEqual([{ n: 1 }]);
      buyerDb.from.mockClear();
      expect(await readOrderDeliveries(order, "another-buyer")).toEqual({
        allowed: false,
        items: [],
      });
      expect(buyerDb.from).toHaveBeenCalledTimes(1);
    } finally {
      buyerDb.from.mockReset();
      await db.close();
    }
  }, 30000);
});

describe("isolated PostgreSQL delivery — wallet and Sicoob confirmation simulation", () => {
  it.each([1, 3])(
    "delivers %i original units only once through each payment path",
    async (quantity) => {
      for (const method of ["wallet", "sicoob"]) {
        const db = await database();
        try {
          await db.exec(`INSERT INTO products VALUES(1,true,'digital_stock');
          INSERT INTO orders VALUES('${order}',NULL,'${method === "wallet" ? "processing" : "awaiting_payment"}','${method === "wallet" ? "confirmed" : "pending"}','sandbox',NULL);
          INSERT INTO order_items VALUES('${item}','${order}',1,${quantity});
          INSERT INTO inventory_batches VALUES('${batch}',1,'sandbox');
          INSERT INTO payment_attempts VALUES(gen_random_uuid(),'${order}','isolated-sicoob','sandbox','pending',500,NULL);
          INSERT INTO inventory_items(id,batch_id,product_id,status,secret_payload)
          SELECT gen_random_uuid(),'${batch}',1,'reserved',jsonb_build_object('value','FICTICIO '||n) FROM generate_series(1,${quantity}) n;
          INSERT INTO inventory_reservations SELECT id,'${order}','active' FROM inventory_items;`);
          const confirmation =
            method === "wallet"
              ? `SELECT public.deliver_inventory_item_service('${item}','sandbox')`
              : `SELECT private.pix_confirm_order('${order}','isolated-sicoob',500,'CONCLUIDA')`;
          await db.query(confirmation);
          const before = await db.query("SELECT id,secure_payload FROM order_item_deliveries");
          await db.query(confirmation);
          await db.query(`SELECT public.deliver_inventory_item_service('${item}','sandbox')`);
          expect(
            (await db.query("SELECT id,secure_payload FROM order_item_deliveries")).rows,
          ).toEqual(before.rows);
          expect(
            (await db.query("SELECT count(*)::int AS n FROM order_item_deliveries")).rows,
          ).toEqual([{ n: 1 }]);
          expect(
            (
              await db.query(
                "SELECT count(*)::int AS n FROM inventory_movements WHERE to_status='sold'",
              )
            ).rows,
          ).toEqual([{ n: quantity }]);
          expect(
            (await db.query("SELECT count(*)::int AS n FROM inventory_items WHERE status='sold'"))
              .rows,
          ).toEqual([{ n: quantity }]);
          expect(
            (
              await db.query(
                "SELECT count(*)::int AS n FROM inventory_reservations WHERE status='active'",
              )
            ).rows,
          ).toEqual([{ n: 0 }]);
          expect(
            (
              await db.query(
                `SELECT public.digital_delivery_complete(secure_payload,${quantity}) AS valid FROM order_item_deliveries`,
              )
            ).rows,
          ).toEqual([{ valid: true }]);
          if (method === "sicoob")
            expect(
              (
                await db.query(
                  "SELECT count(*)::int AS n FROM order_events WHERE event_type='payment_confirmed'",
                )
              ).rows,
            ).toEqual([{ n: 1 }]);
        } finally {
          await db.close();
        }
      }
    },
    30000,
  );
  it("rejects malformed or missing multi-unit arrays without throwing", async () => {
    const db = await database();
    try {
      expect(
        (
          await db.query(
            `SELECT public.digital_delivery_complete('{"value":"FICTICIO","units":{}}',3) AS valid`,
          )
        ).rows,
      ).toEqual([{ valid: false }]);
      expect(
        (
          await db.query(
            `SELECT public.digital_delivery_complete('{"value":"FICTICIO"}',3) AS valid`,
          )
        ).rows,
      ).toEqual([{ valid: false }]);
    } finally {
      await db.close();
    }
  });
  it("keeps a paid order pending if any reserved unit lacks valid content", async () => {
    const db = await database();
    try {
      await db.exec(`INSERT INTO products VALUES(1,true,'digital_stock');
        INSERT INTO orders VALUES('${order}',NULL,'awaiting_payment','pending','sandbox',NULL);
        INSERT INTO order_items VALUES('${item}','${order}',1,3);
        INSERT INTO inventory_batches VALUES('${batch}',1,'sandbox');
        INSERT INTO payment_attempts VALUES(gen_random_uuid(),'${order}','isolated-sicoob','sandbox','pending',500,NULL);
        INSERT INTO inventory_items(id,batch_id,product_id,status,secret_payload)
        SELECT gen_random_uuid(),'${batch}',1,'reserved',CASE WHEN n=3 THEN '{"message":"metadata only"}'::jsonb ELSE jsonb_build_object('value','FICTICIO '||n) END FROM generate_series(1,3) n;
        INSERT INTO inventory_reservations SELECT id,'${order}','active' FROM inventory_items;`);
      await db.query(
        `SELECT private.pix_confirm_order('${order}','isolated-sicoob',500,'CONCLUIDA')`,
      );
      await db.query(
        `SELECT private.pix_confirm_order('${order}','isolated-sicoob',500,'CONCLUIDA')`,
      );
      expect((await db.query("SELECT status,payment_status FROM orders")).rows).toEqual([
        { status: "awaiting_delivery", payment_status: "confirmed" },
      ]);
      expect((await db.query("SELECT count(*)::int AS n FROM order_item_deliveries")).rows).toEqual(
        [{ n: 0 }],
      );
      expect((await db.query("SELECT count(*)::int AS n FROM inventory_movements")).rows).toEqual([
        { n: 0 },
      ]);
      expect(
        (await db.query("SELECT count(*)::int AS n FROM inventory_items WHERE status='reserved'"))
          .rows,
      ).toEqual([{ n: 3 }]);
    } finally {
      await db.close();
    }
  });
  it.each([1, 3])(
    "recovers %i reserved units after missing content, preserves other units and manual delivery",
    async (quantity) => {
      const db = await database();
      try {
        await db.exec(`INSERT INTO products VALUES(1,true,'digital_stock'),(2,true,'manual');
        INSERT INTO orders(id,user_id,status,payment_status,environment,paid_at) VALUES('${order}',NULL,'awaiting_payment','pending','sandbox',NULL);
        INSERT INTO order_items VALUES('${item}','${order}',1,${quantity});
        INSERT INTO inventory_batches VALUES('${batch}',1,'sandbox');
        INSERT INTO payment_attempts VALUES(gen_random_uuid(),'${order}','sicoob:isolated','sandbox','pending',500,NULL);
        INSERT INTO inventory_items(id,batch_id,product_id,status,secret_payload) SELECT gen_random_uuid(),'${batch}',1,'reserved','{}' FROM generate_series(1,${quantity});
        INSERT INTO inventory_reservations(inventory_item_id,order_id,status) SELECT id,'${order}','active' FROM inventory_items;
        INSERT INTO inventory_items(id,batch_id,product_id,status,secret_payload) VALUES(gen_random_uuid(),'${batch}',1,'available','{"value":"NOT PURCHASED"}');`);
        await db.query(
          `SELECT private.pix_confirm_order('${order}','sicoob:isolated',500,'CONCLUIDA')`,
        );
        await db.query(
          `SELECT sicoob_retry_digital_delivery_service('${order}','sicoob:isolated')`,
        );
        expect((await db.query("SELECT status FROM orders")).rows).toEqual([
          { status: "awaiting_delivery" },
        ]);
        expect(
          (
            await db.query(
              "SELECT bool_and(expires_at='infinity'::timestamptz) AS held FROM inventory_reservations",
            )
          ).rows,
        ).toEqual([{ held: true }]);
        await db.exec(
          `UPDATE inventory_items SET secret_payload=jsonb_build_object('value','FICTICIO '||id) WHERE status='reserved'`,
        );
        await db.query(
          `SELECT sicoob_retry_digital_delivery_service('${order}','sicoob:isolated')`,
        );
        const first = await db.query("SELECT id,secure_payload FROM order_item_deliveries");
        await db.query(
          `SELECT private.pix_confirm_order('${order}','sicoob:isolated',500,'CONCLUIDA')`,
        );
        await db.query(
          `SELECT sicoob_retry_digital_delivery_service('${order}','sicoob:isolated')`,
        );
        expect(
          (await db.query("SELECT id,secure_payload FROM order_item_deliveries")).rows,
        ).toEqual(first.rows);
        expect((await db.query("SELECT status FROM orders")).rows).toEqual([
          { status: "delivered" },
        ]);
        expect((await db.query("SELECT count(*)::int AS n FROM inventory_movements")).rows).toEqual(
          [{ n: quantity }],
        );
        expect(
          (
            await db.query(
              "SELECT count(*)::int AS n FROM inventory_items WHERE status='available'",
            )
          ).rows,
        ).toEqual([{ n: 1 }]);
        expect(
          (
            await db.query(
              "SELECT count(*)::int AS n FROM order_events WHERE event_type='payment_confirmed'",
            )
          ).rows,
        ).toEqual([{ n: 1 }]);
        expect(
          (
            await db.query(
              `SELECT jsonb_array_length(secure_payload->'units') AS n FROM order_item_deliveries`,
            )
          ).rows,
        ).toEqual([{ n: quantity }]);
        await db.exec(
          `UPDATE orders SET status='awaiting_delivery'; INSERT INTO order_items VALUES(gen_random_uuid(),'${order}',2,1);`,
        );
        expect(
          (
            await db.query(
              `SELECT sicoob_retry_digital_delivery_service('${order}','sicoob:isolated') AS result`,
            )
          ).rows,
        ).toEqual([{ result: "awaiting_delivery" }]);
      } finally {
        await db.close();
      }
    },
    30000,
  );
});
describe("automatic completion isolated", () => {
  it.each([1, 3])(
    "completes %i units without reading, persists and is idempotent",
    async (quantity) => {
      const db = await database(true);
      try {
        await db.exec(`INSERT INTO products VALUES(1,true,'digital_stock');
 INSERT INTO orders VALUES('${order}',NULL,'awaiting_payment','pending','sandbox',NULL);
 INSERT INTO order_items VALUES('${item}','${order}',1,${quantity});
 INSERT INTO inventory_batches VALUES('${batch}',1,'sandbox');
 INSERT INTO payment_attempts VALUES(gen_random_uuid(),'${order}','sicoob:test','sandbox','pending',500,NULL);
 INSERT INTO inventory_items(id,batch_id,product_id,status,secret_payload) SELECT gen_random_uuid(),'${batch}',1,'reserved',jsonb_build_object('value','FICTICIO '||n) FROM generate_series(1,${quantity}) n;
 INSERT INTO inventory_reservations SELECT id,'${order}','active' FROM inventory_items;`);
        await db.query(
          `SELECT private.pix_confirm_order('${order}','sicoob:test',500,'CONCLUIDA')`,
        );
        expect((await db.query("SELECT status FROM orders")).rows).toEqual([
          { status: "completed" },
        ]);
        const saved = (await db.query("SELECT id,secure_payload FROM order_item_deliveries")).rows;
        await db.query(
          `SELECT private.pix_confirm_order('${order}','sicoob:test',500,'CONCLUIDA')`,
        );
        await db.query(`SELECT sicoob_retry_digital_delivery_service('${order}','sicoob:test')`);
        expect((await db.query("SELECT status FROM orders")).rows).toEqual([
          { status: "completed" },
        ]);
        expect(
          (await db.query("SELECT id,secure_payload FROM order_item_deliveries")).rows,
        ).toEqual(saved);
        expect((await db.query("SELECT count(*)::int AS n FROM inventory_movements")).rows).toEqual(
          [{ n: quantity }],
        );
        expect(
          (
            await db.query(
              "SELECT count(*)::int AS n FROM order_events WHERE event_type='completed'",
            )
          ).rows,
        ).toEqual([{ n: 1 }]);
      } finally {
        await db.close();
      }
    },
    30000,
  );
  it.each(["missing", "manual", "historical", "asaas"])(
    "preserves %s path",
    async (mode) => {
      const db = await database(true);
      try {
        await db.exec(`INSERT INTO products VALUES(1,true,'${mode === "manual" ? "manual" : "digital_stock"}');
 INSERT INTO orders VALUES('${order}',NULL,'awaiting_payment','pending','sandbox',NULL,${mode === "historical" ? "'2026-10-08'" : "now()"});
 INSERT INTO order_items VALUES('${item}','${order}',1,3);
 INSERT INTO inventory_batches VALUES('${batch}',1,'sandbox');
 INSERT INTO payment_attempts VALUES(gen_random_uuid(),'${order}','${mode === "asaas" ? "asaas:test" : "sicoob:test"}','sandbox','pending',500,NULL);
 INSERT INTO inventory_items(id,batch_id,product_id,status,secret_payload) SELECT gen_random_uuid(),'${batch}',1,'reserved',CASE WHEN ${mode === "missing" ? "true" : "false"} AND n=3 THEN '{}'::jsonb ELSE jsonb_build_object('value','FICTICIO '||n) END FROM generate_series(1,3) n;
 INSERT INTO inventory_reservations SELECT id,'${order}','active' FROM inventory_items;`);
        await db.query(
          `SELECT private.pix_confirm_order('${order}','${mode === "asaas" ? "asaas:test" : "sicoob:test"}',500,'CONCLUIDA')`,
        );
        expect((await db.query("SELECT status FROM orders")).rows).toEqual([
          { status: ["missing", "manual"].includes(mode) ? "awaiting_delivery" : "delivered" },
        ]);
        expect(
          (
            await db.query(
              "SELECT count(*)::int AS n FROM order_events WHERE event_type='completed'",
            )
          ).rows,
        ).toEqual([{ n: 0 }]);
      } finally {
        await db.close();
      }
    },
    30000,
  );
});

describe("lote em blocos rotulados — PostgreSQL isolado, dados fictícios", () => {
  it("14 blocos: 1 + 2 itens em ordem, sem repetir item, confirmação repetida sem nova baixa", async () => {
    const { splitInventoryUnits } = await import("./inventory-blocks");
    const raw = Array.from(
      { length: 14 },
      (_, i) =>
        `Produto: Perfil Fictício\nE-mail: item${i + 1}@example.com\nSenha: Senha  Fict#${i + 1}\nChave de configuração do 2FA: CHAVE ${i + 1}\nID Google: 000-${i + 1}`,
    ).join("\n\n\n");
    const lot = splitInventoryUnits(raw);
    expect(lot.format).toBe("blocks");
    expect(lot.invalid).toEqual([]);
    expect(lot.units).toHaveLength(14);
    const db = await database(true);
    const A = {
      order: "00000000-0000-0000-0000-0000000000a1",
      item: "00000000-0000-0000-0000-0000000000a2",
    };
    const B = {
      order: "00000000-0000-0000-0000-0000000000b1",
      item: "00000000-0000-0000-0000-0000000000b2",
    };
    try {
      await db.exec(
        "ALTER TABLE products ADD COLUMN stock integer DEFAULT 0; ALTER TABLE inventory_reservations ADD UNIQUE(inventory_item_id);",
      );
      const reservation = readFileSync(
        new URL(
          "../../supabase/migrations/20260920042242_2ab3ba0a-e725-460f-8501-1b02843e42e0.sql",
          import.meta.url,
        ),
        "utf8",
      );
      const fn = reservation.slice(
        reservation.indexOf("CREATE OR REPLACE FUNCTION public.reserve_inventory_items_service"),
        reservation.indexOf(
          "CREATE OR REPLACE FUNCTION public.expire_inventory_reservations_service",
        ),
      );
      expect(fn).toContain("FOR UPDATE SKIP LOCKED");
      await db.exec(fn);
      const stock = readFileSync(
        new URL(
          "../../supabase/migrations/20261005021943_69268cf0-7b2b-4797-89aa-9db5e0594e64.sql",
          import.meta.url,
        ),
        "utf8",
      );
      await db.exec(
        stock.split("CREATE OR REPLACE FUNCTION public.notify_order_delivered")[0] ?? "",
      );
      await db.exec(`INSERT INTO products(id,is_sandbox,delivery_type) VALUES(1,true,'digital_stock');
        INSERT INTO orders(id,user_id,status,payment_status,environment) VALUES('${A.order}',NULL,'awaiting_payment','pending','sandbox'),('${B.order}',NULL,'awaiting_payment','pending','sandbox');
        INSERT INTO order_items VALUES('${A.item}','${A.order}',1,1),('${B.item}','${B.order}',1,2);
        INSERT INTO inventory_batches VALUES('${batch}',1,'sandbox');
        INSERT INTO payment_attempts VALUES(gen_random_uuid(),'${A.order}','ref-a','sandbox','pending',500,NULL),(gen_random_uuid(),'${B.order}','ref-b','sandbox','pending',1000,NULL);`);
      // Mesmo padrão da importação: horários crescentes preservam a ordem de cadastro.
      for (const [i, value] of lot.units.entries())
        await db.query(
          "INSERT INTO inventory_items(id,batch_id,product_id,status,secret_payload,created_at) VALUES(gen_random_uuid(),$1,1,'available',$2::jsonb,'2026-01-01'::timestamptz+$3*interval '1 millisecond')",
          [batch, JSON.stringify({ value }), i],
        );
      expect((await db.query("SELECT stock FROM products")).rows).toEqual([{ stock: 14 }]);
      await db.query(`SELECT reserve_inventory_items_service(1,1,'${A.order}',4)`);
      await db.query(`SELECT reserve_inventory_items_service(1,2,'${B.order}',4)`);
      const overlap = await db.query<{ n: number }>(
        "SELECT count(*)::int n FROM (SELECT inventory_item_id FROM inventory_reservations GROUP BY 1 HAVING count(DISTINCT order_id)>1) x",
      );
      expect(overlap.rows[0]?.n).toBe(0);
      await db.query(`SELECT private.pix_confirm_order('${A.order}','ref-a',500,'CONCLUIDA')`);
      await db.query(`SELECT private.pix_confirm_order('${B.order}','ref-b',1000,'CONCLUIDA')`);
      const snap = async () =>
        (
          await db.query<{
            order_item_id: string;
            secure_payload: { value: string; units?: Array<{ value: string }> };
          }>(
            "SELECT order_item_id,secure_payload FROM order_item_deliveries ORDER BY order_item_id",
          )
        ).rows;
      const first = await snap();
      expect(first.find((r) => r.order_item_id === A.item)?.secure_payload.value).toBe(
        lot.units[0],
      );
      expect(
        first.find((r) => r.order_item_id === B.item)?.secure_payload.units?.map((u) => u.value),
      ).toEqual(lot.units.slice(1, 3));
      expect((await db.query("SELECT stock FROM products")).rows).toEqual([{ stock: 11 }]);
      await db.query(`SELECT private.pix_confirm_order('${A.order}','ref-a',500,'CONCLUIDA')`);
      await db.query(`SELECT private.pix_confirm_order('${B.order}','ref-b',1000,'CONCLUIDA')`);
      expect(await snap()).toEqual(first);
      expect((await db.query("SELECT stock FROM products")).rows).toEqual([{ stock: 11 }]);
      expect(
        (await db.query("SELECT count(*)::int n FROM inventory_items WHERE status='sold'")).rows,
      ).toEqual([{ n: 3 }]);
      expect(
        (await db.query("SELECT count(*)::int n FROM inventory_movements WHERE to_status='sold'"))
          .rows,
      ).toEqual([{ n: 3 }]);
      expect(
        (
          await db.query(
            "SELECT secret_payload->>'value' v FROM inventory_items WHERE status='available' ORDER BY created_at LIMIT 1",
          )
        ).rows,
      ).toEqual([{ v: lot.units[3] }]);
    } finally {
      await db.close();
    }
  }, 30000);
});
