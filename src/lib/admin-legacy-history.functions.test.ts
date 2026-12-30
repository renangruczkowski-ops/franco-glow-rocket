import { beforeEach, describe, expect, it, vi } from "vitest";

type Call = { table: string; method: string; args: unknown[] };
const state = vi.hoisted(() => ({
  role: { data: { role: "super_admin" } as unknown, error: null as unknown },
  rows: { data: [] as unknown[], count: 0 as number | null, error: null as unknown },
  rpc: { data: null as unknown, error: null as unknown },
  audit: { error: null as unknown },
  calls: [] as Array<{ table: string; method: string; args: unknown[] }>,
}));

vi.mock("@tanstack/react-start", () => ({
  createServerFn: () => {
    const b: any = { middleware: () => b, inputValidator: () => b, handler: (fn: any) => fn };
    return b;
  },
}));
vi.mock("@/integrations/supabase/auth-middleware", () => ({ requireSupabaseAuth: {} }));
vi.mock("@/integrations/supabase/client.server", () => {
  const record = (table: string, method: string, args: unknown[]) =>
    state.calls.push({ table, method, args } as Call);
  const from = (table: string) => {
    const q: any = {};
    for (const m of ["select", "eq", "order", "range", "or", "limit"])
      q[m] = (...a: unknown[]) => (record(table, m, a), q);
    q.maybeSingle = async () => (table === "user_roles" ? state.role : state.rows);
    q.insert = async (...a: unknown[]) => (record(table, "insert", a), state.audit);
    q.then = (resolve: any) => Promise.resolve(state.rows).then(resolve);
    return q;
  };
  return { supabaseAdmin: { from, rpc: async () => state.rpc } };
});

import {
  exportLegacyHistoryCsv,
  getLegacyHistorySummary,
  listLegacyCustomers,
  listLegacyOrders,
} from "./admin-legacy-history.functions";

const ctx = { context: { userId: "u-1" } };
const customer = {
  id: "1",
  source_key: "k1",
  source_position: 1,
  display_name: "Ana",
  email_normalized: "ana@x.com",
  status: "active",
  status_original: "Ativo",
  total_displayed_cents: "1500",
  source_ref: null,
  auth_link: "none",
  updated_at: "2026-01-01T00:00:00Z",
};
const order = {
  id: "2",
  source_key: "o1",
  order_number: "10",
  status_original: "completed",
  payment_original: "paid",
  payment_method: "pix",
  total_cents: "990",
  environment: "production",
  ordered_at: null,
  ordered_at_original: "",
  customer_email_normalized: null,
  email_link_proof: null,
};

beforeEach(() => {
  state.role = { data: { role: "super_admin" }, error: null };
  state.rows = { data: [], count: 0, error: null };
  state.rpc = { data: { customers: { total: 212 }, orders: { total: 145 } }, error: null };
  state.audit = { error: null };
  state.calls.length = 0;
});

describe("histórico recuperado — acesso", () => {
  it("recusa quem não é Super Admin em todas as funções", async () => {
    state.role = { data: null, error: null };
    await expect((getLegacyHistorySummary as any)(ctx)).rejects.toThrow("Somente Super Admin.");
    await expect(
      (listLegacyCustomers as any)({ ...ctx, data: { page: 1, search: "", status: "all" } }),
    ).rejects.toThrow("Somente Super Admin.");
    await expect(
      (listLegacyOrders as any)({
        ...ctx,
        data: { page: 1, search: "", status: "", environment: "all" },
      }),
    ).rejects.toThrow("Somente Super Admin.");
    await expect(
      (exportLegacyHistoryCsv as any)({ ...ctx, data: { kind: "orders" } }),
    ).rejects.toThrow("Somente Super Admin.");
    expect(state.calls.some((c) => c.table.startsWith("legacy_"))).toBe(false);
  });

  it("falha ao validar o papel não libera acesso", async () => {
    state.role = { data: null, error: { message: "db down" } };
    await expect((getLegacyHistorySummary as any)(ctx)).rejects.toThrow(
      "Não foi possível validar o acesso administrativo.",
    );
  });
});

