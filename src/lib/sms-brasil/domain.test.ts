import { describe, it, expect, vi, afterEach } from "vitest";
import {
  parseBalance,
  parseNumber,
  parsePrices,
  parseServices,
  parseStatus,
  purchaseInput,
  quote,
  safeTransition,
  SMS_PRICE_CENTS,
} from "./domain";
import { acquireNumber, cancelNumber, grizzlyRead } from "./grizzly.server";

afterEach(() => vi.unstubAllEnvs());
describe("SMS Brasil QA isolated, no real provider or wallet", () => {
  it("fixed price, ceil centavos and margin protection", () => {
    expect(SMS_PRICE_CENTS).toBe(100);
    expect(quote(0.1, 5.123, 0.15)).toEqual({ costCents: 52, marginCents: 48, allowed: true });
    expect(quote(0.2, 5, 0.3).allowed).toBe(false);
    expect(quote(0.21, 5, 0.2).allowed).toBe(false);
    expect(() => quote(NaN, 5, 1)).toThrow();
  });
  it("Brazil only and valid acquisition response", () => {
    expect(parseNumber("ACCESS_NUMBER:1234:5511999999999")).toEqual({
      providerId: "1234",
      phone: "+5511999999999",
    });
    expect(() => parseNumber("ACCESS_NUMBER:1234:447999999999")).toThrow();
    expect(() => parseNumber("ACCESS_NUMBER:1234:55<script>")).toThrow();
  });
  it("status, SMS, missing code and failures", () => {
    expect(parseStatus("STATUS_WAIT_CODE").status).toBe("awaiting");
    expect(parseStatus("STATUS_OK:123456")).toEqual({ status: "received", code: "123456" });
    expect(parseStatus("STATUS_CANCEL").status).toBe("cancelled");
    expect(() => parseStatus("STATUS_OK:")).toThrow();
    expect(() => parseStatus("BAD_KEY")).toThrow();
    expect(safeTransition("received", "awaiting")).toBe("received");
    expect(safeTransition("received", "cancelled")).toBe("review");
    expect(() => safeTransition("expired", "awaiting")).toThrow();
  });
  it("reject forged country/price/owner and missing confirmation", () => {
    const key = "00000000-0000-4000-8000-000000000001";
    expect(
      purchaseInput.parse({
        service: "qa",
        idempotencyKey: key,
        confirmed: true,
        permittedUse: true,
      }).service,
    ).toBe("qa");
    expect(() =>
      purchaseInput.parse({
        service: "qa",
        country: 0,
        price: 1,
        idempotencyKey: key,
        confirmed: true,
        permittedUse: true,
      }),
    ).toThrow();
    expect(() =>
      purchaseInput.parse({ service: "qa", idempotencyKey: key, confirmed: false }),
    ).toThrow();
  });
  it("safe balance and catalog parsers reject unknown contracts", () => {
    expect(parseBalance("ACCESS_BALANCE:1.23")).toBe(1.23);
    expect(() => parseBalance("ACCESS_BALANCE:-2")).toThrow();
    expect(parseServices([{ code: "qa", name: "Serviço fictício" }])).toHaveLength(1);
    expect(() =>
      parseServices([
        { code: "qa", name: "QA" },
        { code: "qa", name: "QA" },
      ]),
    ).toThrow();
    expect(parsePrices({ "73": { qa: { cost: 0.1, count: 2 } } })).toHaveProperty("qa");
    expect(() => parsePrices({ "73": { qa: [[0.1, 2]] } })).toThrow();
  });
  it("missing key stops before any network call", async () => {
    vi.stubEnv("GRIZZLY_SMS_API_KEY", "");
    const fetcher = vi.fn();
    await expect(grizzlyRead("getBalance", {}, fetcher)).rejects.toThrow("não configurado");
    expect(fetcher).not.toHaveBeenCalled();
  });
  it("supplier errors sanitized without key/URL", async () => {
    vi.stubEnv("GRIZZLY_SMS_API_KEY", "qa-fake-key");
    for (const body of ["BAD_KEY", "NO_BALANCE", "NO_NUMBERS", "SERVICE_UNAVAILABLE_REGION"]) {
      const fetcher = vi.fn(async () => new Response(body));
      await expect(grizzlyRead("getBalance", {}, fetcher)).rejects.not.toThrow("qa-fake-key");
    }
  });
  it("HTTP and timeout cannot turn into successful purchase", async () => {
    vi.stubEnv("GRIZZLY_SMS_API_KEY", "qa-fake-key");
    await expect(
      grizzlyRead(
        "getBalance",
        {},
        vi.fn(async () => new Response("bad", { status: 503 })),
      ),
    ).rejects.toThrow("indisponível");
    await expect(
      grizzlyRead(
        "getBalance",
        {},
        vi.fn(async () => {
          throw new Error("network");
        }),
      ),
    ).rejects.toThrow("tempo");
  });
  it("price request forcibly sets Brazil and validated service", async () => {
    vi.stubEnv("GRIZZLY_SMS_API_KEY", "qa-fake-key");
    const fetcher = vi.fn(async (url: URL | RequestInfo) => {
      const u = new URL(String(url));
      expect(u.searchParams.get("country")).toBe("73");
      expect(u.searchParams.get("service")).toBe("qa");
      return new Response("{}");
    });
    await grizzlyRead("getPrices", { service: "qa" }, fetcher);
  });
  it("real purchases/cancel remain blocked even with key configured", async () => {
    vi.stubEnv("GRIZZLY_SMS_API_KEY", "qa-fake-key");
    await expect(acquireNumber("qa", 0.1)).rejects.toThrow("não estão liberadas");
    await expect(cancelNumber("1")).rejects.toThrow("não estão liberadas");
  });
});
