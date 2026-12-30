import { deliveryUnits } from "./delivery-content";
import { replacementPresentation, unitIdentity } from "./delivery-replacement";

export type ReceivedUnit = {
  id: string | null;
  name: string | null;
  replacement: boolean;
  replaces: string | null;
};
export type ReceivedSummary = {
  units: ReceivedUnit[];
  replacedAt: string | null;
  replacedCount: number;
};

/** O que o cliente recebeu, só com ID e nome de cada unidade — links e senhas nunca saem daqui. */
export function receivedSummary(payload: unknown, quantity: number): ReceivedSummary | null {
  const repair = replacementPresentation(payload, quantity);
  if (repair) {
    return {
      units: repair.units.map((u) => ({
        ...unitIdentity(u.value),
        replacement: u.status === "replacement",
        replaces: u.replaces?.name ?? null,
      })),
      replacedAt: repair.replacedAt,
      replacedCount: repair.expired.length,
    };
  }
  const units = deliveryUnits(payload, quantity);
  if (!units) return null;
  return {
    units: units.map((v) => ({ ...unitIdentity(v), replacement: false, replaces: null })),
    replacedAt: null,
    replacedCount: 0,
  };
}
