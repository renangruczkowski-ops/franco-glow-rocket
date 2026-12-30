import { describe, expect, it } from "vitest";
import {
  mergeStorefrontMeta,
  readStorefrontMeta,
  storefrontMetaSchema,
} from "./product-attributes";

const legacy = {
  tag: "Pronta entrega",
  list: ["Com 2FA", "Cookies"],
  rank: 80,
  supplier_ref: "X-1",
  nested: { a: 1 },
};

describe("products.attributes", () => {
  it("preserva chaves não reconhecidas ao editar", () => {
    const out = mergeStorefrontMeta(legacy, { tag: "Verificada", list: ["Limite ativo"], rank: 5 });
    expect(out).toEqual({
      tag: "Verificada",
      list: ["Limite ativo"],
      rank: 5,
      supplier_ref: "X-1",
      nested: { a: 1 },
    });
  });
  it("salvar sem mudanças devolve o mesmo JSON", () => {
    expect(mergeStorefrontMeta(legacy, readStorefrontMeta(legacy))).toEqual(legacy);
  });
  it("campos vazios removem só a própria chave", () => {
    expect(mergeStorefrontMeta(legacy, { tag: "", list: [], rank: null })).toEqual({
      supplier_ref: "X-1",
      nested: { a: 1 },
    });
  });
  it("aceita JSON ausente ou inválido sem quebrar", () => {
    expect(mergeStorefrontMeta(null, { tag: "Novo", list: [" a ", ""], rank: 1 })).toEqual({
      tag: "Novo",
      list: ["a"],
      rank: 1,
    });
    expect(readStorefrontMeta([1, 2])).toEqual({ tag: "", list: [], rank: null });
  });
  it("não muta o objeto original", () => {
    const copy = structuredClone(legacy);
    mergeStorefrontMeta(legacy, { tag: "", list: [], rank: null });
    expect(legacy).toEqual(copy);
  });
  it("valida limites", () => {
    expect(
      storefrontMetaSchema.safeParse({ tag: "x".repeat(41), list: [], rank: null }).success,
    ).toBe(false);
    expect(
      storefrontMetaSchema.safeParse({ tag: "", list: Array(13).fill("a"), rank: null }).success,
    ).toBe(false);
    expect(storefrontMetaSchema.safeParse({ tag: "", list: [], rank: -1 }).success).toBe(false);
  });
});
