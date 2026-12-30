/** Only documented delivery fields are public; never stringify arbitrary internal metadata. */
export function deliveryValue(payload: unknown): string | null {
  if (!payload || typeof payload !== "object" || Array.isArray(payload)) return null;
  const p = payload as Record<string, unknown>;
  const value = Object.prototype.hasOwnProperty.call(p, "value") ? p["value"] : p["credencial"];
  return typeof value === "string" && value.trim() ? value : null;
}

export function completeDelivery(payload: unknown, quantity: number): boolean {
  if (!Number.isInteger(quantity) || quantity < 1) return false;
  if (!deliveryValue(payload)) return false;
  if (quantity === 1) return true;
  const units = (payload as Record<string, unknown>)["units"];
  return (
    Array.isArray(units) &&
    units.length === quantity &&
    units.every((unit) => deliveryValue(unit) !== null)
  );
}

/** Conteúdo de cada unidade, exatamente como foi entregue (uma posição por unidade). */
export function deliveryUnits(payload: unknown, quantity: number): string[] | null {
  if (!completeDelivery(payload, quantity)) return null;
  if (quantity === 1) {
    const units = (payload as Record<string, unknown>)["units"];
    const one = Array.isArray(units) && units.length === 1 ? deliveryValue(units[0]) : null;
    return [one ?? deliveryValue(payload)!];
  }
  return ((payload as Record<string, unknown>)["units"] as unknown[]).map((u) => deliveryValue(u)!);
}
