import { describe, expect, it, vi } from "vitest";
import { buyClonezinUnits } from "./clonezin.server";

describe("Compra no fornecedor no servidor publicado", () => {
  it("usa a opção de redirecionamento que o servidor publicado aceita", async () => {
    const seen: RequestInit[] = [];
    const fetcher = vi.fn(async (_url: unknown, init?: RequestInit) => {
      seen.push(init ?? {});
      return new Response(JSON.stringify({ status: "success", trans_id: "TX-1", data: [] }));
    });
    const result = await buyClonezinUnits({
      gatewayKey: "k",
      connectionKey: "c",
      quantity: 1,
      fetcher: fetcher as typeof fetch,
    });
    expect(result.transactionId).toBe("TX-1");
    expect(result.units.length).toBeGreaterThan(0);
    // redirect "error" faz o servidor publicado recusar a chamada antes de enviar.
    expect(seen[0]?.redirect).toBe("manual");
    expect(seen[0]?.redirect).not.toBe("error");
  });

  it("recusa um redirecionamento em vez de seguir para outra origem", async () => {
    const fetcher = vi.fn(
      async () =>
        new Response(null, { status: 302, headers: { location: "https://outro-exemplo.test/" } }),
    );
    await expect(
      buyClonezinUnits({
        gatewayKey: "k",
        connectionKey: "c",
        quantity: 1,
        fetcher: fetcher as typeof fetch,
      }),
    ).rejects.toThrow("indisponível");
  });
});
