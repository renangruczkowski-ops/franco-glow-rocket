import { describe, expect, it } from "vitest";
import {
  assertAccountNotBlocked,
  assertManualUnblockAllowed,
  IDENTITY_HOLD_REASON,
  missingAccountData,
} from "./account-verification";
describe("Account data review", () => {
  it("rejects a blocked account even while verification services are deferred", () => {
    expect(() => assertAccountNotBlocked("blocked")).toThrow();
  });
  it("preserves active account access", () => {
    expect(() => assertAccountNotBlocked("active")).not.toThrow();
  });
  it("alerts for missing name CPF and WhatsApp", () => {
    expect(missingAccountData({ display_name: " ", cpf: null, phone: "" })).toEqual([
      "Nome",
      "CPF",
      "WhatsApp",
    ]);
  });
  it("does not consider a username a full name", () => {
    expect(missingAccountData({ cpf: "fictional", phone: "fictional" })).toEqual(["Nome"]);
  });
  it("filled fields alone cannot release an identity hold", () => {
    expect(() => assertManualUnblockAllowed(`${IDENTITY_HOLD_REASON} nome/CPF e WhatsApp`)).toThrow(
      "exige nome/CPF verificados",
    );
  });
  it("keeps ordinary administrative unblock available", () => {
    expect(() => assertManualUnblockAllowed("Bloqueio administrativo")).not.toThrow();
  });
});
