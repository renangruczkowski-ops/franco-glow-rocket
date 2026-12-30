import React from "react";
import net from "node:net";
import http from "node:http";
import https from "node:https";
import { readFileSync, mkdirSync, writeFileSync } from "node:fs";
import { webcrypto } from "node:crypto";
import { beforeAll, beforeEach, afterEach, afterAll, expect, it, vi } from "vitest";
import { cleanup, render, screen, fireEvent, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { panelSession, fixtureAuth, fixtureServerFn } from "./proxy-panel-auth.fixture";
import { panelSql, panelClient } from "./proxy-panel-db.fixture";
import { setIsolatedClient } from "./proxy-isolated-client.fixture";
const fixture = vi.hoisted(() => ({
  id: "00000000-0000-4000-8000-000000000201",
  supplier: vi.fn(),
}));
vi.mock("@tanstack/react-start", () => ({
  createServerFn: fixtureServerFn,
  useServerFn: (fn: unknown) => fn,
}));
vi.mock("@/integrations/supabase/auth-middleware", () => ({ requireSupabaseAuth: fixtureAuth }));
vi.mock("@/lib/admin-command.functions", () => ({
  admin: async () => {
    throw new Error("Acesso negado.");
  },
}));
vi.mock("@/lib/request-ip", () => ({ requestIp: async () => null }));
vi.mock("@/lib/proxybr.server", () => ({
  proxyBrFromEnv: async () => ({ getOrder: fixture.supplier }),
}));
vi.mock("@tanstack/react-router", () => ({
  createFileRoute: () => (options: object) => ({ options, useParams: () => ({ id: fixture.id }) }),
  Link: ({ children }: { children: React.ReactNode }) => <a>{children}</a>,
}));
vi.mock("@/components/dashboard-shell", () => ({
  DashboardPageHeader: ({ title, action }: { title: string; action: React.ReactNode }) => (
    <header>
      <h1>{title}</h1>
      {action}
    </header>
  ),
}));
import { Route } from "../routes/_dashboard.dashboard.proxy.$id";
import { getMyProxySubscription, listMyProxySubscriptions } from "./proxy.functions";
import { revealProxyCredentials, listProxyConnectionTests } from "./proxy-fulfillment.functions";
import { syncProxySubscription } from "./proxy-sync.functions";
import { storeSupplierOrder } from "./proxy-sync.server";
import { parseOrderResponse } from "./proxybr-orders";
const A = "00000000-0000-4000-8000-000000000202",
  B = "00000000-0000-4000-8000-000000000203";
const SUB = fixture.id,
  OTHER = "00000000-0000-4000-8000-000000000204";
const sql = panelSql();
const service = panelClient(sql);
const read = (p: string) => readFileSync(`${process.cwd()}/${p}`, "utf8");
let blocked = 0;
const order = (prefix = "a", uuid = "supplier-panel-fictitious-a", count = 10) => ({
  data: {
    uuid,
    status: "active",
    proxies: Array.from({ length: count }, (_, i) => ({
      short_id: `${prefix}-${i + 1}`,
      ip: `2001:db8:${prefix === "a" ? "a" : "b"}::${i + 1}`,
      port: 8080,
      username: `cliente-${prefix}-ficticio`,
      password: `senha-${prefix}-ficticia`,
      status: "active",
    })),
  },
});
function signIn(userId: string | null) {
  panelSession.userId = userId;
  panelSession.client = userId ? panelClient(sql, userId) : null;
}
function mount() {
  const Component = Route.options.component;
  if (!Component) throw new Error("Panel missing");
  const query = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  render(
    <QueryClientProvider client={query}>
      <Component />
    </QueryClientProvider>,
  );
  return query;
}
async function save(prefix = "a", id = SUB, owner = A, count = 10) {
  return storeSupplierOrder(
    service as unknown as Parameters<typeof storeSupplierOrder>[0],
    { id, owner_id: owner, status: "provisioning" },
    parseOrderResponse(order(prefix, `supplier-panel-fictitious-${prefix}`, count)),
    "entrega isolada",
  );
}
function evidence(slug: string) {
  mkdirSync("/tmp/proxy-panel-evidence", { recursive: true });
  writeFileSync(`/tmp/proxy-panel-evidence/${slug}.html`, document.body.innerHTML);
}
beforeAll(async () => {
  const forbid = () => {
    blocked++;
    throw new Error("External connections blocked");
  };
  vi.stubGlobal("fetch", forbid);
  vi.stubGlobal("crypto", webcrypto);
  vi.spyOn(http, "request").mockImplementation(forbid);
  vi.spyOn(https, "request").mockImplementation(forbid);
  const connect = net.Socket.prototype.connect;
  vi.spyOn(net.Socket.prototype, "connect").mockImplementation(function (
    this: net.Socket,
    ...args: unknown[]
  ) {
    const o = args[0] as string | { path?: string };
    const path = typeof o === "string" ? o : o?.path;
    if (path !== "/tmp/proxy-native/socket/.s.PGSQL.55439") return forbid();
    return Reflect.apply(connect, this, args);
  } as typeof connect);
  vi.stubEnv("PROXY_CREDENTIALS_KEY", "panel-fictitious-encryption-key-at-least-32");
  // Fresh database, reserved for this suite; real owner policies copied verbatim from migrations.
  await sql.unsafe(`DROP SCHEMA IF EXISTS public CASCADE; DROP SCHEMA IF EXISTS auth CASCADE; CREATE SCHEMA public; CREATE SCHEMA auth; CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$ SELECT nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;
    CREATE FUNCTION public.has_role(uuid,text) RETURNS boolean LANGUAGE sql STABLE AS $$SELECT false$$;
    CREATE FUNCTION public.set_updated_at() RETURNS trigger LANGUAGE plpgsql AS $$BEGIN NEW.updated_at=now();RETURN NEW;END$$;
    GRANT USAGE ON SCHEMA auth,public TO authenticated;GRANT EXECUTE ON FUNCTION auth.uid() TO authenticated;`);
  await sql.unsafe(
    read("supabase/migrations/20260926083513_3ca48ca2-ecd3-4085-ab3b-121421d0dbbb.sql").split(
      "INSERT INTO public.proxy_purposes",
    )[0] ?? "",
  );
  await sql.unsafe(
    read("supabase/migrations/20260928011926_525c0349-3312-4385-9759-c7452acf2200.sql").split(
      "CREATE TABLE IF NOT EXISTS public.proxy_ip_assignments",
    )[0] ?? "",
  );
  await sql.unsafe(
    read(
      ".lovable/migrate-external-project/drizzle-source/0036_proxy_fulfillment_manual_delivered_state.sql",
    ),
  );
  await sql.unsafe(
    read("supabase/migrations/20260928222940_1339684b-f881-4a6d-9064-278fcecfe5b6.sql"),
  );
  await sql.unsafe(
    `ALTER TABLE proxy_connection_tests ADD COLUMN protocol text;CREATE TABLE user_roles(user_id uuid,role text);GRANT ALL ON user_roles TO service_role;ALTER TABLE user_roles ENABLE ROW LEVEL SECURITY;`,
  );
  await sql.unsafe(read("docs/proxy-delivery-integrity.staged.sql"));
  await sql.unsafe(read("docs/proxy-release-2026-10-21/003_proxy_supplier_hold.sql"));
  setIsolatedClient(service);
});
beforeEach(async () => {
  cleanup();
  fixture.id = SUB;
  fixture.supplier.mockReset();
  blocked = 0;
  signIn(A);
  await sql.unsafe(
    "TRUNCATE proxy_connection_tests,proxy_credentials,proxy_fulfillment_events,proxy_fulfillments,proxy_subscription_events,proxy_subscriptions CASCADE",
  );
  for (const [id, owner, number, name] of [
    [SUB, A, 900201, "IPv6 fictício A"],
    [OTHER, B, 900202, "IPv6 fictício B"],
  ] as const) {
    await sql`INSERT INTO proxy_subscriptions(id,owner_id,number,plan_snapshot,location,protocol,purpose_code,quantity,unit_price_cents,total_cents,status,environment,is_qa,idempotency_key) VALUES(${id},${owner},${number},${sql.json({ public_name: name, product_kind: "datacenter", config: { quantity: 10 } })},'Brasil','HTTP','geral',10,1390,13900,'provisioning','sandbox',false,${id})`;
    await sql`INSERT INTO proxy_fulfillments(subscription_id,owner_id,idempotency_key,state,payment_reference,amount_cents,attempt_count,is_qa) VALUES(${id},${owner},${id},'purchase_in_flight','fictitious-confirmed',13900,1,false)`;
  }
});
afterEach(() => {
  expect(blocked).toBe(0);
  cleanup();
  signIn(null);
});
afterAll(async () => {
  await sql.end();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});
it("entrega durável aparece no painel real do dono, com dez proxies e senha inicialmente oculta", async () => {
  await save();
  mount();
  await screen.findByRole("heading", { name: /IPv6 fictício A/ });
  fireEvent.click(await screen.findByRole("button", { name: "Mostrar dados de acesso" }));
  await waitFor(() => expect(screen.getAllByText(/^Proxy \d+ · ativo$/)).toHaveLength(10));
  expect(document.body.textContent).toContain("2001:db8:a::10");
  expect(document.body.textContent).not.toContain("senha-a-ficticia");
  const revealPassword = screen.getAllByRole("button", { name: "Mostrar senha" })[0];
  if (!revealPassword) throw new Error("Password control missing");
  fireEvent.click(revealPassword);
  expect(document.body.textContent).toContain("senha-a-ficticia");
  expect(document.body.textContent).not.toContain("cliente-b-ficticio");
  evidence("delivered-owner");
});
it("quantidade parcial mantém painel sem credenciais; atualização recupera pelo UUID salvo, sem compra", async () => {
  await expect(save("a", SUB, A, 5)).rejects.toThrow("5 de 10");
  fixture.supplier.mockResolvedValue(order());
  mount();
  fireEvent.click(await screen.findByRole("button", { name: "Mostrar dados de acesso" }));
  await screen.findByText("Nenhum acesso entregue ainda.");
  expect(document.body.textContent).not.toContain("2001:db8:");
  evidence("pending-partial");
  fireEvent.click(screen.getByRole("button", { name: "Atualizar status" }));
  await waitFor(() =>
    expect(fixture.supplier).toHaveBeenCalledExactlyOnceWith("supplier-panel-fictitious-a"),
  );
  await waitFor(() => expect(screen.queryByText("Nenhum acesso entregue ainda.")).toBeNull());
  fireEvent.click(await screen.findByRole("button", { name: "Mostrar dados de acesso" }));
  await waitFor(() => expect(screen.getAllByText(/^Proxy \d+ · ativo$/)).toHaveLength(10));
  expect(
    (await sql`SELECT attempt_count FROM proxy_fulfillments WHERE subscription_id=${SUB}`)[0]?.[
      "attempt_count"
    ],
  ).toBe(1);
  evidence("recovered-owner");
});
it("rollback da sexta credencial não expõe as cinco anteriores ao cliente", async () => {
  await sql.unsafe(
    `CREATE OR REPLACE FUNCTION panel_fault() RETURNS trigger LANGUAGE plpgsql AS $$BEGIN IF NEW.supplier_proxy_id='a-6' THEN RAISE EXCEPTION 'sixth write';END IF;RETURN NEW;END$$;CREATE TRIGGER panel_fault BEFORE INSERT ON proxy_credentials FOR EACH ROW EXECUTE FUNCTION panel_fault();`,
  );
  try {
    await expect(save()).rejects.toThrow("Gravação durável");
    expect(
      (
        await sql`SELECT count(*)::int AS n FROM proxy_credentials WHERE subscription_id=${SUB}`
      )[0]?.["n"],
    ).toBe(0);
    mount();
    fireEvent.click(await screen.findByRole("button", { name: "Mostrar dados de acesso" }));
    await screen.findByText("Nenhum acesso entregue ainda.");
    evidence("rollback-empty");
  } finally {
    await sql.unsafe("DROP TRIGGER panel_fault ON proxy_credentials");
  }
});
it("RLS e funções reais não deixam cliente B listar, abrir, revelar ou recuperar pedido A", async () => {
  await save();
  await save("b", OTHER, B);
  signIn(B);
  const list = await listMyProxySubscriptions();
  expect(list.map((s) => s.id)).toEqual([OTHER]);
  expect(await getMyProxySubscription({ data: { id: SUB } })).toBeNull();
  await expect(revealProxyCredentials({ data: { subscriptionId: SUB } })).rejects.toThrow(
    "Acesso negado",
  );
  await expect(syncProxySubscription({ data: { subscriptionId: SUB } })).rejects.toThrow(
    "Acesso negado",
  );
  expect(await listProxyConnectionTests({ data: { subscriptionId: SUB } })).toEqual([]);
  expect(fixture.supplier).not.toHaveBeenCalled();
  mount();
  await screen.findByText("Assinatura não encontrada.");
  expect(document.body.textContent).not.toContain("2001:db8:a");
  evidence("other-owner-denied");
  fixture.id = OTHER;
  cleanup();
  mount();
  fireEvent.click(await screen.findByRole("button", { name: "Mostrar dados de acesso" }));
  await waitFor(() => expect(document.body.textContent).toContain("2001:db8:b::10"));
  expect(document.body.textContent).not.toContain("2001:db8:a");
  evidence("second-owner");
});
it("sem sessão recusa leitura, revelação e recuperação antes de acessar dados", async () => {
  await save();
  signIn(null);
  await expect(listMyProxySubscriptions()).rejects.toThrow("Unauthorized");
  await expect(revealProxyCredentials({ data: { subscriptionId: SUB } })).rejects.toThrow(
    "Unauthorized",
  );
  await expect(syncProxySubscription({ data: { subscriptionId: SUB } })).rejects.toThrow(
    "Unauthorized",
  );
});
it("credencial cifrada alterada ou movida entre pedidos não pode ser revelada", async () => {
  await save();
  await save("b", OTHER, B);
  await sql`UPDATE proxy_credentials b SET ciphertext=a.ciphertext,iv=a.iv FROM proxy_credentials a WHERE b.subscription_id=${OTHER} AND b.supplier_proxy_id='b-1' AND a.subscription_id=${SUB} AND a.supplier_proxy_id='a-1'`;
  signIn(B);
  await expect(revealProxyCredentials({ data: { subscriptionId: OTHER } })).rejects.toThrow();
});
it("papel autenticado não pode ler diretamente a tabela de credenciais cifradas", async () => {
  await save();
  const result = (await panelClient(sql, A).from("proxy_credentials").select("*")) as {
    data: unknown;
    error: { message: string } | null;
  };
  expect(result.data).toBeNull();
  expect(result.error?.message).toContain("permission denied");
});

it("durante consulta em andamento e consulta incerta o painel permanece sem dados não gravados", async () => {
  await expect(save("a", SUB, A, 5)).rejects.toThrow();
  let release: ((v: unknown) => void) | undefined;
  fixture.supplier.mockImplementation(
    () =>
      new Promise((resolve) => {
        release = resolve;
      }),
  );
  mount();
  fireEvent.click(await screen.findByRole("button", { name: "Mostrar dados de acesso" }));
  await screen.findByText("Nenhum acesso entregue ainda.");
  fireEvent.click(screen.getByRole("button", { name: "Atualizar status" }));
  await waitFor(() => expect(fixture.supplier).toHaveBeenCalledTimes(1));
  expect(document.body.textContent).not.toContain("2001:db8:");
  expect(
    (await sql`SELECT count(*)::int AS n FROM proxy_credentials WHERE subscription_id=${SUB}`)[0]?.[
      "n"
    ],
  ).toBe(0);
  evidence("recovery-in-flight");
  if (!release) throw new Error("Deferred supplier missing");
  release(order("a", "supplier-panel-fictitious-a", 5));
  await waitFor(() =>
    expect(
      (screen.getByRole("button", { name: "Atualizar status" }) as HTMLButtonElement).disabled,
    ).toBe(false),
  );
  expect(document.body.textContent).not.toContain("2001:db8:");
  expect(
    (await sql`SELECT state FROM proxy_fulfillments WHERE subscription_id=${SUB}`)[0]?.["state"],
  ).toBe("indeterminate");
  evidence("recovery-still-partial");
});
