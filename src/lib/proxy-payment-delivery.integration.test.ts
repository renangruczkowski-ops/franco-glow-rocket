import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const isolated = vi.hoisted(() => ({
  db: null as unknown,
  supplierFetch: vi.fn(),
  getPayment: vi.fn(),
  forbiddenNetwork: vi.fn(),
}));
vi.mock("@tanstack/react-router", () => ({
  createFileRoute: () => (options: unknown) => ({ options }),
}));
vi.mock("@tanstack/react-start", () => ({
  createServerFn: () => {
    const builder = {
      middleware: () => builder,
      inputValidator: () => builder,
      handler: (fn: unknown) => fn,
    };
    return builder;
  },
}));
vi.mock("@/integrations/supabase/auth-middleware", () => ({ requireSupabaseAuth: {} }));
vi.mock("@/lib/admin-command.functions", () => ({ admin: async () => isolated.db }));
vi.mock("@/lib/identity.server", () => ({ assertPurchaseIdentity: async () => undefined }));
vi.mock("@/lib/request-ip", () => ({ requestIp: async () => null }));
vi.mock("@/lib/asaas-production.server", () => ({
  asaasProd: { getPayment: isolated.getPayment },
  asaasProductionStatus: () => ({ configured: false, chargesEnabled: false }),
}));
vi.mock("@/lib/asaas-controlled-test.server", () => ({
  mayProcessAsaasControlledTest: async () => true,
}));
vi.mock("@/lib/proxybr-orders.server", async (original) => {
  const actual = await original<typeof import("./proxybr-orders.server")>();
  return {
    ...actual,
    proxyBrOrdersFromEnv: async () =>
      actual.createProxyBrOrderClient({
        token: "isolated-dummy-token",
        gate: { enabled: true, renewEnabled: false, autoRenewEnabled: false },
        fetchImpl: isolated.supplierFetch,
        timeoutMs: 15,
      }),
  };
});

import { Route } from "@/routes/api/public/webhooks/asaas";
import { autoFulfill } from "./proxy-checkout.server";
import { credentialAad, decryptCredential } from "./proxy-credentials.server";
import { setIsolatedClient } from "./proxy-isolated-client.fixture";
import { recoverSupplierDelivery, syncSupplierLifecycle } from "./proxy-sync.server";
import { autoFulfill as previousAutoFulfill } from "../../docs/proxy-release-2026-10-21/fixtures/previous-checkout.fixture";
import { storeSupplierOrder as previousStore } from "../../docs/proxy-release-2026-10-21/fixtures/previous-sync.fixture";
import { parseOrderResponse } from "./proxybr-orders";
import { assertSupplierNotHeld, createProxyBrOrderClient } from "./proxybr-orders.server";
import { withProxyAdmission, resumeProxyQueue } from "./proxy-admission.server";
import { createProxyAsaasPix } from "./asaas-proxy.server";
import { createProxyCob } from "./sicoob.server";
import { payProxyWithWallet } from "./proxy-checkout.functions";
import { adminExecuteFulfillment } from "./proxy-fulfillment.functions";

const SUB = "00000000-0000-4000-8000-000000000101";
const OWNER = "00000000-0000-4000-8000-000000000102";
const PLAN = "00000000-0000-4000-8000-000000000103";
const FID = "00000000-0000-4000-8000-000000000104";
type Row = Record<string, unknown>;
let pg: PGlite;
let failCredentialWrite = false;
let failOperationLink = false;
let missingFn: string | null = null;
let deniedFn: string | null = null;

// Minimal PostgREST-shaped adapter; all persistence and RPC locks run in local PostgreSQL.
function localClient() {
  const name = (value: string) => {
    if (!/^[a-z_]+$/.test(value)) throw new Error("Unsafe local SQL identifier");
    return `"${value}"`;
  };
  return {
    from(table: string) {
      let operation = "select";
      let values: Row = {};
      const filters: Array<[string, unknown]> = [];
      let returning = "*";
      let conflict = "";
      let ordering = "",
        maximum = "";
      const run = async () => {
        if (failCredentialWrite && table === "proxy_credentials")
          return { data: null, error: { message: "isolated storage failure" } };
        const params: unknown[] = [];
        const param = (value: unknown) => {
          params.push(value);
          return `$${params.length}`;
        };
        let sql: string;
        const where = () =>
          filters.length
            ? ` WHERE ${filters.map(([k, v]) => `${name(k)} = ${param(v)}`).join(" AND ")}`
            : "";
        if (operation === "select")
          sql = `SELECT ${returning} FROM ${name(table)}${where()}${ordering}${maximum}`;
        else if (operation === "update")
          sql = `UPDATE ${name(table)} SET ${Object.entries(values)
            .map(([k, v]) => `${name(k)} = ${param(v)}`)
            .join(",")}${where()} RETURNING ${returning}`;
        else {
          const entries = Object.entries(values);
          sql = `INSERT INTO ${name(table)} (${entries.map(([k]) => name(k)).join(",")}) VALUES (${entries.map(([, v]) => param(v)).join(",")})`;
          if (conflict)
            sql += ` ON CONFLICT (${conflict.split(",").map(name).join(",")}) DO UPDATE SET ${entries.map(([k]) => `${name(k)}=EXCLUDED.${name(k)}`).join(",")}`;
          sql += ` RETURNING ${returning}`;
        }
        try {
          return { data: (await pg.query<Row>(sql, params)).rows, error: null };
        } catch (error) {
          return {
            data: null,
            error: { code: (error as { code?: string }).code, message: String(error) },
          };
        }
      };
      const b = {
        select(columns = "*") {
          returning = columns === "*" ? "*" : columns.split(",").map(name).join(",");
          return b;
        },
        eq(k: string, v: unknown) {
          filters.push([k, v]);
          return b;
        },
        order(k: string) {
          ordering = ` ORDER BY ${name(k)}`;
          return b;
        },
        limit(n: number) {
          maximum = ` LIMIT ${n}`;
          return b;
        },
        update(row: Row) {
          operation = "update";
          values = row;
          return b;
        },
        insert(row: Row) {
          operation = "insert";
          values = row;
          return b;
        },
        upsert(row: Row, opts: { onConflict: string }) {
          operation = "insert";
          values = row;
          conflict = opts.onConflict;
          return b;
        },
        async maybeSingle() {
          const r = await run();
          return { ...r, data: r.data?.[0] ?? null };
        },
        async single() {
          return b.maybeSingle();
        },
        then(resolve: (r: unknown) => unknown, reject?: (e: unknown) => unknown) {
          return run().then(resolve, reject);
        },
      };
      return b;
    },
    async rpc(fn: string, args: Row) {
      try {
        if (fn === missingFn)
          return { data: null, error: { code: "PGRST202", message: "function not found" } };
        if (fn === deniedFn)
          return { data: null, error: { code: "42501", message: "permission denied" } };
        const probe = Object.values(args).includes("00000000-0000-4000-8000-000000000000");
        if (!probe && fn === "proxy_delivery_commit" && failCredentialWrite)
          return { data: null, error: { message: "isolated storage failure" } };
        if (!probe && fn === "proxy_delivery_remember" && failOperationLink)
          return { data: null, error: { message: "isolated link failure" } };
        const entries = Object.entries(args);
        const sql = `SELECT ${name(fn)}(${entries.map(([k], i) => `${name(k)} => $${i + 1}`).join(",")}) AS result`;
        return {
          data: (
            await pg.query<Row>(
              sql,
              entries.map(([, v]) => v),
            )
          ).rows[0]?.["result"],
          error: null,
        };
      } catch (error) {
        return { data: null, error: { message: String(error) } };
      }
    },
  };
}

