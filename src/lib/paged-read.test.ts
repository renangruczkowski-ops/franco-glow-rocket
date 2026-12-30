import { describe, expect, it } from "vitest";
import { ledgerRange, readAllPages } from "./paged-read";

const rows = Array.from({ length: 2345 }, (_, i) => i);
const page = async (from: number, to: number) => ({ data: rows.slice(from, to + 1), error: null });

describe("leitura em blocos", () => {
  it("lê todas as 2.345 linhas, além do teto de 1.000", async () => {
    expect((await readAllPages(page, "falha")).length).toBe(2345);
  });
  it("falha em qualquer bloco cancela tudo, sem resultado parcial", async () => {
    let n = 0;
    await expect(
      readAllPages(
        async (f, t) => (++n === 2 ? { data: null, error: {} } : page(f, t)),
        "Não foi possível exportar a carteira.",
      ),
    ).rejects.toThrow("Não foi possível exportar a carteira.");
  });
  it("extrato: página 8 cobre as linhas 1.400 a 1.599", () => {
    expect(ledgerRange(8)).toEqual({ from: 1400, to: 1599 });
  });
});
