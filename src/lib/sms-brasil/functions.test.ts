import { beforeEach, describe, expect, it, vi } from "vitest";
const mocks = vi.hoisted(() => ({
  db: { from: vi.fn(), rpc: vi.fn() },
  admin: vi.fn(),
  chains: new Map<string, any>(),
}));
vi.mock("@tanstack/react-start", () => ({
  createServerFn: () => {
    const builder: any = {
      middleware: () => builder,
      inputValidator: () => builder,
      handler: (fn: any) => fn,
    };
    return builder;
  },
}));
vi.mock("@/integrations/supabase/auth-middleware", () => ({ requireSupabaseAuth: {} }));
vi.mock("@/lib/admin-command.functions", () => ({ admin: mocks.admin }));
vi.mock("@/integrations/supabase/client.server", () => ({ supabaseAdmin: mocks.db }));
import {
  getSmsCatalog,
  getSmsAdmin,
  getSmsAccount,
  getSmsReceipt,
  getSmsDiagnostics,
  getSmsActivation,
  getSmsHistory,
  cancelSmsActivation,
  purchaseSms,
  refreshSmsActivation,
  saveSmsSettings,
  syncSmsCatalog,
} from "../sms-brasil.functions";
const context = { userId: "qa-owner", claims: {}, supabase: mocks.db };
function chain(table: string, result: any) {
  const c: any = {};
  for (const name of [
    "select",
    "eq",
    "in",
    "gt",
    "gte",
    "lt",
    "or",
    "ilike",
    "range",
    "order",
    "limit",
    "maybeSingle",
    "insert",
    "update",
    "upsert",
    "delete",
  ])
    c[name] = vi.fn(() => c);
  c.then = (resolve: any, reject: any) => Promise.resolve(result).then(resolve, reject);
  mocks.chains.set(table, c);
  return c;
}
beforeEach(() => {
  vi.clearAllMocks();
  mocks.chains.clear();
  mocks.db.from.mockImplementation((table: string) => {
    if (!mocks.chains.has(table)) throw new Error(`Unexpected table ${table}`);
    return mocks.chains.get(table);
  });
  mocks.db.rpc.mockResolvedValue({ data: true, error: null });
  mocks.admin.mockResolvedValue(mocks.db);
  chain("profiles", { data: { account_status: "active" }, error: null });
  chain("section_visibility", { data: { visible: true }, error: null });
});
// Server-function wrappers are mocked; handlers execute the actual module and DB calls.
const call = (fn: unknown, data?: unknown) =>
  (fn as any)({
    context,
    data:
      fn === getSmsDiagnostics
        ? { page: 0, failuresOnly: false, ...(data as object) }
        : fn === getSmsAdmin
          ? { page: 0, search: "", status: "all", ...(data as object) }
          : data,
  });
