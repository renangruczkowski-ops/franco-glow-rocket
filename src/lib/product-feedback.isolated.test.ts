import { readFileSync, readdirSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { beforeAll, describe, expect, it } from "vitest";

// Banco embutido e descartável: aplica as duas migrações reais de avaliações/perguntas e
// confere permissões efetivas por papel. Nenhuma conexão externa.
const A = "11111111-1111-4111-8111-111111111111";
const B = "22222222-2222-4222-8222-222222222222";
const ORDER_OK = "00000000-0000-4000-8000-0000000000a1";
const ORDER_SANDBOX = "00000000-0000-4000-8000-0000000000a2";
const mig = (prefix: string) =>
  readFileSync(
    `.lovable/migrate-external-project/drizzle-source/${readdirSync(".lovable/migrate-external-project/drizzle-source").find((f) => f.startsWith(prefix))}`,
    "utf8",
  ).replace(/--> statement-breakpoint/g, "");

let pg: PGlite;
async function as(role: "anon" | "authenticated" | "service_role", sub: string, sql: string) {
  await pg.exec(
    `RESET ROLE; SELECT set_config('request.jwt.claim.sub', '${sub}', false); SET ROLE ${role};`,
  );
  try {
    return await pg.query<Record<string, unknown>>(sql);
  } finally {
    await pg.exec("RESET ROLE");
  }
}

beforeAll(async () => {
  pg = new PGlite();
  await pg.exec(`
    CREATE ROLE anon NOLOGIN; CREATE ROLE authenticated NOLOGIN; CREATE ROLE service_role NOLOGIN BYPASSRLS;
    CREATE SCHEMA auth; CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$ SELECT nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
    GRANT USAGE ON SCHEMA auth, public TO anon, authenticated, service_role;
    -- Reproduz os privilégios padrão amplos do banco hospedado.
    ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON TABLES TO anon, authenticated, service_role;
    CREATE TABLE products(id bigint PRIMARY KEY, name text, platform text, description text, price_cents int, compare_at_cents int, stock int, attributes jsonb, updated_at timestamptz, active bool, visible bool, archived_at timestamptz, category text, category_id uuid, gallery text[] DEFAULT '{}');
    CREATE TABLE product_categories(id uuid PRIMARY KEY, slug text, name text, description text, icon_key text, sort_order int, previous_slugs text[], active bool, visible bool);
    CREATE TABLE product_images(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), product_id int, url text, sort_order int, created_at timestamptz DEFAULT now());
    CREATE TABLE orders(id uuid PRIMARY KEY, user_id uuid, environment text, payment_status text, status text, benefit_snapshot jsonb DEFAULT '{}');
    CREATE TABLE order_items(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), order_id uuid, product_id bigint);
    INSERT INTO products(id, name) VALUES (1, 'P');
    INSERT INTO orders VALUES ('${ORDER_OK}', '${A}', 'production', 'confirmed', 'delivered', '{}'), ('${ORDER_SANDBOX}', '${B}', 'sandbox', 'confirmed', 'delivered', '{}');
    INSERT INTO order_items(order_id, product_id) VALUES ('${ORDER_OK}', 1), ('${ORDER_SANDBOX}', 1);
  `);
  await pg.exec(mig("0038_"));
  await pg.exec(mig("0039_"));
});

describe("avaliações e perguntas — permissões efetivas", () => {
  it("visitantes e clientes só leem; servidor lê e grava", async () => {
    const r = await pg.query<{
      r: string;
      t: string;
      s: boolean;
      i: boolean;
      u: boolean;
      d: boolean;
    }>(`
      SELECT r, t, has_table_privilege(r, t, 'SELECT') s, has_table_privilege(r, t, 'INSERT') i, has_table_privilege(r, t, 'UPDATE') u, has_table_privilege(r, t, 'DELETE') d
      FROM unnest(array['public.product_reviews','public.product_questions']) t, unnest(array['anon','authenticated','service_role']) r`);
    for (const row of r.rows) {
      if (row.r === "service_role")
        expect([row.s, row.i, row.u, row.d]).toEqual([true, true, true, true]);
      else expect([row.i, row.u, row.d]).toEqual([false, false, false]);
    }
  });

  it("servidor grava pergunta e avaliação de compra real, e modera", async () => {
    await as(
      "service_role",
      "",
      `INSERT INTO product_reviews(product_id, user_id, order_id, rating) VALUES (1, '${A}', '${ORDER_OK}', 5)`,
    );
    await as(
      "service_role",
      "",
      `INSERT INTO product_questions(product_id, user_id, question) VALUES (1, '${A}', 'Pergunta do cliente A?'), (1, '${B}', 'Pergunta do cliente B?')`,
    );
    await as(
      "service_role",
      "",
      `UPDATE product_questions SET answer = 'Resposta da equipe', status = 'published' WHERE user_id = '${B}'`,
    );
    const q = await pg.query<{ n: number }>(
      "SELECT count(*)::int n FROM product_questions WHERE status = 'published'",
    );
    expect(q.rows[0]!.n).toBe(1);
  });

  it("servidor recusa avaliação de pedido sandbox", async () => {
    await expect(
      as(
        "service_role",
        "",
        `INSERT INTO product_reviews(product_id, user_id, order_id, rating) VALUES (1, '${B}', '${ORDER_SANDBOX}', 4)`,
      ),
    ).rejects.toThrow(/review_not_eligible/);
  });

  it("cliente A lê só as próprias perguntas, nunca as do cliente B", async () => {
    const r = await as("authenticated", A, "SELECT user_id::text FROM product_questions");
    expect(r.rows.map((x) => x["user_id"])).toEqual([A]);
  });

  it("cliente não grava, altera nem apaga diretamente", async () => {
    await expect(
      as(
        "authenticated",
        A,
        `INSERT INTO product_questions(product_id, user_id, question) VALUES (1, '${A}', 'Direto pelo navegador?')`,
      ),
    ).rejects.toThrow(/permission denied/);
    await expect(
      as("authenticated", A, "UPDATE product_reviews SET status = 'approved'"),
    ).rejects.toThrow(/permission denied/);
    await expect(as("authenticated", A, "DELETE FROM product_questions")).rejects.toThrow(
      /permission denied/,
    );
  });

  it("visitante não lê nem grava", async () => {
    expect((await as("anon", "", "SELECT * FROM product_questions")).rows).toHaveLength(0);
    await expect(
      as(
        "anon",
        "",
        `INSERT INTO product_questions(product_id, user_id, question) VALUES (1, '${A}', 'Visitante?')`,
      ),
    ).rejects.toThrow(/permission denied/);
  });

  it("nada mudou indevidamente: avaliação segue aguardando moderação", async () => {
    const r = await pg.query<{ status: string }>("SELECT status FROM product_reviews");
    expect(r.rows.map((x) => x.status)).toEqual(["pending"]);
  });
});
