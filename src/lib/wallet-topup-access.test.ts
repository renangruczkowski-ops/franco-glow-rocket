import { describe, expect, it } from "vitest";
import { assertWalletTopupAllowed, TOPUP_LOCKED_MESSAGE } from "@/lib/wallet-topup-access.server";

const db = (eligible: boolean) => ({ rpc: async () => ({ data: eligible, error: null }) }) as never;

describe("recarga da carteira", () => {
  it("cliente que nunca recarregou (e não foi liberado) é barrado com aviso para falar com o atendimento", async () => {
    await expect(assertWalletTopupAllowed(db(false), "u1")).rejects.toThrow(TOPUP_LOCKED_MESSAGE);
  });
  it("cliente que já recarregou ou foi liberado recarrega sem pedir nada", async () => {
    await expect(assertWalletTopupAllowed(db(true), "u1")).resolves.toBeUndefined();
  });
});