describe("SMS handler guard QA (mocked session/DB, no live writes)", () => {
  it("diagnostics paginate allowlisted actions without returning raw audit data", async () => {
    chain("user_roles", { data: [{ role: "admin" }], error: null });
    const records = chain("admin_audit_log", {
      data: [
        {
          id: "qa",
          action: "sms.connection.failed",
          created_at: "2026-10-11",
          reason: "private upstream",
          after_data: { key: "QA private" },
        },
        { id: "other", action: "other.action", created_at: "2026-10-11" },
      ],
      count: 45,
      error: null,
    });
    const result = await call(getSmsDiagnostics, { page: 1, failuresOnly: true });
    expect(result).toMatchObject({
      page: 1,
      hasMore: true,
      entries: [{ id: "qa", failed: true, label: "Falha na consulta de conexão" }],
    });
    expect(result.entries).toHaveLength(1);
    expect(result.entries[0]).not.toHaveProperty("reason");
    expect(result.entries[0]).not.toHaveProperty("after_data");
    expect(records.select).toHaveBeenCalledWith("id,action,created_at", { count: "exact" });
    expect(records.range).toHaveBeenCalledWith(20, 39);
    expect(records.in).toHaveBeenCalledWith("action", ["sms.connection.failed"]);
  });
  it("diagnostic read failure is not an empty log and non-Admin cannot read audit", async () => {
    chain("user_roles", { data: [], error: null });
    await expect(call(getSmsDiagnostics)).rejects.toThrow("restrito ao Admin");
    expect(mocks.db.from).not.toHaveBeenCalledWith("admin_audit_log");
    chain("user_roles", { data: [{ role: "admin" }], error: null });
    chain("admin_audit_log", { data: null, error: { message: "private" } });
    await expect(call(getSmsDiagnostics)).rejects.toThrow("diagnósticos SMS");
  });
  it("receipt refuses another owner before reading private finance", async () => {
    chain("sms_activations", { data: null, error: null });
    await expect(call(getSmsReceipt, { id: "qa-other" })).rejects.toThrow("não encontrada");
    expect(mocks.db.from).not.toHaveBeenCalledWith("sms_activation_finance");
  });
  it("receipt returns only linked owner production ledger fields, never internal cost", async () => {
    const owner = chain("sms_activations", { data: { id: "qa-id" }, error: null });
    chain("sms_activation_finance", {
      data: { ledger_id: "qa-debit", refund_ledger_id: "qa-refund", cost_usd: 12 },
      error: null,
    });
    const ledger = chain("wallet_ledger", {
      data: [
        { id: "qa-debit", real_amount_cents: -100, created_at: "2026-10-11", metadata: "private" },
        { id: "qa-refund", real_amount_cents: 100, created_at: "2026-10-11" },
      ],
      error: null,
    });
    const result = await call(getSmsReceipt, { id: "qa-id" });
    expect(result).toMatchObject({
      state: "available",
      entries: [
        { kind: "purchase", amountCents: -100 },
        { kind: "refund", amountCents: 100 },
      ],
    });
    expect(result.entries[0]).not.toHaveProperty("metadata");
    expect(result).not.toHaveProperty("cost_usd");
    expect(owner.eq).toHaveBeenCalledWith("user_id", context.userId);
    expect(ledger.eq).toHaveBeenCalledWith("user_id", context.userId);
    expect(ledger.eq).toHaveBeenCalledWith("environment", "production");
    expect(ledger.in).toHaveBeenCalledWith("id", ["qa-debit", "qa-refund"]);
    expect(ledger.insert).not.toHaveBeenCalled();
  });
  it("receipt without confirmed links skips wallet and missing linked entries stay incomplete", async () => {
    chain("sms_activations", { data: { id: "qa-id" }, error: null });
    chain("sms_activation_finance", { data: null, error: null });
    expect(await call(getSmsReceipt, { id: "qa-id" })).toEqual({
      entries: [],
      state: "unavailable",
    });
    expect(mocks.db.from).not.toHaveBeenCalledWith("wallet_ledger");
    chain("sms_activation_finance", { data: { ledger_id: "missing" }, error: null });
    chain("wallet_ledger", { data: [], error: null });
    expect(await call(getSmsReceipt, { id: "qa-id" })).toMatchObject({ state: "incomplete" });
  });
  it("receipt read failure is not presented as no financial movement", async () => {
    chain("sms_activations", { data: { id: "qa-id" }, error: null });
    chain("sms_activation_finance", { data: null, error: { message: "QA failure" } });
    await expect(call(getSmsReceipt, { id: "qa-id" })).rejects.toThrow("comprovante SMS");
  });
  it("account counters are exact queries rather than counts of the last 100 rows", async () => {
    chain("wallet_ledger", { data: { real_balance_after_cents: 500 }, error: null });
    chain("sms_favorites", { data: [], error: null });
    const c = chain("sms_activations", { data: [], count: 2001, error: null });
    expect(await call(getSmsAccount)).toMatchObject({
      summary: { total: 2001 },
      balanceCents: 500,
    });
    expect(c.select).toHaveBeenCalledWith("id", { count: "exact", head: true });
    expect(c.eq).toHaveBeenCalledWith("user_id", context.userId);
    expect(c.eq).toHaveBeenCalledWith("environment", "production");
  });
  it("Admin pages filter server-side and fetch finance only for the same activation IDs", async () => {
    chain("user_roles", { data: [{ role: "admin" }], error: null });
    chain("sms_settings", { data: {}, error: null });
    chain("sms_services", { data: [], error: null });
    chain("sms_events", { data: [], error: null });
    const c = chain("sms_activations", { data: [{ id: "qa-1" }], count: 45, error: null });
    const f = chain("sms_activation_finance", { data: [], error: null });
    expect(
      await call(getSmsAdmin, { page: 1, status: "received", search: "Serviço" }),
    ).toMatchObject({ page: 1, hasMore: true });
    expect(c.range).toHaveBeenCalledWith(20, 39);
    expect(c.ilike).toHaveBeenCalledWith("service_name", "%Serviço%");
    expect(c.eq).toHaveBeenCalledWith("status", "received");
    expect(f.in).toHaveBeenCalledWith("activation_id", ["qa-1"]);
    expect(c.select).toHaveBeenCalledWith("id", { count: "exact", head: true });
  });
  it("Admin empty page skips unrelated finance and requires active Admin", async () => {
    chain("user_roles", { data: [{ role: "super_admin" }], error: null });
    chain("sms_settings", { data: {}, error: null });
    chain("sms_services", { data: [], error: null });
    chain("sms_events", { data: [], error: null });
    chain("sms_activations", { data: [], count: 0, error: null });
    expect(await call(getSmsAdmin)).toMatchObject({ finances: [], hasMore: false });
    expect(mocks.db.from).not.toHaveBeenCalledWith("sms_activation_finance");
  });
  it("failed settings pre-read refuses write and intent audit", async () => {
    chain("user_roles", { data: [{ role: "admin" }], error: null });
    const c = chain("sms_settings", { data: null, error: { message: "QA unavailable" } });
    await expect(call(saveSmsSettings, { reason: "QA reason" })).rejects.toThrow(
      "nenhuma alteração aplicada",
    );
    expect(c.upsert).not.toHaveBeenCalled();
    expect(mocks.db.from).not.toHaveBeenCalledWith("admin_audit_log");
  });
  it("history paginates with stable order, owner/environment, status and date bounds", async () => {
    const c = chain("sms_activations", { data: [], count: 45, error: null });
    expect(
      await call(getSmsHistory, {
        page: 1,
        search: "Serviço",
        status: "received",
        from: "2026-10-01",
        to: "2026-10-11",
      }),
    ).toMatchObject({ page: 1, total: 45, hasMore: true });
    expect(c.eq).toHaveBeenCalledWith("user_id", context.userId);
    expect(c.eq).toHaveBeenCalledWith("environment", "production");
    expect(c.eq).toHaveBeenCalledWith("status", "received");
    expect(c.range).toHaveBeenCalledWith(20, 39);
    expect(c.lt).toHaveBeenCalledWith("created_at", "2026-10-12T00:00:00.000Z");
    expect(c.order).toHaveBeenCalledWith("id", { ascending: false });
  });
  it("history errors are not presented as an empty successful page", async () => {
    chain("sms_activations", { data: null, count: null, error: { message: "private error" } });
    await expect(call(getSmsHistory, { page: 0, search: "", status: "all" })).rejects.toThrow(
      "histórico SMS",
    );
  });
  it("cancellation blocks sandbox lookup and never mutates status/wallet", async () => {
    const c = chain("sms_activations", { data: { id: "qa" }, error: null });
    await expect(call(cancelSmsActivation, { id: "qa", confirmed: true })).rejects.toThrow(
      "nenhum estorno",
    );
    expect(c.eq).toHaveBeenCalledWith("environment", "production");
    expect(c.update).not.toHaveBeenCalled();
  });
  it("hidden section returns empty public catalog without querying services", async () => {
    chain("section_visibility", { data: { visible: false }, error: null });
    expect(await call(getSmsCatalog)).toMatchObject({ services: [], purchasesEnabled: false });
    expect(mocks.db.from).not.toHaveBeenCalledWith("sms_services");
  });
  it("unverified settings never query services", async () => {
    chain("sms_settings", {
      data: { country_verified: false, catalog_verified: false },
      error: null,
    });
    expect(await call(getSmsCatalog)).toMatchObject({ services: [], purchasesEnabled: false });
    expect(mocks.db.from).not.toHaveBeenCalledWith("sms_services");
  });
  it("safe public projection excludes internal cost and filters Brazil/verified/allowed", async () => {
    chain("sms_settings", {
      data: { country_verified: true, catalog_verified: true },
      error: null,
    });
    const c = chain("sms_services", {
      data: [
        {
          code: "qa",
          name: "QA",
          available: 2,
          price_cents: 100,
          popular: false,
          updated_at: "2026-10-11",
          cost_usd: 99,
        },
      ],
      error: null,
    });
    const result = await call(getSmsCatalog);
    expect(result.services[0]).not.toHaveProperty("cost_usd");
    expect(c.eq).toHaveBeenCalledWith("allowed", true);
    expect(c.eq).toHaveBeenCalledWith("verified", true);
    expect(c.eq).toHaveBeenCalledWith("country_code", "73");
  });
  it("catalog DB error is not interpreted as stock absence", async () => {
    chain("section_visibility", { data: null, error: { message: "permission" } });
    await expect(call(getSmsCatalog)).rejects.toThrow("Não foi possível");
  });
  it("purchase/repeated requests fail closed without activation or wallet writes", async () => {
    await expect(call(purchaseSms)).rejects.toThrow("Nenhum valor foi descontado");
    await expect(call(purchaseSms)).rejects.toThrow("Nenhum valor foi descontado");
    expect(mocks.db.from).not.toHaveBeenCalledWith("wallet_ledger");
    expect(mocks.db.from).not.toHaveBeenCalledWith("sms_activations");
  });
  it("inactive account stops operations before financial rate slot", async () => {
    chain("profiles", { data: { account_status: "blocked" }, error: null });
    await expect(call(purchaseSms)).rejects.toThrow("ativa");
    expect(mocks.db.rpc).not.toHaveBeenCalled();
  });
  it("owner and environment required on detail; missing row denied", async () => {
    const c = chain("sms_activations", { data: null, error: null });
    await expect(call(getSmsActivation, { id: "qa-id" })).rejects.toThrow("não encontrada");
    expect(c.eq).toHaveBeenCalledWith("user_id", "qa-owner");
    expect(c.eq).toHaveBeenCalledWith("environment", "production");
  });
  it("live refresh preserves historical rows without partial state updates", async () => {
    const c = chain("sms_activations", { data: { id: "qa-id" }, error: null });
    await expect(call(refreshSmsActivation, { id: "qa-id" })).rejects.toThrow(
      "histórico foi preservado",
    );
    expect(c.update).not.toHaveBeenCalled();
    expect(mocks.db.from).not.toHaveBeenCalledWith("sms_events");
  });
  it("finance permission alone never grants SMS Admin to a non-Admin role", async () => {
    chain("user_roles", { data: [], error: null });
    await expect(call(getSmsAdmin)).rejects.toThrow("restrito ao Admin");
  });
  it("sync blocks before supplier calls or bulk writes", async () => {
    chain("user_roles", { data: [{ role: "admin" }], error: null });
    await expect(call(syncSmsCatalog)).rejects.toThrow("Nenhum serviço foi alterado");
    expect(mocks.db.from).not.toHaveBeenCalledWith("sms_services");
  });
  it("commercial settings touch only one settings row and audit intent, never bulk hide", async () => {
    chain("user_roles", { data: [{ role: "admin" }], error: null });
    const audit = chain("admin_audit_log", { data: null, error: null });
    const settings = chain("sms_settings", { data: null, error: null });
    expect(
      await call(saveSmsSettings, {
        maxCostUsd: null,
        usdBrl: null,
        minimumMarginCents: 0,
        allowedServices: [],
        reason: "QA fictício",
      }),
    ).toEqual({ saved: true });
    expect(audit.insert).toHaveBeenCalledWith(
      expect.objectContaining({ action: "sms.settings.requested" }),
    );
    expect(settings.upsert).toHaveBeenCalledWith(
      expect.objectContaining({ id: true, catalog_verified: false }),
    );
    expect(mocks.db.from).not.toHaveBeenCalledWith("sms_services");
  });
});