describe("histórico recuperado — leitura", () => {
  it("falha de consulta vira erro, nunca lista vazia", async () => {
    state.rows = { data: null as never, count: null, error: { message: "boom" } };
    await expect(
      (listLegacyCustomers as any)({ ...ctx, data: { page: 1, search: "", status: "all" } }),
    ).rejects.toThrow("Não foi possível carregar os clientes históricos.");
    await expect(
      (listLegacyOrders as any)({
        ...ctx,
        data: { page: 1, search: "", status: "", environment: "all" },
      }),
    ).rejects.toThrow("Não foi possível carregar os pedidos históricos.");
  });

  it("falha do resumo não aparece como zero", async () => {
    state.rpc = { data: null, error: { message: "x" } };
    await expect((getLegacyHistorySummary as any)(ctx)).rejects.toThrow(
      "Não foi possível carregar o resumo",
    );
  });

  it("mapeia clientes, converte bigint textual e pagina a partir da página pedida", async () => {
    state.rows = { data: [customer], count: 212, error: null };
    const r = await (listLegacyCustomers as any)({
      ...ctx,
      data: { page: 3, search: "", status: "blocked" },
    });
    expect(r.total).toBe(212);
    expect(r.rows[0]).toMatchObject({ name: "Ana", totalCents: 1500, authLink: "none" });
    expect(state.calls).toContainEqual({
      table: "legacy_customers",
      method: "range",
      args: [50, 74],
    });
    expect(state.calls).toContainEqual({
      table: "legacy_customers",
      method: "eq",
      args: ["status", "blocked"],
    });
  });

  it("busca nunca injeta sintaxe de filtro", async () => {
    await (listLegacyCustomers as any)({
      ...ctx,
      data: { page: 1, search: "a%,status.eq.blocked)(*", status: "all" },
    });
    const filter = String(state.calls.find((c) => c.method === "or")?.args[0]);
    const [first, second, ...rest] = filter.split(",");
    expect(rest).toHaveLength(0); // só o separador legítimo entre as duas condições
    expect(first).toBe("display_name.ilike.%a status.eq.blocked%");
    expect(second).toBe("email_normalized.ilike.%a status.eq.blocked%");
    expect(filter).not.toMatch(/[()*"']/);
  });

  it("pedidos mapeiam sem inventar comprador", async () => {
    state.rows = { data: [order], count: 145, error: null };
    const r = await (listLegacyOrders as any)({
      ...ctx,
      data: { page: 1, search: "", status: "completed", environment: "production" },
    });
    expect(r.rows[0]).toMatchObject({
      orderNumber: "10",
      totalCents: 990,
      customerEmail: null,
      linkProof: null,
    });
  });
});

describe("histórico recuperado — exportação", () => {
  it("exporta e registra auditoria", async () => {
    state.rows = { data: [order], count: 1, error: null };
    const r = await (exportLegacyHistoryCsv as any)({ ...ctx, data: { kind: "orders" } });
    expect(r.rows).toBe(1);
    expect(r.csv.split("\n")).toHaveLength(2);
    const audit = state.calls.find((c) => c.table === "admin_audit_log" && c.method === "insert");
    expect(audit?.args[0]).toMatchObject({
      actor_user_id: "u-1",
      action: "legacy_history.export",
      entity_type: "legacy_orders",
      after_data: { rows: 1 },
    });
  });

  it("sem auditoria gravada, a exportação é cancelada e nada é entregue", async () => {
    state.rows = { data: [customer], count: 1, error: null };
    state.audit = { error: { message: "audit down" } };
    await expect(
      (exportLegacyHistoryCsv as any)({ ...ctx, data: { kind: "customers" } }),
    ).rejects.toThrow("Exportação cancelada");
  });
});