function event(id = "evt-local-1", token = "isolated-webhook-token") {
  return new Request("http://isolated.invalid/api/public/webhooks/asaas", {
    method: "POST",
    headers: { "asaas-access-token": token },
    body: JSON.stringify({ id, event: "PAYMENT_RECEIVED", payment: { id: "pay_isolated" } }),
  });
}
async function post(request = event()): Promise<Response> {
  const route = Route as unknown as {
    options: { server: { handlers: { POST: (arg: { request: Request }) => Promise<Response> } } };
  };
  return route.options.server.handlers.POST({ request });
}
async function rows(table: string) {
  return (await pg.query<Row>(`SELECT * FROM ${table}`)).rows;
}
async function snapshot() {
  const [sub] = await rows("proxy_subscriptions");
  const [f] = await rows("proxy_fulfillments");
  return {
    status: sub?.["status"],
    state: f?.["state"],
    attempts: f?.["attempt_count"],
    credentials: (await rows("proxy_credentials")).length,
  };
}
const supplierResponse = (quantity = 10) => ({
  data: {
    uuid: "supplier-isolated-order-0001",
    status: "active",
    proxies: Array.from({ length: quantity }, (_, i) => ({
      short_id: `isolated-${i + 1}`,
      ip: `2001:db8::${i + 1}`,
      port: 8080,
      username: "ficticio",
      password: "ficticio",
      status: "active",
    })),
  },
});

