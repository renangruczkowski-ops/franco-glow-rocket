import { afterEach, describe, expect, it, vi } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";
import { createMailTmStorage } from "./mail-tm-storage.server";

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
});
describe("Reserva Mail.tm com latência e despacho de uso único", () => {
  it("corrige a falha acima de 100ms sem repetir nem devolver a reserva", async () => {
    vi.stubEnv("TEMP_EMAIL_CREDENTIALS_KEY_V1", "test-only".repeat(10));
    vi.spyOn(performance, "now")
      .mockReturnValueOnce(0)
      .mockReturnValueOnce(150)
      .mockReturnValueOnce(200);
    const rpc = vi.fn(async () => ({ data: [{ allowed: true, retry_after_ms: 0 }], error: null }));
    const store = createMailTmStorage(
      { rpc } as unknown as SupabaseClient<Database>,
      "owner",
      "lease",
    );
    await expect(store.acquirePermit()).resolves.toBeUndefined();
    expect(() => store.consumeDispatchPermit()).not.toThrow();
    expect(() => store.consumeDispatchPermit()).toThrow("permit_expired");
    expect(rpc).toHaveBeenCalledTimes(1);
  });
  it("falha fechada quando a resposta demora quatro segundos, sem renovação", async () => {
    vi.stubEnv("TEMP_EMAIL_CREDENTIALS_KEY_V1", "test-only".repeat(10));
    vi.spyOn(performance, "now").mockReturnValueOnce(0).mockReturnValueOnce(4000);
    const rpc = vi.fn(async () => ({ data: [{ allowed: true, retry_after_ms: 0 }], error: null }));
    const store = createMailTmStorage(
      { rpc } as unknown as SupabaseClient<Database>,
      "owner",
      "lease",
    );
    await expect(store.acquirePermit()).rejects.toMatchObject({ message: "permit_expired" });
    expect(() => store.consumeDispatchPermit()).toThrow("permit_expired");
    expect(rpc).toHaveBeenCalledTimes(1);
  });
  it("bloqueia no transporte se o servidor espera depois de receber a reserva", async () => {
    vi.stubEnv("TEMP_EMAIL_CREDENTIALS_KEY_V1", "test-only".repeat(10));
    vi.spyOn(performance, "now")
      .mockReturnValueOnce(0)
      .mockReturnValueOnce(150)
      .mockReturnValueOnce(4000);
    const rpc = vi.fn(async () => ({ data: [{ allowed: true, retry_after_ms: 0 }], error: null }));
    const store = createMailTmStorage(
      { rpc } as unknown as SupabaseClient<Database>,
      "owner",
      "lease",
    );
    await store.acquirePermit();
    const transport = vi.fn();
    expect(() => {
      store.consumeDispatchPermit();
      transport();
    }).toThrow("permit_expired");
    expect(transport).not.toHaveBeenCalled();
  });
  it.each([
    { data: [{ allowed: false, retry_after_ms: 5000 }], error: null },
    { data: null, error: { message: "unavailable" } },
  ])("nega transporte quando o controle conjunto recusa ou falha", async (result) => {
    vi.stubEnv("TEMP_EMAIL_CREDENTIALS_KEY_V1", "test-only".repeat(10));
    const store = createMailTmStorage(
      { rpc: vi.fn(async () => result) } as unknown as SupabaseClient<Database>,
      "owner",
      "lease",
    );
    await expect(store.acquirePermit()).rejects.toBeDefined();
    expect(() => store.consumeDispatchPermit()).toThrow("permit_expired");
  });
});
