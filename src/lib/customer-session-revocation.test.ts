import { expect, it } from "vitest";
import { refuseUnsupportedCustomerRevocation } from "./customer-session-revocation";

it("recusa a operação não suportada, sem declarar que revogou sessões", () => {
  expect(() => refuseUnsupportedCustomerRevocation()).toThrow("Nenhuma sessão foi encerrada");
});
