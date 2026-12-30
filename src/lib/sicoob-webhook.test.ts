import { afterEach, describe, expect, it, vi } from "vitest";
const { apply } = vi.hoisted(() => ({ apply: vi.fn() }));
vi.mock("@/lib/sicoob.server", () => ({ applySicoobCob: apply }));
import { handleSicoobWebhook } from "./sicoob-webhook.server";

afterEach(() => {
  vi.unstubAllEnvs();
  apply.mockReset();
});
describe("Sicoob webhook recovery (isolated mock)", () => {
  it("returns failure instead of acknowledging an unprocessed payment, then accepts retry", async () => {
    vi.stubEnv("SICOOB_WEBHOOK_TOKEN", "isolated-test-token");
    const request = () =>
      new Request("https://example.test/webhook?t=isolated-test-token/pix", {
        method: "POST",
        body: JSON.stringify({ pix: [{ txid: "12345678901234567890123456" }] }),
      });
    apply.mockRejectedValueOnce(new Error("isolated temporary failure"));
    expect((await handleSicoobWebhook(request())).status).toBe(503);
    apply.mockResolvedValueOnce({ matched: true, result: "delivered" });
    expect((await handleSicoobWebhook(request())).status).toBe(200);
    apply.mockResolvedValueOnce({ matched: true, result: "already_confirmed" });
    expect((await handleSicoobWebhook(request())).status).toBe(200);
    expect(apply).toHaveBeenCalledTimes(3);
  });
});
