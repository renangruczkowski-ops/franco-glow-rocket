import { describe, expect, it } from "vitest";
import { nextPollDelay } from "./polling";

const base = { emptyStreak: 0, lastNewAt: 0, rateLimitedUntil: 0 };
describe("nextPollDelay", () => {
  it("atualiza a cada 10s", () => expect(nextPollDelay(base, 1000, true)).toBe(10_000));
  it("mantém 10s mesmo sem mensagens", () =>
    expect(nextPollDelay({ ...base, emptyStreak: 10 }, 1000, true)).toBe(10_000));
  it("não consulta com a aba escondida", () => expect(nextPollDelay(base, 1000, false)).toBeNull());
  it("continua enquanto a página estiver visível", () =>
    expect(nextPollDelay(base, 10 * 60_000, true)).toBe(10_000));
  it("respeita o limite do fornecedor", () =>
    expect(nextPollDelay({ ...base, rateLimitedUntil: 91_000 }, 1000, true)).toBe(90_000));
});
