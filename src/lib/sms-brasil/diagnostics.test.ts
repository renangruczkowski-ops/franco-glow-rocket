import { describe, expect, it, vi, afterEach } from "vitest";
import { GrizzlyError, grizzlyRead, safeProviderFailure } from "./grizzly.server";
afterEach(() => vi.unstubAllEnvs());
describe("SMS sanitized diagnostics", () => {
  it("unknown exceptions cannot leak URL, key, headers or payload", () => {
    const error = new Error("https://supplier/?api_key=FAKE_QA_SECRET Authorization: FAKE_TOKEN");
    expect(safeProviderFailure(error)).toEqual({
      kind: "response",
      message: "Não foi possível validar a resposta do fornecedor.",
    });
    expect(JSON.stringify(safeProviderFailure(error))).not.toContain("FAKE_QA_SECRET");
  });
  it("preserves only allowlisted operational classifications", () => {
    for (const kind of [
      "configuration",
      "authentication",
      "timeout",
      "http",
      "stock",
      "balance",
      "region",
      "blocked",
      "response",
    ] as const)
      expect(safeProviderFailure(new GrizzlyError(kind)).kind).toBe(kind);
  });
  it("failed response stream is sanitized", async () => {
    vi.stubEnv("GRIZZLY_SMS_API_KEY", "FAKE_QA_SECRET");
    const response = new Response("QA");
    vi.spyOn(response, "text").mockRejectedValue(new Error("FAKE_QA_SECRET"));
    const fetcher = vi.fn(async () => response);
    await expect(grizzlyRead("getBalance", {}, fetcher)).rejects.toThrow("validar a resposta");
  });
});
