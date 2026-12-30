import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { spawn } from "node:child_process";
import { beforeAll, beforeEach, afterAll, expect, it } from "vitest";
import { nativeSql } from "./proxy-native-client.fixture";
import { nativeClient } from "./proxy-native-client.fixture";
import { withProxyAdmission } from "./proxy-admission.server";
const sql = nativeSql();
const SUB = "00000000-0000-4000-8000-000000000101";
const OWNER = "00000000-0000-4000-8000-000000000102";
const PLAN = "00000000-0000-4000-8000-000000000103";
const FID = "00000000-0000-4000-8000-000000000104";
const read = (p: string) => readFileSync(new URL(`../../${p}`, import.meta.url), "utf8");
let round = 0;
beforeAll(async () => {
  const info = (
    await sql`SELECT version() AS version, current_setting('fsync') AS fsync,current_setting('synchronous_commit') AS sync,current_setting('listen_addresses') AS listen`
  )[0];
  expect(info?.["fsync"]).toBe("on");
  expect(info?.["sync"]).toBe("on");
  expect(info?.["listen"]).toBe("");
  console.log("ISOLATED_POSTGRES", info);
  await sql.unsafe(`DO $$ BEGIN CREATE ROLE anon; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
    DO $$ BEGIN CREATE ROLE authenticated; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
    DO $$ BEGIN CREATE ROLE service_role; EXCEPTION WHEN duplicate_object THEN NULL; END $$;`);
  await sql.unsafe(`CREATE TABLE IF NOT EXISTS proxy_plans(id uuid PRIMARY KEY,supplier_slug text,options jsonb);
    CREATE TABLE IF NOT EXISTS proxy_subscriptions(id uuid PRIMARY KEY,owner_id uuid,status text,plan_id uuid,plan_snapshot jsonb,purpose_code text,is_qa boolean,total_cents bigint,payment_method text,external_id text,last_sync_at timestamptz,sync_error text,cycle_start timestamptz,cycle_end timestamptz,operational_quantity integer);
    CREATE TABLE IF NOT EXISTS proxy_subscription_events(subscription_id uuid,event_type text,from_status text,to_status text,description text);
    CREATE TABLE IF NOT EXISTS payment_attempts(id uuid,external_reference text);
    CREATE TABLE IF NOT EXISTS payment_webhook_events(event_id text UNIQUE,provider text,environment text,payload_hash text,status text,processed_at timestamptz,error_message text);
    CREATE TABLE IF NOT EXISTS notifications(user_id uuid,title text,body text,kind text,link text);
    CREATE TABLE IF NOT EXISTS native_barrier(worker text PRIMARY KEY,pid int);
    CREATE TABLE IF NOT EXISTS native_evidence(kind text,worker text,pid int);
    CREATE TABLE IF NOT EXISTS native_fault(enabled boolean);`);
  const migration = read(
    "supabase/migrations/20260928011926_525c0349-3312-4385-9759-c7452acf2200.sql",
  );
  await sql.unsafe(
    migration.split("CREATE TABLE IF NOT EXISTS public.proxy_ip_assignments")[0] ?? "",
  );
  await sql.unsafe(
    migration.slice(migration.indexOf("CREATE OR REPLACE FUNCTION public.proxy_fulfillment_claim")),
  );
  await sql.unsafe(
    read(
      ".lovable/migrate-external-project/drizzle-source/0036_proxy_fulfillment_manual_delivered_state.sql",
    ),
  );
  await sql.unsafe(
    read("supabase/migrations/20261007064445_330c5d12-8123-4e0a-a1f7-a589c072b7b3.sql"),
  );
  await sql.unsafe(read("docs/proxy-delivery-integrity.staged.sql"));
  await sql.unsafe(
    "DROP TABLE IF EXISTS proxy_admission_leases,proxy_admission_control CASCADE; CREATE TABLE IF NOT EXISTS wallet_ledger(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),reference_type text,entry_type text)",
  );
  await sql.unsafe(
    "DROP FUNCTION IF EXISTS proxy_admission_begin(uuid,text,uuid),proxy_admission_finish(uuid,boolean),proxy_admission_set(boolean,boolean),proxy_admission_ready(),proxy_admission_guard() CASCADE",
  );
  await sql.unsafe(read("docs/proxy-release-2026-10-21/002_proxy_admission_barrier.sql"));
  await sql.unsafe(read("docs/proxy-release-2026-10-21/003_proxy_supplier_hold.sql"));
  await sql.unsafe(`CREATE OR REPLACE FUNCTION native_storage_fault() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN
    IF NEW.supplier_proxy_id='native-6' AND EXISTS(SELECT 1 FROM native_fault WHERE enabled) THEN RAISE EXCEPTION 'native sixth write fault'; END IF; RETURN NEW; END $$;
    DROP TRIGGER IF EXISTS native_storage_fault ON proxy_credentials;
    CREATE TRIGGER native_storage_fault BEFORE INSERT OR UPDATE ON proxy_credentials FOR EACH ROW EXECUTE FUNCTION native_storage_fault();`);
});
beforeEach(async () => {
  await sql.unsafe(
    "TRUNCATE proxy_admission_leases; UPDATE proxy_admission_control SET enabled=false,paused=false",
  );
  await sql.unsafe(
    "TRUNCATE proxy_fulfillment_events,proxy_credentials,proxy_fulfillments,proxy_subscriptions,proxy_plans,proxy_subscription_events,payment_attempts,payment_webhook_events,notifications,native_barrier,native_evidence,native_fault CASCADE",
  );
  await sql`INSERT INTO proxy_plans VALUES(${PLAN},'proxy-ipv6','{}')`;
  await sql`INSERT INTO proxy_subscriptions(id,owner_id,status,plan_id,plan_snapshot,is_qa,total_cents) VALUES(${SUB},${OWNER},'awaiting_payment',${PLAN},${sql.json({ product_kind: "datacenter", config: { quantity: 10, protocol: "HTTP", location_code: "BR", bandwidth_limit_mbps: 150 } })},false,13900)`;
  await sql`INSERT INTO proxy_fulfillments(id,subscription_id,owner_id,idempotency_key,amount_cents,payment_reference,is_qa) VALUES(${FID},${SUB},${OWNER},'native-isolated',13900,'asaas:pay_native',false)`;
});
afterAll(async () => {
  await sql.end();
});
async function pair(modeA: string, modeB = modeA) {
  await sql`TRUNCATE native_barrier`;
  round++;
  mkdirSync("/tmp/proxy-native/results", { recursive: true });
  const run = (mode: string, id: string) =>
    new Promise<number>((resolve, reject) => {
      // Do not inherit hosted database credentials or API secrets.
      const child = spawn(
        "bunx",
        ["vitest", "run", "--config", "vitest.proxy-native-worker.config.ts", "--reporter=verbose"],
        {
          cwd: process.cwd(),
          env: {
            PATH: process.env["PATH"],
            HOME: process.env["HOME"],
            PROXY_NATIVE_MODE: mode,
            PROXY_NATIVE_ID: id,
          },
          stdio: ["ignore", "pipe", "pipe"],
        },
      );
      let output = "";
      child.stdout.on("data", (b) => {
        output += String(b);
      });
      child.stderr.on("data", (b) => {
        output += String(b);
      });
      child.on("error", reject);
      child.on("exit", (code) => {
        writeFileSync(`/tmp/proxy-native/results/${round}-${id}.log`, output);
        const killed =
          mode === "interrupt" && output.includes("Worker exited unexpectedly with signal SIGKILL");
        if (code !== 0 && !killed) console.log(output);
        resolve(killed ? 23 : (code ?? -1));
      });
    });
  const results = await Promise.all([run(modeA, "A"), run(modeB, "B")]);
  const pids = await sql`SELECT count(DISTINCT pid)::int AS n FROM native_barrier`;
  expect(pids[0]?.["n"]).toBe(2);
  console.log(
    "INDEPENDENT_PROCESSES",
    round,
    results,
    await sql`SELECT * FROM native_barrier ORDER BY worker`,
  );
  return results;
}
async function evidence(expected: "delivered" | "pending", purchases = 1) {
  const f = (await sql`SELECT * FROM proxy_fulfillments`)[0];
  const s = (await sql`SELECT * FROM proxy_subscriptions`)[0];
  const c = (await sql`SELECT count(*)::int AS n FROM proxy_credentials`)[0]?.["n"];
  const buys = (
    await sql`SELECT count(*)::int AS n FROM native_evidence WHERE kind='purchase'`
  )[0]?.["n"];
  const deliveries = (
    await sql`SELECT count(*)::int AS n FROM proxy_fulfillment_events WHERE to_state='provisioned'`
  )[0]?.["n"];
  expect(buys).toBe(purchases);
  expect(f?.["attempt_count"]).toBe(1);
  expect(c).toBe(expected === "delivered" ? 10 : 0);
  expect(deliveries).toBe(expected === "delivered" ? 1 : 0);
  expect(f?.["state"]).toBe(expected === "delivered" ? "provisioned" : "indeterminate");
  expect(s?.["status"]).toBe(expected === "delivered" ? "active" : "provisioning");
  expect(
    (
      await sql`SELECT count(*)::int AS n FROM proxy_subscription_events WHERE event_type='paid'`
    )[0]?.["n"],
  ).toBe(1);
  console.log("DURABLE_EVIDENCE", {
    state: f?.["state"],
    status: s?.["status"],
    attempts: f?.["attempt_count"],
    credentials: c,
    purchases: buys,
    deliveries,
  });
}
it("avisos diferentes simultâneos em dois processos compram e entregam uma vez", async () => {
  expect(await pair("webhook")).toEqual([0, 0]);
  await evidence("delivered");
});
it("mesmo aviso simultâneo em dois processos não duplica pagamento/compra/entrega", async () => {
  expect(await pair("same-event")).toEqual([0, 0]);
  await evidence("delivered");
});
it("gravação falha no PostgreSQL nativo reverte tudo; duas recuperações entregam uma vez", async () => {
  await sql`INSERT INTO native_fault VALUES(true)`;
  expect(await pair("webhook")).toEqual([0, 0]);
  await evidence("pending");
  expect(
    (await sql`SELECT supplier_order_uuid FROM proxy_fulfillments`)[0]?.["supplier_order_uuid"],
  ).toBe("supplier-native-order-0001");
  await sql`TRUNCATE native_fault`;
  expect(await pair("recover")).toEqual([0, 0]);
  await evidence("delivered");
});
it("processo interrompido depois do UUID salvo é recuperado por duas instâncias sem recompra", async () => {
  const codes = await pair("interrupt");
  expect(codes.sort()).toEqual([0, 23]);
  expect((await sql`SELECT state FROM proxy_fulfillments`)[0]?.["state"]).toBe(
    "purchase_in_flight",
  );
  expect((await sql`SELECT count(*)::int AS n FROM proxy_credentials`)[0]?.["n"]).toBe(0);
  expect(await pair("recover")).toEqual([0, 0]);
  await evidence("delivered");
});
it("resposta perdida após commit não desfaz entrega nem duplica recuperação", async () => {
  expect(await pair("lost-response")).toEqual([0, 0]);
  await evidence("delivered");
  expect(await pair("recover")).toEqual([0, 0]);
  await evidence("delivered");
});
it("consulta incerta simultânea preserva pendência e não recompra", async () => {
  await sql`INSERT INTO native_fault VALUES(true)`;
  expect(await pair("webhook")).toEqual([0, 0]);
  expect(await pair("recover-fail")).toEqual([0, 0]);
  await evidence("pending");
});
it("duas conexões PostgreSQL: pausa serializa admissões e aguarda operação anterior", async () => {
  const second = nativeSql();
  process.env["PROXY_ADMISSION_BARRIER_ENABLED"] = "true";
  try {
    await sql`SELECT proxy_admission_set(true,false)`;
    let entered: () => void = () => undefined,
      release: () => void = () => undefined;
    const started = new Promise<void>((r) => {
      entered = r;
    });
    const finish = new Promise<void>((r) => {
      release = r;
    });
    const job = withProxyAdmission(nativeClient(second) as never, "pix", SUB, async () => {
      entered();
      await finish;
      return "saved";
    });
    await started;
    await sql`SELECT proxy_admission_set(true,true)`;
    expect((await sql`SELECT proxy_admission_ready() AS ready`)[0]?.["ready"]).toBe(false);
    await expect(
      withProxyAdmission(nativeClient(sql) as never, "wallet", SUB, async () => "must not run"),
    ).rejects.toThrow("pausadas");
    release();
    expect(await job).toBe("saved");
    expect((await sql`SELECT proxy_admission_ready() AS ready`)[0]?.["ready"]).toBe(true);
  } finally {
    delete process.env["PROXY_ADMISSION_BARRIER_ENABLED"];
    await second.end();
  }
});
it("PostgreSQL: processo admissão-abandonada impede troca e versão antiga não pode iniciar compra pausada", async () => {
  await sql`SELECT proxy_admission_set(true,false)`;
  await sql`SELECT proxy_admission_begin('00000000-0000-4000-8000-000000000777','supplier',${SUB})`;
  await sql`SELECT proxy_admission_set(true,true)`;
  expect((await sql`SELECT proxy_admission_ready() AS ready`)[0]?.["ready"]).toBe(false);
  await sql`UPDATE proxy_fulfillments SET state='purchase_authorized'`;
  await expect(sql`SELECT proxy_fulfillment_claim(${FID})`).rejects.toThrow(
    "PROXY_PURCHASE_PAUSED",
  );
  expect((await sql`SELECT attempt_count FROM proxy_fulfillments`)[0]?.["attempt_count"]).toBe(0);
});