beforeEach(async () => {
  vi.stubEnv("ASAAS_WEBHOOK_TOKEN", "isolated-webhook-token");
  vi.stubEnv("ASAAS_ENVIRONMENT", "production"); // Exercises production branch against local-only dependencies.
  vi.stubEnv("ASAAS_CHARGES_ENABLED", "false");
  vi.stubEnv("PROXYBR_MUTATIONS_ENABLED", "true");
  vi.stubEnv("PROXYBR_API_TOKEN", "isolated-dummy-token");
  vi.stubEnv("PROXY_CREDENTIALS_KEY", "isolated-only-key-not-used-in-production");
  isolated.forbiddenNetwork.mockReset().mockImplementation(() => {
    throw new Error("Real network forbidden in isolated test");
  });
  vi.stubGlobal("fetch", isolated.forbiddenNetwork);
  isolated.supplierFetch
    .mockReset()
    .mockImplementation(
      async () => new Response(JSON.stringify(supplierResponse()), { status: 201 }),
    );
  isolated.getPayment.mockReset().mockResolvedValue({
    id: "pay_isolated",
    status: "RECEIVED",
    value: 139,
    externalReference: `proxy:${SUB}`,
  });
  failCredentialWrite = false;
  failOperationLink = false;
  missingFn = null;
  deniedFn = null;
  pg = new PGlite();
  await pg.exec(`CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role;
    CREATE TABLE proxy_plans(id uuid PRIMARY KEY, supplier_slug text, options jsonb);
    CREATE TABLE proxy_subscriptions(id uuid PRIMARY KEY, owner_id uuid, status text, plan_id uuid, plan_snapshot jsonb, purpose_code text, is_qa boolean, total_cents bigint, payment_method text, external_id text, last_sync_at timestamptz, sync_error text, cycle_start timestamptz, cycle_end timestamptz, operational_quantity integer);
    CREATE TABLE proxy_subscription_events(subscription_id uuid, event_type text, from_status text, to_status text, description text);
    CREATE TABLE payment_attempts(id uuid, external_reference text);
    CREATE TABLE payment_webhook_events(event_id text UNIQUE, provider text, environment text, payload_hash text, status text, processed_at timestamptz, error_message text);
    CREATE TABLE notifications(user_id uuid, title text, body text, kind text, link text);`);
  const migration = readFileSync(
    new URL(
      "../../supabase/migrations/20260928011926_525c0349-3312-4385-9759-c7452acf2200.sql",
      import.meta.url,
    ),
    "utf8",
  );
  await pg.exec(migration.split("CREATE TABLE IF NOT EXISTS public.proxy_ip_assignments")[0] ?? "");
  await pg.exec(
    migration.slice(migration.indexOf("CREATE OR REPLACE FUNCTION public.proxy_fulfillment_claim")),
  );
  await pg.exec(
    readFileSync(
      new URL(
        "../../.lovable/migrate-external-project/drizzle-source/0036_proxy_fulfillment_manual_delivered_state.sql",
        import.meta.url,
      ),
      "utf8",
    ),
  );
  await pg.exec(
    readFileSync(
      new URL(
        "../../supabase/migrations/20261007064445_330c5d12-8123-4e0a-a1f7-a589c072b7b3.sql",
        import.meta.url,
      ),
      "utf8",
    ),
  );
  await pg.exec(
    readFileSync(
      new URL("../../docs/proxy-delivery-integrity.staged.sql", import.meta.url),
      "utf8",
    ),
  );
  await pg.exec(
    `CREATE TABLE wallet_ledger(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),reference_type text,entry_type text);`,
  );
  await pg.exec(
    readFileSync(
      new URL(
        "../../docs/proxy-release-2026-10-21/002_proxy_admission_barrier.sql",
        import.meta.url,
      ),
      "utf8",
    ),
  );
  await pg.exec(
    readFileSync(
      new URL("../../docs/proxy-release-2026-10-21/003_proxy_supplier_hold.sql", import.meta.url),
      "utf8",
    ),
  );
  // Faults raised INSIDE the real transaction prove all credential/status writes roll back.
  await pg.exec(`CREATE FUNCTION isolated_credential_fault() RETURNS trigger LANGUAGE plpgsql AS $$
    BEGIN IF current_setting('isolated.fail_proxy',true)=NEW.supplier_proxy_id THEN RAISE EXCEPTION 'isolated credential fault'; END IF; RETURN NEW; END $$;
    CREATE TRIGGER isolated_credential_fault BEFORE INSERT OR UPDATE ON proxy_credentials FOR EACH ROW EXECUTE FUNCTION isolated_credential_fault();
    CREATE FUNCTION isolated_subscription_fault() RETURNS trigger LANGUAGE plpgsql AS $$
    BEGIN IF current_setting('isolated.fail_active',true)='true' AND NEW.status='active' THEN RAISE EXCEPTION 'isolated subscription fault'; END IF; RETURN NEW; END $$;
    CREATE TRIGGER isolated_subscription_fault BEFORE UPDATE ON proxy_subscriptions FOR EACH ROW EXECUTE FUNCTION isolated_subscription_fault();`);
  await pg.query("INSERT INTO proxy_plans VALUES($1,'proxy-ipv6','{}')", [PLAN]);
  await pg.query(
    "INSERT INTO proxy_subscriptions(id,owner_id,status,plan_id,plan_snapshot,is_qa,total_cents) VALUES($1,$2,'awaiting_payment',$3,$4,false,13900)",
    [
      SUB,
      OWNER,
      PLAN,
      {
        product_kind: "datacenter",
        config: { quantity: 10, protocol: "HTTP", location_code: "BR", bandwidth_limit_mbps: 150 },
      },
    ],
  );
  await pg.query(
    "INSERT INTO proxy_fulfillments(id,subscription_id,owner_id,idempotency_key,amount_cents,payment_reference,is_qa) VALUES($1,$2,$3,'isolated-only',13900,'asaas:pay_isolated',false)",
    [FID, SUB, OWNER],
  );
  isolated.db = localClient();
  setIsolatedClient(isolated.db as object);
});
afterEach(async () => {
  expect(isolated.forbiddenNetwork).not.toHaveBeenCalled();
  await pg.close();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe("Proxy: webhook real → confirmação SQL real → entrega com fornecedor fictício", () => {
  it("confirma R$139 e entrega dez IPv6 cifrados, vinculados ao cliente, com uma tentativa", async () => {
    expect((await post()).status).toBe(200);
    expect(await snapshot()).toEqual({
      status: "active",
      state: "provisioned",
      attempts: 1,
      credentials: 10,
    });
    expect(isolated.getPayment).toHaveBeenCalledWith("pay_isolated");
    expect(isolated.supplierFetch).toHaveBeenCalledTimes(1);
    const init = isolated.supplierFetch.mock.calls[0]?.[1] as RequestInit;
    expect(JSON.parse(String(init.body))).toEqual({
      plan_slug: "proxy-ipv6",
      quantity: 10,
      protocol: "http",
      location_code: "BR",
      bandwidth_limit_mbps: 150,
    });
    const saved = await rows("proxy_credentials");
    expect(saved.every((r) => r["owner_id"] === OWNER && r["subscription_id"] === SUB)).toBe(true);
    expect(saved.every((r) => !String(r["ciphertext"]).includes("ficticio"))).toBe(true);
    const first = saved[0];
    if (!first) throw new Error("Missing isolated credential");
    const cipher = { ciphertext: String(first["ciphertext"]), iv: String(first["iv"]) };
    expect(
      JSON.parse(
        await decryptCredential(cipher, credentialAad(SUB, String(first["supplier_proxy_id"]))),
      ).ip,
    ).toBe("2001:db8::1");
    await expect(
      decryptCredential(
        cipher,
        credentialAad("other-subscription", String(first["supplier_proxy_id"])),
      ),
    ).rejects.toBeTruthy();
    expect(
      (await rows("proxy_subscription_events")).filter((r) => r["event_type"] === "paid"),
    ).toHaveLength(1);
  });
  it("mesmo webhook duplicado e novo evento do mesmo pagamento não repetem a compra", async () => {
    await post();
    expect(await (await post()).json()).toEqual({ ok: true, duplicate: true });
    expect((await post(event("evt-local-2"))).status).toBe(200);
    expect(isolated.supplierFetch).toHaveBeenCalledTimes(1);
    expect((await snapshot()).attempts).toBe(1);
    expect(
      await (isolated.db as ReturnType<typeof localClient>).rpc("proxy_fulfillment_claim", {
        p_id: FID,
      }),
    ).toEqual({ data: false, error: null });
  });
  it("dois avisos simultâneos usam a confirmação e a trava SQL uma única vez", async () => {
    expect((await Promise.all([post(), post(event("evt-local-2"))])).map((r) => r.status)).toEqual([
      200, 200,
    ]);
    expect(isolated.supplierFetch).toHaveBeenCalledTimes(1);
    expect(await snapshot()).toEqual({
      status: "active",
      state: "provisioned",
      attempts: 1,
      credentials: 10,
    });
  });
  it.each([402, 503])(
    "fornecedor HTTP %i preserva pagamento, não entrega e não recompra no reenvio",
    async (status) => {
      isolated.supplierFetch.mockImplementation(async () => new Response("{}", { status }));
      expect((await post()).status).toBe(200);
      expect(await snapshot()).toEqual({
        status: "provisioning_failed",
        state: status === 402 ? "purchase_failed" : "indeterminate",
        attempts: 1,
        credentials: 0,
      });
      expect(
        (await rows("proxy_subscription_events")).filter((r) => r["event_type"] === "paid"),
      ).toHaveLength(1);
      expect(await rows("notifications")).toHaveLength(1);
      await post(event("evt-local-2"));
      expect(isolated.supplierFetch).toHaveBeenCalledTimes(1);
    },
  );
  it("timeout preserva resultado incerto e bloqueia uma segunda compra automática", async () => {
    isolated.supplierFetch.mockImplementation(
      (_url: string, init: RequestInit) =>
        new Promise<Response>((_resolve, reject) =>
          init.signal?.addEventListener("abort", () =>
            reject(Object.assign(new Error("isolated timeout"), { name: "AbortError" })),
          ),
        ),
    );
    await post();
    expect((await snapshot()).state).toBe("indeterminate");
    await post(event("evt-local-2"));
    expect(isolated.supplierFetch).toHaveBeenCalledTimes(1);
  });
  it("valor divergente não confirma nem chama o fornecedor", async () => {
    isolated.getPayment.mockResolvedValue({
      id: "pay_isolated",
      status: "RECEIVED",
      value: 138,
      externalReference: `proxy:${SUB}`,
    });
    await post();
    expect(await snapshot()).toEqual({
      status: "awaiting_payment",
      state: "awaiting_payment",
      attempts: 0,
      credentials: 0,
    });
    expect(isolated.supplierFetch).not.toHaveBeenCalled();
  });
  it("token inválido não grava evento, confirma ou chama fornecedor", async () => {
    expect((await post(event("evt-local-1", "invalid"))).status).toBe(401);
    expect(await rows("payment_webhook_events")).toHaveLength(0);
    expect(isolated.getPayment).not.toHaveBeenCalled();
    expect(isolated.supplierFetch).not.toHaveBeenCalled();
  });
  it("entrega manual fictícia é final e não compra novamente", async () => {
    await pg.exec(
      "UPDATE proxy_fulfillments SET state='manual_delivered'; UPDATE proxy_subscriptions SET status='active'",
    );
    const before = await snapshot();
    await post();
    expect(await autoFulfill(isolated.db as Parameters<typeof autoFulfill>[0], SUB)).toBe("queued");
    expect(await snapshot()).toEqual(before);
    expect(isolated.supplierFetch).not.toHaveBeenCalled();
  });
  it("REGRESSÃO CORRIGIDA: zero proxies preserva pagamento e operação, sem entrega falsa", async () => {
    isolated.supplierFetch.mockImplementation(
      async () => new Response(JSON.stringify(supplierResponse(0)), { status: 201 }),
    );
    await post();
    expect(await snapshot()).toEqual({
      status: "provisioning",
      state: "indeterminate",
      attempts: 1,
      credentials: 0,
    });
    expect((await rows("proxy_fulfillments"))[0]?.["supplier_order_uuid"]).toBe(
      "supplier-isolated-order-0001",
    );
    expect((await rows("proxy_fulfillments"))[0]?.["last_error_code"]).toBe("quantity_mismatch");
    await post(event("evt-local-2"));
    expect(isolated.supplierFetch).toHaveBeenCalledTimes(1);
  });
  it("REGRESSÃO CORRIGIDA: erro de gravação mantém pagamento e recuperação pendentes", async () => {
    failCredentialWrite = true;
    await post();
    expect(await snapshot()).toEqual({
      status: "provisioning",
      state: "indeterminate",
      attempts: 1,
      credentials: 0,
    });
    expect((await rows("proxy_fulfillments"))[0]?.["last_error_code"]).toBe("storage_failed");
    expect((await rows("proxy_fulfillments"))[0]?.["supplier_order_uuid"]).toBe(
      "supplier-isolated-order-0001",
    );
    expect(
      (await rows("proxy_subscription_events")).filter((r) => r["event_type"] === "paid"),
    ).toHaveLength(1);
  });
  it.each([5, 11])(
    "quantidade %i divergente da compra de dez não entrega nem recompra",
    async (quantity) => {
      isolated.supplierFetch.mockImplementation(
        async () => new Response(JSON.stringify(supplierResponse(quantity)), { status: 201 }),
      );
      await post();
      expect(await snapshot()).toEqual({
        status: "provisioning",
        state: "indeterminate",
        attempts: 1,
        credentials: 0,
      });
      expect(
        (await rows("proxy_fulfillment_events")).some((r) =>
          String(r["reason"]).includes(`retornou ${quantity} de 10`),
        ),
      ).toBe(true);
      await post(event("evt-local-2"));
      expect(isolated.supplierFetch).toHaveBeenCalledTimes(1);
    },
  );
  it.each(["password", "port", "ip", "short_id", "status"])(
    "dados necessários ausentes: %s impede entrega",
    async (field) => {
      const response = supplierResponse();
      const first = response.data.proxies[0];
      if (!first) throw new Error("Missing fixture");
      Reflect.deleteProperty(first, field);
      isolated.supplierFetch.mockImplementation(
        async () => new Response(JSON.stringify(response), { status: 201 }),
      );
      await post();
      expect((await snapshot()).state).toBe("indeterminate");
      expect((await snapshot()).credentials).toBe(0);
      expect((await rows("proxy_fulfillments"))[0]?.["last_error_code"]).toBe("invalid_proxy_data");
    },
  );
  it("IDs duplicados impedem concluir dez unidades", async () => {
    const response = supplierResponse();
    const first = response.data.proxies[0],
      second = response.data.proxies[1];
    if (!first || !second) throw new Error("Missing fixtures");
    second.short_id = first.short_id;
    isolated.supplierFetch.mockImplementation(
      async () => new Response(JSON.stringify(response), { status: 201 }),
    );
    await post();
    expect((await snapshot()).state).toBe("indeterminate");
    expect((await snapshot()).credentials).toBe(0);
  });
  it("falha na sexta gravação desfaz as cinco anteriores e recupera por GET após reinício", async () => {
    await pg.exec("SET isolated.fail_proxy='isolated-6'");
    await post();
    expect(await snapshot()).toEqual({
      status: "provisioning",
      state: "indeterminate",
      attempts: 1,
      credentials: 0,
    });
    await pg.exec("SET isolated.fail_proxy=''");
    // Close and reopen PostgreSQL from its durable data image; no in-memory identity is reused.
    const durableImage = await pg.dumpDataDir();
    await pg.close();
    pg = await PGlite.create({ loadDataDir: durableImage });
    const freshDb = localClient();
    setIsolatedClient(freshDb);
    expect(await autoFulfill(freshDb as unknown as Parameters<typeof autoFulfill>[0], SUB)).toBe(
      "queued",
    );
    const getExisting = vi.fn(async () => supplierResponse());
    expect(
      await recoverSupplierDelivery(
        freshDb as unknown as Parameters<typeof recoverSupplierDelivery>[0],
        SUB,
        getExisting,
      ),
    ).toEqual({ stored: 10, status: "active" });
    expect(getExisting).toHaveBeenCalledWith("supplier-isolated-order-0001");
    expect(await snapshot()).toEqual({
      status: "active",
      state: "provisioned",
      attempts: 1,
      credentials: 10,
    });
    await recoverSupplierDelivery(
      freshDb as unknown as Parameters<typeof recoverSupplierDelivery>[0],
      SUB,
      getExisting,
    );
    await post(event("evt-local-2"));
    expect(isolated.supplierFetch).toHaveBeenCalledTimes(1);
    expect(
      (await rows("proxy_fulfillment_events")).filter((r) => r["to_state"] === "provisioned"),
    ).toHaveLength(1);
  });
  it("falha na atualização da assinatura reverte credenciais e status de entrega", async () => {
    await pg.exec("SET isolated.fail_active='true'");
    await post();
    expect(await snapshot()).toEqual({
      status: "provisioning",
      state: "indeterminate",
      attempts: 1,
      credentials: 0,
    });
    expect((await rows("proxy_fulfillments"))[0]?.["supplier_order_uuid"]).toBe(
      "supplier-isolated-order-0001",
    );
  });
  it.each(["failure", "mismatch", "partial"])(
    "recuperação %s permanece pendente sem segunda compra",
    async (scenario) => {
      failCredentialWrite = true;
      await post();
      failCredentialWrite = false;
      const getExisting = vi.fn(async () => {
        if (scenario === "failure") throw new Error("isolated GET timeout");
        const response = supplierResponse(scenario === "partial" ? 5 : 10);
        if (scenario === "mismatch") response.data.uuid = "supplier-other-order";
        return response;
      });
      await expect(
        recoverSupplierDelivery(
          localClient() as unknown as Parameters<typeof recoverSupplierDelivery>[0],
          SUB,
          getExisting,
        ),
      ).rejects.toBeTruthy();
      expect(await snapshot()).toEqual({
        status: "provisioning",
        state: "indeterminate",
        attempts: 1,
        credentials: 0,
      });
      expect((await rows("proxy_fulfillments"))[0]?.["supplier_order_uuid"]).toBe(
        "supplier-isolated-order-0001",
      );
      expect(isolated.supplierFetch).toHaveBeenCalledTimes(1);
    },
  );
  it.each([
    {
      label: "função ausente",
      fn: "proxy_delivery_commit",
      kind: "missing",
      code: "delivery_functions_missing",
    },
    {
      label: "permissão negada",
      fn: "proxy_delivery_remember",
      kind: "denied",
      code: "delivery_functions_denied",
    },
  ])(
    "pré-verificação: $label bloqueia compra sem gasto e registra motivo",
    async ({ fn, kind, code }) => {
      if (kind === "missing") missingFn = fn;
      else deniedFn = fn;
      await post();
      expect(isolated.supplierFetch).not.toHaveBeenCalled();
      const f = (await rows("proxy_fulfillments"))[0];
      expect(f?.["state"]).toBe("payment_confirmed");
      expect(f?.["attempt_count"]).toBe(0);
      expect(f?.["last_error_code"]).toBe(code);
      expect((await snapshot()).credentials).toBe(0);
    },
  );
  it("tentativa anterior: trava rígida recusa nova compra mesmo com estado reaberto", async () => {
    await pg.exec("UPDATE proxy_fulfillments SET state='purchase_authorized',attempt_count=1");
    expect(await localClient().rpc("proxy_fulfillment_claim", { p_id: FID })).toEqual({
      data: false,
      error: null,
    });
    await post();
    expect(isolated.supplierFetch).not.toHaveBeenCalled();
  });
  const execute = adminExecuteFulfillment as unknown as (args: unknown) => Promise<unknown>;
  it("trava (003): versão publicada confirma pagamento, não compra e mantém fila", async () => {
    vi.stubEnv("PROXYBR_MUTATIONS_ENABLED", "true");
    await pg.exec("SELECT proxy_supplier_hold_set(true,'implantacao')");
    await post();
    await post(event("hold-dup"));
    expect(await previousAutoFulfill(localClient() as never, SUB)).toBe("queued");
    expect(await snapshot()).toEqual({
      status: "provisioning",
      state: "payment_confirmed",
      attempts: 0,
      credentials: 0,
    });
    expect(isolated.supplierFetch).not.toHaveBeenCalled();
  });
  it("trava (003): código novo, reversão e chamada direta também não compram", async () => {
    await pg.exec("SELECT proxy_supplier_hold_set(true,'implantacao')");
    await post();
    expect(await autoFulfill(localClient() as never, SUB)).toBe("queued");
    expect(await previousAutoFulfill(localClient() as never, SUB)).toBe("queued");
    await pg.exec("UPDATE proxy_fulfillments SET state='purchase_authorized'");
    expect(await localClient().rpc("proxy_fulfillment_claim", { p_id: FID })).toEqual({
      data: false,
      error: null,
    });
    expect(await snapshot()).toEqual({
      status: "provisioning",
      state: "payment_confirmed",
      attempts: 0,
      credentials: 0,
    });
    expect(isolated.supplierFetch).not.toHaveBeenCalled();
  });
  it("trava (003): compra já em andamento é contada e não é reiniciada", async () => {
    await pg.exec("UPDATE proxy_fulfillments SET state='purchase_in_flight',attempt_count=1");
    const r = await pg.query<Row>("SELECT proxy_supplier_hold_set(true,'implantacao') AS n");
    expect(r.rows[0]?.["n"]).toBe(1);
    expect((await snapshot()).attempts).toBe(1);
    expect(await resumeProxyQueue(localClient() as never)).toEqual([]);
    expect(isolated.supplierFetch).not.toHaveBeenCalled();
  });
  it("desligar a trava NÃO compra a fila: aviso repetido, versões, Admin e retomada recusados", async () => {
    vi.stubEnv("PROXYBR_MUTATIONS_ENABLED", "true");
    await pg.exec("SELECT proxy_supplier_hold_set(true,'implantacao')");
    await post();
    await pg.exec("SELECT proxy_supplier_hold_set(false,'novas compras liberadas')");
    await post(event("repeat-after-reopen"));
    expect(await autoFulfill(localClient() as never, SUB)).toBe("queued");
    expect(await previousAutoFulfill(localClient() as never, SUB)).toBe("queued");
    await pg.exec("UPDATE proxy_fulfillments SET state='purchase_authorized'");
    await expect(execute({ data: { id: FID }, context: { userId: OWNER } })).rejects.toBeTruthy();
    await resumeProxyQueue(localClient() as never);
    expect(await snapshot()).toEqual({
      status: "provisioning",
      state: "payment_confirmed",
      attempts: 0,
      credentials: 0,
    });
    expect((await rows("proxy_fulfillments"))[0]?.["last_error_code"]).toBe("queue_hold");
    expect(isolated.supplierFetch).not.toHaveBeenCalled();
    const released = await pg.query<Row>(
      "SELECT proxy_supplier_queue_release('fila autorizada') AS n",
    );
    expect(released.rows[0]?.["n"]).toBe(1);
    expect(await resumeProxyQueue(localClient() as never)).toEqual([
      { id: SUB, delivery: "delivered" },
    ]);
    expect(await resumeProxyQueue(localClient() as never)).toEqual([]);
    expect(isolated.supplierFetch).toHaveBeenCalledTimes(1);
  });
  it("trava desligada: pedido NOVO pago após a reabertura compra automaticamente uma vez", async () => {
    vi.stubEnv("PROXYBR_MUTATIONS_ENABLED", "true");
    await pg.exec(
      "SELECT proxy_supplier_hold_set(true,'implantacao'); SELECT proxy_supplier_hold_set(false,'novas compras')",
    );
    await pg.exec("UPDATE proxy_fulfillments SET created_at=clock_timestamp()");
    await post();
    await post(event("new-dup"));
    expect(await snapshot()).toEqual({
      status: "active",
      state: "provisioned",
      attempts: 1,
      credentials: 10,
    });
    expect(isolated.supplierFetch).toHaveBeenCalledTimes(1);
  });
  it("liberar a fila com trava ligada é recusado", async () => {
    await pg.exec("SELECT proxy_supplier_hold_set(true,'implantacao')");
    await expect(pg.query("SELECT proxy_supplier_queue_release('x')")).rejects.toThrow(
      "HOLD_STILL_ACTIVE",
    );
  });
  it("aplicar a trava DESLIGADA não altera compras: pedido antigo compra e não há fila", async () => {
    // Estado logo após aplicar 003: held=false, reopened_at NULL. Pedido criado "antes" compra normalmente.
    await pg.exec(
      "UPDATE proxy_fulfillments SET created_at=clock_timestamp() - interval '2 hours'",
    );
    await post();
    expect(await snapshot()).toEqual({
      status: "active",
      state: "provisioned",
      attempts: 1,
      credentials: 10,
    });
    expect(isolated.supplierFetch).toHaveBeenCalledTimes(1);
    await expect(pg.query("SELECT proxy_supplier_queue_release('x')")).rejects.toThrow(
      "HOLD_STILL_ACTIVE",
    );
  });

  const renewClient = () =>
    createProxyBrOrderClient({
      token: "isolated-dummy-token",
      gate: { enabled: true, renewEnabled: true, autoRenewEnabled: true },
      fetchImpl: isolated.supplierFetch,
      timeoutMs: 15,
      assertNotHeld: () => assertSupplierNotHeld(localClient() as never),
    });
  const renewArgs = {
    isQa: false,
    activeShortIds: ["a", "b"],
    keepShortIds: null,
    confirmedRevoke: [],
  };
  it("renovação com trava ligada é bloqueada antes do fornecedor, sem gasto", async () => {
    await pg.exec("SELECT proxy_supplier_hold_set(true,'implantacao')");
    await expect(
      renewClient().renew("supplier-isolated-order-0001", renewArgs),
    ).rejects.toMatchObject({ code: "supplier_hold" });
    await expect(
      renewClient().setAutoRenew("supplier-isolated-order-0001", true, false),
    ).rejects.toMatchObject({ code: "supplier_hold" });
    expect(isolated.supplierFetch).not.toHaveBeenCalled();
  });
  it("renovação com trava desligada segue ao fornecedor uma vez", async () => {
    const order = await renewClient().renew("supplier-isolated-order-0001", renewArgs);
    expect(order.uuid).toBe("supplier-isolated-order-0001");
    expect(isolated.supplierFetch).toHaveBeenCalledTimes(1);
    expect(String(isolated.supplierFetch.mock.calls[0]?.[0])).toContain(
      "/orders/supplier-isolated-order-0001/renew",
    );
  });
  it("trava não instalada (função ausente) não altera a renovação", async () => {
    missingFn = "proxy_supplier_hold_active";
    await expect(
      renewClient().renew("supplier-isolated-order-0001", renewArgs),
    ).resolves.toBeTruthy();
    expect(isolated.supplierFetch).toHaveBeenCalledTimes(1);
  });
  it("falha ao verificar a trava bloqueia a renovação sem gasto", async () => {
    deniedFn = "proxy_supplier_hold_active";
    await expect(
      renewClient().renew("supplier-isolated-order-0001", renewArgs),
    ).rejects.toMatchObject({ code: "network", indeterminate: true });
    expect(isolated.supplierFetch).not.toHaveBeenCalled();
  });
  it("falha ao preservar UUID mantém pagamento e impede recompra", async () => {
    failOperationLink = true;
    await post();
    expect(await snapshot()).toEqual({
      status: "provisioning",
      state: "indeterminate",
      attempts: 1,
      credentials: 0,
    });
    expect((await rows("proxy_fulfillments"))[0]?.["last_error_code"]).toBe(
      "operation_link_failed",
    );
    await post(event("evt-local-2"));
    expect(isolated.supplierFetch).toHaveBeenCalledTimes(1);
    const getExisting = vi.fn();
    await expect(
      recoverSupplierDelivery(
        localClient() as unknown as Parameters<typeof recoverSupplierDelivery>[0],
        SUB,
        getExisting,
      ),
    ).rejects.toBeTruthy();
    expect(getExisting).not.toHaveBeenCalled();
  });
  it("reinício sem UUID conhecido mantém análise manual e trava bloqueada", async () => {
    await pg.exec(
      "UPDATE proxy_subscriptions SET status='provisioning'; UPDATE proxy_fulfillments SET state='purchase_in_flight',attempt_count=1",
    );
    const getExisting = vi.fn();
    await expect(
      recoverSupplierDelivery(
        localClient() as unknown as Parameters<typeof recoverSupplierDelivery>[0],
        SUB,
        getExisting,
      ),
    ).rejects.toBeTruthy();
    expect((await snapshot()).state).toBe("indeterminate");
    expect(getExisting).not.toHaveBeenCalled();
    await pg.exec("UPDATE proxy_fulfillments SET state='purchase_authorized'");
    expect(await localClient().rpc("proxy_fulfillment_claim", { p_id: FID })).toEqual({
      data: false,
      error: null,
    });
    expect(isolated.supplierFetch).not.toHaveBeenCalled();
  });
  it.each([
    {
      label: "IPv4",
      slug: "proxy-ipv4",
      kind: "datacenter",
      config: { quantity: 1, protocol: "HTTP", location_code: "BR" },
      proxy: {
        short_id: "compat-ipv4",
        ip: "192.0.2.10",
        port_http: 8080,
        username: "ficticio",
        password: "ficticio",
        status: "active",
      },
    },
    {
      label: "IPv6 somente ipv6",
      slug: "proxy-ipv6",
      kind: "datacenter",
      config: { quantity: 1, protocol: "SOCKS5", location_code: "BR" },
      proxy: {
        short_id: "compat-ipv6",
        ipv6: "2001:db8::10",
        port_socks5: 1080,
        username: "ficticio",
        password: "ficticio",
        status: "active",
      },
    },
    {
      label: "ISP",
      slug: "proxy-isp",
      kind: "isp",
      config: { quantity: 1, country_id: "3282428", period_id: "30d" },
      proxy: {
        short_id: "compat-isp",
        host: "isp.example.invalid",
        port: 8080,
        username: "ficticio",
        password: "ficticio",
        status: "active",
      },
    },
  ])(
    "compatibilidade $label: finaliza uma unidade e consulta sem recompra",
    async ({ slug, kind, config, proxy }) => {
      await pg.query("UPDATE proxy_plans SET supplier_slug=$1", [slug]);
      await pg.query("UPDATE proxy_subscriptions SET plan_snapshot=$1", [
        { product_kind: kind, config },
      ]);
      const response = {
        data: { uuid: "supplier-compat-order-0001", status: "active", proxies: [proxy] },
      };
      isolated.supplierFetch.mockImplementation(
        async () => new Response(JSON.stringify(response), { status: 201 }),
      );
      await post();
      expect(await snapshot()).toEqual({
        status: "active",
        state: "provisioned",
        attempts: 1,
        credentials: 1,
      });
      const saved = (await rows("proxy_credentials"))[0];
      if (!saved) throw new Error("Missing compatibility credential");
      const payload = JSON.parse(
        await decryptCredential(
          { ciphertext: String(saved["ciphertext"]), iv: String(saved["iv"]) },
          credentialAad(SUB, String(saved["supplier_proxy_id"])),
        ),
      );
      expect(payload.username).toBe("ficticio");
      expect(payload.port_http ?? payload.port_socks5).toBe(
        kind === "datacenter" && config.protocol === "SOCKS5" ? 1080 : 8080,
      );
      const getExisting = vi.fn(async () => response);
      await recoverSupplierDelivery(
        localClient() as unknown as Parameters<typeof recoverSupplierDelivery>[0],
        SUB,
        getExisting,
      );
      expect(getExisting).toHaveBeenCalledWith("supplier-compat-order-0001");
      expect(isolated.supplierFetch).toHaveBeenCalledTimes(1);
      expect(
        (await rows("proxy_fulfillment_events")).filter((r) => r["to_state"] === "provisioned"),
      ).toHaveLength(1);
    },
  );
  it("Residencial por 5 GB não inventa quantidade de proxies: bloqueio confirmado", async () => {
    await pg.query("UPDATE proxy_plans SET supplier_slug='proxy-residencial'");
    await pg.query("UPDATE proxy_subscriptions SET plan_snapshot=$1", [
      { product_kind: "residential", config: { traffic_gb: 5 } },
    ]);
    isolated.supplierFetch.mockImplementation(
      async () => new Response(JSON.stringify(supplierResponse(1)), { status: 201 }),
    );
    await post();
    expect(await snapshot()).toEqual({
      status: "provisioning",
      state: "indeterminate",
      attempts: 1,
      credentials: 0,
    });
    expect((await rows("proxy_fulfillments"))[0]?.["last_error_code"]).toBe("quantity_unverified");
    await post(event("evt-residential-duplicate"));
    expect(isolated.supplierFetch).toHaveBeenCalledTimes(1);
  });
  it("SQL recusa identificador nulo sem gravar vínculos", async () => {
    await pg.exec("UPDATE proxy_fulfillments SET state='purchase_in_flight',attempt_count=1");
    const result = await localClient().rpc("proxy_delivery_remember", {
      p_subscription: SUB,
      p_supplier_uuid: null,
    });
    expect(result.error?.message).toContain("INVALID_OPERATION");
    expect((await rows("proxy_fulfillments"))[0]?.["supplier_order_uuid"]).toBeNull();
  });
  it("permissões das três funções: somente service_role executa", async () => {
    for (const signature of [
      "proxy_fulfillment_claim(uuid)",
      "proxy_delivery_remember(uuid,text)",
      "proxy_delivery_commit(uuid,text,jsonb,text,timestamptz,timestamptz)",
    ]) {
      const privileges = await pg.query<{ role: string; allowed: boolean }>(
        "SELECT role,has_function_privilege(role,$1,'EXECUTE') AS allowed FROM (VALUES ('anon'),('authenticated'),('service_role')) AS roles(role)",
        [signature],
      );
      expect(privileges.rows).toEqual([
        { role: "anon", allowed: false },
        { role: "authenticated", allowed: false },
        { role: "service_role", allowed: true },
      ]);
    }
  });
  it("SQL recusa credenciais nulas mesmo se quantidade antiga já estivesse gravada", async () => {
    await post();
    const result = await localClient().rpc("proxy_delivery_commit", {
      p_subscription: SUB,
      p_supplier_uuid: "supplier-isolated-order-0001",
      p_credentials: null,
      p_reason: "isolated-null",
    });
    expect(result.error?.message).toContain("INVALID_QUANTITY");
    expect(await snapshot()).toEqual({
      status: "active",
      state: "provisioned",
      attempts: 1,
      credentials: 10,
    });
  });
  it.each([
    ["active", "active"],
    ["pending_renewal", "renewal_window"],
    ["expired", "expired"],
    ["cancelled", "cancelled"],
  ])("validade %s: preserva acessos, tentativa e entrega, sem recompra", async (remote, local) => {
    await post();
    const credentials = await rows("proxy_credentials");
    const response = {
      data: {
        uuid: "supplier-isolated-order-0001",
        status: remote,
        starts_at: "2026-10-21T00:00:00Z",
        expires_at: "2026-11-21T00:00:00Z",
        proxies: [],
      },
    };
    const get = vi.fn(async () => response);
    expect(await syncSupplierLifecycle(localClient() as never, SUB, get)).toEqual({
      stored: 0,
      status: local,
    });
    await syncSupplierLifecycle(localClient() as never, SUB, get);
    expect(await snapshot()).toEqual({
      status: local,
      state: "provisioned",
      attempts: 1,
      credentials: 10,
    });
    expect(await rows("proxy_credentials")).toEqual(credentials);
    expect((await rows("proxy_subscriptions"))[0]?.["cycle_end"]).toEqual(
      new Date("2026-11-21T00:00:00Z"),
    );
    expect(
      (await rows("proxy_fulfillment_events")).filter((r) => r["to_state"] === "provisioned"),
    ).toHaveLength(1);
    expect(isolated.supplierFetch).toHaveBeenCalledTimes(1);
  });
  it.each(["unknown", "wrong-uuid", "invalid-dates", "storage-failure"])(
    "validade %s: falha preserva registros anteriores",
    async (scenario) => {
      await post();
      const before = await rows("proxy_subscriptions");
      const response = {
        data: {
          uuid: scenario === "wrong-uuid" ? "different-operation" : "supplier-isolated-order-0001",
          status: scenario === "unknown" ? "unexpected" : "expired",
          starts_at: "2026-11-21T00:00:00Z",
          expires_at:
            scenario === "invalid-dates" ? "2026-10-21T00:00:00Z" : "2026-12-21T00:00:00Z",
          proxies: [],
        },
      };
      if (scenario === "storage-failure")
        await pg.exec(
          `CREATE FUNCTION isolated_lifecycle_fault() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'isolated history failure'; END $$; CREATE TRIGGER isolated_lifecycle_fault BEFORE INSERT ON proxy_subscription_events FOR EACH ROW EXECUTE FUNCTION isolated_lifecycle_fault();`,
        );
      await expect(
        syncSupplierLifecycle(localClient() as never, SUB, async () => response),
      ).rejects.toBeTruthy();
      expect(await rows("proxy_subscriptions")).toEqual(before);
      expect(await snapshot()).toEqual({
        status: "active",
        state: "provisioned",
        attempts: 1,
        credentials: 10,
      });
    },
  );
  it("validade não consulta entrega manual fictícia", async () => {
    await pg.exec("UPDATE proxy_fulfillments SET state='manual_delivered'");
    const get = vi.fn();
    await expect(syncSupplierLifecycle(localClient() as never, SUB, get)).rejects.toBeTruthy();
    expect(get).not.toHaveBeenCalled();
  });
  it("reversão candidata contida mantém pagamento e UUID após falha; correção adiante recupera sem recompra", async () => {
    failCredentialWrite = true;
    await post();
    const before = await snapshot();
    vi.stubEnv("PROXYBR_MUTATIONS_ENABLED", "false");
    expect(await previousAutoFulfill(localClient() as never, SUB)).toBe("queued");
    await post(event("during-rollback"));
    expect(await snapshot()).toEqual(before);
    failCredentialWrite = false;
    await recoverSupplierDelivery(localClient() as never, SUB, async () => supplierResponse());
    expect(await snapshot()).toEqual({
      status: "active",
      state: "provisioned",
      attempts: 1,
      credentials: 10,
    });
    expect(isolated.supplierFetch).toHaveBeenCalledTimes(1);
  });
  it("reversão antiga irrestrita é REPROVADA: finalizador antigo ainda aceita gravação falha", async () => {
    failCredentialWrite = true;
    const result = await previousStore(
      localClient() as never,
      { id: SUB, owner_id: OWNER, status: "provisioning" },
      parseOrderResponse(supplierResponse()),
      "isolated rollback reproduction",
    );
    expect(result).toEqual({ stored: 10, status: "active" });
    expect((await snapshot()).credentials).toBe(0);
    expect((await snapshot()).status).toBe("active");
    expect(isolated.supplierFetch).not.toHaveBeenCalled();
  });
  it("janela só com compra desligada confirma PIX em andamento e deixa fila sem recompra", async () => {
    vi.stubEnv("PROXYBR_MUTATIONS_ENABLED", "false");
    await post();
    expect(await snapshot()).toEqual({
      status: "provisioning",
      state: "payment_confirmed",
      attempts: 0,
      credentials: 0,
    });
    await post(event("window-duplicate"));
    expect(isolated.getPayment).toHaveBeenCalledWith("pay_isolated");
    expect(isolated.supplierFetch).not.toHaveBeenCalled();
    vi.stubEnv("PROXYBR_MUTATIONS_ENABLED", "true");
    expect(await autoFulfill(localClient() as never, SUB)).toBe("delivered");
    expect(await autoFulfill(localClient() as never, SUB)).toBe("queued");
    expect(isolated.supplierFetch).toHaveBeenCalledTimes(1);
  });
  it("SQL de validade é reservado ao service_role", async () => {
    const r = await pg.query<{ role: string; allowed: boolean }>(
      "SELECT role,has_function_privilege(role,'proxy_lifecycle_sync(uuid,text,text,timestamptz,timestamptz)','EXECUTE') AS allowed FROM (VALUES ('anon'),('authenticated'),('service_role')) AS roles(role)",
    );
    expect(r.rows).toEqual([
      { role: "anon", allowed: false },
      { role: "authenticated", allowed: false },
      { role: "service_role", allowed: true },
    ]);
  });
  it("MODELO de janela: trava admissões, drena criação em andamento e impede troca com resultado incerto", async () => {
    // Test-only candidate barrier, NOT wired into checkout or deployed.
    await pg.exec(`CREATE TABLE isolated_window(id boolean PRIMARY KEY, closed boolean NOT NULL);
      INSERT INTO isolated_window VALUES(true,false);
      CREATE TABLE isolated_leases(id text PRIMARY KEY,state text NOT NULL);
      CREATE FUNCTION isolated_admit(p text) RETURNS boolean LANGUAGE plpgsql AS $$
      BEGIN PERFORM 1 FROM isolated_window WHERE id FOR UPDATE;
        IF (SELECT closed FROM isolated_window WHERE id) THEN RETURN false; END IF;
        INSERT INTO isolated_leases VALUES(p,'in_flight'); RETURN true; END $$;`);
    expect((await pg.query("SELECT isolated_admit('pix-started') AS ok")).rows).toEqual([
      { ok: true },
    ]);
    await pg.exec("UPDATE isolated_window SET closed=true");
    expect((await pg.query("SELECT isolated_admit('new-wallet') AS ok")).rows).toEqual([
      { ok: false },
    ]);
    const ready = async () =>
      (
        await pg.query<{ ready: boolean }>(
          "SELECT NOT EXISTS(SELECT 1 FROM isolated_leases WHERE state IN ('in_flight','uncertain')) AS ready",
        )
      ).rows[0]?.ready;
    expect(await ready()).toBe(false);
    await pg.exec("UPDATE isolated_leases SET state='uncertain'");
    expect(await ready()).toBe(false);
    // Confirmation remains available while new admissions are contained.
    vi.stubEnv("PROXYBR_MUTATIONS_ENABLED", "false");
    await post();
    expect((await snapshot()).state).toBe("payment_confirmed");
    await pg.exec("UPDATE isolated_leases SET state='resolved'");
    expect(await ready()).toBe(true);
    expect(isolated.supplierFetch).not.toHaveBeenCalled();
  });
  it.each(["order", "pix", "wallet", "supplier"] as const)(
    "barreira durável recusa nova admissão %s antes de qualquer efeito",
    async (kind) => {
      vi.stubEnv("PROXY_ADMISSION_BARRIER_ENABLED", "true");
      await pg.exec("SELECT proxy_admission_set(true,true)");
      const effect = vi.fn();
      await expect(withProxyAdmission(localClient() as never, kind, SUB, effect)).rejects.toThrow(
        "pausadas",
      );
      expect(effect).not.toHaveBeenCalled();
      expect(await rows("proxy_admission_leases")).toHaveLength(0);
    },
  );
  it("entradas reais PIX Asaas e Sicoob recusam geração/reuso enquanto pausadas", async () => {
    vi.stubEnv("PROXY_ADMISSION_BARRIER_ENABLED", "true");
    await pg.exec("SELECT proxy_admission_set(true,true)");
    await expect(
      createProxyAsaasPix({ supabase: isolated.db, userId: OWNER }, SUB),
    ).rejects.toThrow("pausadas");
    await expect(createProxyCob({ supabase: isolated.db, userId: OWNER }, SUB)).rejects.toThrow(
      "pausadas",
    );
    expect((await rows("proxy_fulfillments"))[0]?.["payment_reference"]).toBe("asaas:pay_isolated");
    expect(isolated.getPayment).not.toHaveBeenCalled();
  });
  it("entrada real carteira recusa antes do débito e execução Admin antes da tentativa", async () => {
    vi.stubEnv("PROXY_ADMISSION_BARRIER_ENABLED", "true");
    await pg.exec("SELECT proxy_admission_set(true,true)");
    const wallet = payProxyWithWallet as unknown as (args: unknown) => Promise<unknown>;
    await expect(wallet({ data: { id: SUB }, context: { userId: OWNER } })).rejects.toThrow(
      "pausadas",
    );
    await pg.exec("UPDATE proxy_fulfillments SET state='purchase_authorized'");
    const execute = adminExecuteFulfillment as unknown as (args: unknown) => Promise<unknown>;
    await expect(execute({ data: { id: FID }, context: { userId: OWNER } })).rejects.toThrow(
      "pausadas",
    );
    expect(await rows("wallet_ledger")).toHaveLength(0);
    expect((await snapshot()).attempts).toBe(0);
    expect(isolated.supplierFetch).not.toHaveBeenCalled();
  });
  it("PIX confirmado durante pausa fica durável na fila; retomadas repetidas não recompram", async () => {
    vi.stubEnv("PROXY_ADMISSION_BARRIER_ENABLED", "true");
    await pg.exec("SELECT proxy_admission_set(true,true)");
    await post();
    await post(event("paused-second"));
    expect(await snapshot()).toEqual({
      status: "provisioning",
      state: "payment_confirmed",
      attempts: 0,
      credentials: 0,
    });
    expect(
      (await rows("proxy_subscription_events")).filter((r) => r["event_type"] === "paid"),
    ).toHaveLength(1);
    expect(isolated.supplierFetch).not.toHaveBeenCalled();
    await pg.exec("SELECT proxy_admission_set(true,false)");
    expect(await resumeProxyQueue(localClient() as never)).toEqual([
      { id: SUB, delivery: "delivered" },
    ]);
    expect(await resumeProxyQueue(localClient() as never)).toEqual([]);
    expect(await snapshot()).toEqual({
      status: "active",
      state: "provisioned",
      attempts: 1,
      credentials: 10,
    });
    expect(isolated.supplierFetch).toHaveBeenCalledTimes(1);
  });
  it("admissão já iniciada impede troca até concluir; erro permanece incerto após reinício", async () => {
    vi.stubEnv("PROXY_ADMISSION_BARRIER_ENABLED", "true");
    await pg.exec("SELECT proxy_admission_set(true,false)");
    let entered: () => void = () => undefined,
      release: () => void = () => undefined;
    const started = new Promise<void>((resolve) => {
      entered = resolve;
    });
    const finish = new Promise<void>((resolve) => {
      release = resolve;
    });
    const job = withProxyAdmission(localClient() as never, "pix", SUB, async () => {
      entered();
      await finish;
      return "saved";
    });
    await started;
    await pg.exec("SELECT proxy_admission_set(true,true)");
    expect((await pg.query("SELECT proxy_admission_ready() AS ready")).rows).toEqual([
      { ready: false },
    ]);
    release();
    expect(await job).toBe("saved");
    expect((await pg.query("SELECT proxy_admission_ready() AS ready")).rows).toEqual([
      { ready: true },
    ]);
    await pg.exec("SELECT proxy_admission_set(true,false)");
    await expect(
      withProxyAdmission(localClient() as never, "pix", SUB, async () => {
        throw new Error("response lost");
      }),
    ).rejects.toThrow("response lost");
    await pg.exec("SELECT proxy_admission_set(true,true)");
    const image = await pg.dumpDataDir();
    await pg.close();
    pg = await PGlite.create({ loadDataDir: image });
    expect((await pg.query("SELECT proxy_admission_ready() AS ready")).rows).toEqual([
      { ready: false },
    ]);
    expect((await rows("proxy_admission_leases")).some((r) => r["state"] === "uncertain")).toBe(
      true,
    );
  });
  it("proteções SQL bloqueiam apenas pedido/débito Proxy, sem tocar carteira de outros módulos", async () => {
    await pg.exec("SELECT proxy_admission_set(true,true)");
    await expect(
      pg.exec(`INSERT INTO proxy_subscriptions(id) VALUES('00000000-0000-4000-8000-000000000999')`),
    ).rejects.toThrow("PROXY_PURCHASE_PAUSED");
    await expect(
      pg.exec(
        "INSERT INTO wallet_ledger(reference_type,entry_type) VALUES('proxy_fulfillment','purchase')",
      ),
    ).rejects.toThrow("PROXY_PURCHASE_PAUSED");
    await pg.exec(
      "INSERT INTO wallet_ledger(reference_type,entry_type) VALUES('sms','purchase'),('wallet_topup','credit')",
    );
    expect(await rows("wallet_ledger")).toHaveLength(2);
  });
  it("barreira não é ativada por código candidato nem permite execução por clientes", async () => {
    expect((await rows("proxy_admission_control"))[0]?.["enabled"]).toBe(false);
    for (const fn of [
      "proxy_admission_begin(uuid,text,uuid)",
      "proxy_admission_finish(uuid,boolean)",
      "proxy_admission_set(boolean,boolean)",
      "proxy_admission_ready()",
    ]) {
      const r = await pg.query(
        "SELECT has_function_privilege('anon',$1,'EXECUTE') AS anon,has_function_privilege('authenticated',$1,'EXECUTE') AS customer,has_function_privilege('service_role',$1,'EXECUTE') AS service",
        [fn],
      );
      expect(r.rows).toEqual([{ anon: false, customer: false, service: true }]);
    }
  });
});
