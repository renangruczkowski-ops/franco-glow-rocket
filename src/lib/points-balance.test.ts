import { describe, expect, it } from "vitest";
import { sumCustomerPoints } from "./points-balance";

type Row = { id: string; user_id: string; environment: string; points: number };
const A = "00000000-0000-4000-8000-00000000000a";
const B = "00000000-0000-4000-8000-00000000000b";

function fakeDb(rows: Row[]) {
  return {
    from: () => ({
      select: () => ({
        eq: (_k: "user_id", user: string) => ({
          eq: (_e: "environment", env: string) => ({
            order: () => ({
              range: async (a: number, b: number) => ({
                data: rows
                  .filter((r) => r.user_id === user && r.environment === env)
                  .sort((x, y) => x.id.localeCompare(y.id))
                  .slice(a, b + 1)
                  .map((r) => ({ points: r.points })),
                error: null,
              }),
            }),
          }),
        }),
      }),
    }),
  };
}

// 2.500 lançamentos fictícios do cliente A em produção: 2.000 créditos de +10 e 500 débitos de -4 → 18.000.
const rows: Row[] = [];
for (let i = 0; i < 2500; i++)
  rows.push({
    id: `a-${String(i).padStart(5, "0")}`,
    user_id: A,
    environment: "production",
    points: i < 2000 ? 10 : -4,
  });
for (let i = 0; i < 300; i++)
  rows.push({ id: `s-${i}`, user_id: A, environment: "sandbox", points: 1000 });
for (let i = 0; i < 250; i++)
  rows.push({ id: `b-${i}`, user_id: B, environment: "production", points: 7 });

describe("saldo de pontos do cliente", () => {
  it("soma todos os lançamentos de produção, além dos 200 mais recentes", async () => {
    expect(await sumCustomerPoints(fakeDb(rows) as never, A)).toBe(18000);
  });
  it("Sandbox não entra no saldo de produção", async () => {
    expect(await sumCustomerPoints(fakeDb(rows) as never, A, "sandbox")).toBe(300000);
  });
  it("outro cliente tem saldo próprio", async () => {
    expect(await sumCustomerPoints(fakeDb(rows) as never, B)).toBe(1750);
  });
  it("conta sem pontos fica com zero", async () => {
    expect(
      await sumCustomerPoints(fakeDb(rows) as never, "00000000-0000-4000-8000-0000000000cc"),
    ).toBe(0);
  });
  it("falha de leitura vira erro, nunca zero", async () => {
    const broken = {
      from: () => ({
        select: () => ({
          eq: () => ({
            eq: () => ({
              order: () => ({ range: async () => ({ data: null, error: { message: "x" } }) }),
            }),
          }),
        }),
      }),
    };
    await expect(sumCustomerPoints(broken as never, A)).rejects.toThrow(
      "Não foi possível calcular seus pontos.",
    );
  });
});
