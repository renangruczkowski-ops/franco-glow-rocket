import { describe, expect, it } from "vitest";
import { createThrottle, isSameSite } from "@/lib/login-failure-guard";

describe("createThrottle", () => {
  it("aceita até o limite da janela e recusa depois", () => {
    const t = createThrottle({ limit: 3, windowMs: 1000 });
    expect(t.allow("1.1.1.1", 0)).toBe(true);
    expect(t.allow("1.1.1.1", 10)).toBe(true);
    expect(t.allow("1.1.1.1", 20)).toBe(true);
    expect(t.allow("1.1.1.1", 30)).toBe(false);
  });

  it("libera de novo quando a janela passa", () => {
    const t = createThrottle({ limit: 1, windowMs: 1000 });
    expect(t.allow("ip", 0)).toBe(true);
    expect(t.allow("ip", 500)).toBe(false);
    expect(t.allow("ip", 1500)).toBe(true);
  });

  it("não mistura as chaves", () => {
    const t = createThrottle({ limit: 1, windowMs: 1000 });
    expect(t.allow("a", 0)).toBe(true);
    expect(t.allow("b", 0)).toBe(true);
    expect(t.allow("a", 0)).toBe(false);
  });

  it("não guarda mais do que o máximo de chaves", () => {
    const t = createThrottle({ limit: 1, windowMs: 1000, maxKeys: 2 });
    t.allow("a", 0);
    t.allow("b", 0);
    t.allow("c", 0);
    // "a" saiu da memória: volta a ser aceito, o limite nunca estoura a RAM.
    expect(t.allow("a", 0)).toBe(true);
  });
});

describe("isSameSite", () => {
  it("aceita a própria loja", () => {
    expect(isSameSite("https://francocontingencia.com", ["francocontingencia.com"])).toBe(true);
    expect(isSameSite("http://localhost:8080", ["localhost:8080"])).toBe(true);
  });

  it("recusa outro site, origem forjada ou chamada sem origem", () => {
    expect(isSameSite("https://golpe.example", ["francocontingencia.com"])).toBe(false);
    expect(
      isSameSite("https://francocontingencia.com.evil.example", ["francocontingencia.com"]),
    ).toBe(false);
    expect(isSameSite(null, ["francocontingencia.com"])).toBe(false);
    expect(isSameSite("https://francocontingencia.com", [])).toBe(false);
  });
});
