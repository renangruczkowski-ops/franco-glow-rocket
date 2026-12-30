/* eslint-disable @typescript-eslint/no-explicit-any -- mocks de teste */
import { beforeEach, describe, expect, it, vi } from "vitest";

type Call = { table: string; method: string; args: unknown[] };
const state = vi.hoisted(() => ({
  role: { data: { role: "super_admin" } as unknown, error: null as unknown },
  rows: { data: [] as unknown, count: 0 as number | null, error: null as unknown },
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
  return { supabaseAdmin: { from, rpc: async () => ({ data: null, error: null }) } };
});

import {
  getLegacyOrderDetail,
  getLegacySupportTicketMessages,
  listLegacySupportTickets,
  listLegacyWalletMovements,
} from "./admin-legacy-history.functions";

const ctx = { context: { userId: "u-1" } };
const ticket = {
  ticket_number: "84",
  status_original: "Fechado",
  subject: "tempo entrega",
  customer_name: "Cliente Teste",
  customer_email_normalized: "cliente@teste.dev",
  opened_at_original: "28/12/2026, 19:49:34",
  message_count: "1",
};
const message = {
  position: 1,
  author_original: "Cliente",
  sent_at_original: "28/12/2026, 19:49:34",
  body: "<img src=x onerror=alert(1)> Temp para entrega",
};
const movement = {
  id: "m1",
  occurred_at: "2026-12-04T12:46:19Z",
  entry_type: "purchase",
  real_cents: "-73950",
  promo_cents: "0",
  description: "Pedido #186",
  environment: "production",
  linked_order_number: "186",
  linked_email_normalized: "cliente@teste.dev",
  link_evidence: "descricao cita Pedido #186",
};

beforeEach(() => {
  state.role = { data: { role: "super_admin" }, error: null };
  state.rows = { data: [], count: 0, error: null };
  state.audit = { error: null };
  state.calls = [];
});

describe("histórico recuperado: acesso", () => {
  it("nega a quem não é Super Admin, sem ler nenhuma tabela legacy_*", async () => {
    state.role = { data: null, error: null };
    await expect(getLegacyOrderDetail({ ...ctx, data: { sourceKey: "k" } })).rejects.toThrow(
      "Somente Super Admin.",
    );
    await expect(
      listLegacySupportTickets({ ...ctx, data: { page: 1, search: "", status: "all" } }),
    ).rejects.toThrow("Somente Super Admin.");
    await expect(
      getLegacySupportTicketMessages({ ...ctx, data: { ticketNumber: 84 } }),
    ).rejects.toThrow("Somente Super Admin.");
    await expect(
      listLegacyWalletMovements({ ...ctx, data: { page: 1, search: "" } }),
    ).rejects.toThrow("Somente Super Admin.");
    expect(state.calls.filter((c) => c.table.startsWith("legacy_"))).toHaveLength(0);
  });
});

describe("detalhes do pedido histórico", () => {
  it("mapeia os campos e não expõe conteúdo entregue", async () => {
    state.rows = {
      data: {
        customer_name: "Ana",
        items_text: "1x Produto",
        delivery_recorded: true,
        delivered_at_original: "23/12/2026, 14:09",
        status_original: "completed",
        payment_original: "confirmed",
      },
      count: null,
      error: null,
    };
    const r = await getLegacyOrderDetail({
      ...ctx,
      data: { sourceKey: "franco-original:order:226" },
    });
    expect(r).toEqual({
      customerName: "Ana",
      itemsText: "1x Produto",
      deliveryRecorded: true,
      deliveredAtOriginal: "23/12/2026, 14:09",
      currentStatus: "completed",
      currentPayment: "confirmed",
    });
    expect(state.calls).toContainEqual({
      table: "legacy_order_details",
      method: "eq",
      args: ["source_key", "franco-original:order:226"],
    });
  });
  it("devolve null quando não há detalhes e falha de forma clara em erro de consulta", async () => {
    state.rows = { data: null, count: null, error: null };
    expect(await getLegacyOrderDetail({ ...ctx, data: { sourceKey: "x" } })).toBeNull();
    state.rows = { data: null, count: null, error: { message: "boom" } };
    await expect(getLegacyOrderDetail({ ...ctx, data: { sourceKey: "x" } })).rejects.toThrow(
      "Não foi possível carregar os detalhes do pedido histórico.",
    );
  });
});

describe("chamados históricos", () => {
  it("lista com paginação, filtro de situação e busca sanitizada", async () => {
    state.rows = { data: [ticket], count: 77, error: null };
    const r = await listLegacySupportTickets({
      ...ctx,
      data: { page: 2, search: "entrega", status: "Fechado" },
    });
    expect(r.total).toBe(77);
    expect(r.rows[0]).toMatchObject({ ticketNumber: 84, status: "Fechado", messageCount: 1 });
    const t = state.calls.filter((c) => c.table === "legacy_support_tickets");
    expect(t).toContainEqual({
      table: "legacy_support_tickets",
      method: "eq",
      args: ["status_original", "Fechado"],
    });
    expect(t.some((c) => c.method === "or")).toBe(true);
    expect(t.some((c) => c.method === "range")).toBe(true);
  });
  it("falha de consulta não vira lista vazia", async () => {
    state.rows = { data: null, count: null, error: { message: "boom" } };
    await expect(
      listLegacySupportTickets({ ...ctx, data: { page: 1, search: "", status: "all" } }),
    ).rejects.toThrow("Não foi possível carregar os chamados históricos.");
  });
  it("mensagens: ordem por posição, texto preservado como texto e leitura auditada", async () => {
    state.rows = { data: [message], count: null, error: null };
    const r = await getLegacySupportTicketMessages({ ...ctx, data: { ticketNumber: 84 } });
    expect(r.messages).toEqual([
      {
        position: 1,
        author: "Cliente",
        sentAtOriginal: "28/12/2026, 19:49:34",
        body: "<img src=x onerror=alert(1)> Temp para entrega",
      },
    ]);
    const m = state.calls.filter((c) => c.table === "legacy_support_messages");
    expect(m).toContainEqual({
      table: "legacy_support_messages",
      method: "eq",
      args: ["ticket_source_key", "franco-original:ticket:84"],
    });
    expect(m).toContainEqual({
      table: "legacy_support_messages",
      method: "order",
      args: ["position", { ascending: true }],
    });
    const audit = state.calls.find((c) => c.table === "admin_audit_log" && c.method === "insert");
    expect((audit?.args[0] as Record<string, unknown>)["action"]).toBe(
      "legacy_history.read_ticket",
    );
    expect((audit?.args[0] as Record<string, unknown>)["entity_id"]).toBe("84");
  });
  it("sem auditoria a leitura das mensagens é cancelada", async () => {
    state.rows = { data: [message], count: null, error: null };
    state.audit = { error: { message: "audit down" } };
    await expect(
      getLegacySupportTicketMessages({ ...ctx, data: { ticketNumber: 84 } }),
    ).rejects.toThrow("Leitura cancelada");
  });
});

describe("carteira histórica", () => {
  it("lista lançamentos, mapeia valores e soma sem tratar como saldo", async () => {
    state.rows = { data: [movement], count: 41, error: null };
    const r = await listLegacyWalletMovements({ ...ctx, data: { page: 1, search: "Pedido" } });
    expect(r.total).toBe(41);
    expect(r.rows[0]).toMatchObject({
      entryType: "purchase",
      realCents: -73950,
      linkedOrderNumber: "186",
      linkedEmail: "cliente@teste.dev",
    });
    expect(r.sumRealCents).toBe(-73950);
    expect(r.sumPromoCents).toBe(0);
  });
  it("nenhuma função do histórico grava em tabela operacional", async () => {
    state.rows = { data: [movement], count: 1, error: null };
    await listLegacyWalletMovements({ ...ctx, data: { page: 1, search: "" } });
    const writes = state.calls.filter((c) => c.method === "insert");
    expect(writes).toHaveLength(0);
  });
});
