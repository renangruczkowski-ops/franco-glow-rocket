import { describe, expect, it } from "vitest";
import { isValidIp } from "./request-ip";
describe("IP confiável", () => {
  it("aceita IPv4", () => expect(isValidIp("155.2.219.115")).toBe(true));
  it("aceita IPv6", () => expect(isValidIp("2804:14c:5b:8000::1")).toBe(true));
  it("recusa lista de X-Forwarded-For", () => expect(isValidIp("1.2.3.4, 5.6.7.8")).toBe(false));
  it("recusa texto qualquer", () => expect(isValidIp("<script>")).toBe(false));
});
import { trustedIp } from "./request-ip";
describe("origem do IP", () => {
  it("descarta cabeçalho forjado fora da borda confiável", () =>
    expect(trustedIp("1.2.3.4", false)).toBeNull());
  it("aceita cabeçalho válido vindo da borda", () =>
    expect(trustedIp("1.2.3.4", true)).toBe("1.2.3.4"));
  it("borda com valor inválido vira indisponível", () =>
    expect(trustedIp("1.2.3.4, 5.6.7.8", true)).toBeNull());
});
