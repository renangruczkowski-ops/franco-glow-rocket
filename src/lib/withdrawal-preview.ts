export type PreviewFulfillment = "ready" | "withdrawal" | "unknown";
export type PreviewPurchaseStage = "before_purchase" | "awaiting_payment" | "confirmed";

/** Simulation only: never infer fulfillment from display stock or a product ID. */
export function previewWithdrawalNotice(
  stage: PreviewPurchaseStage,
  fulfillment: PreviewFulfillment,
): boolean {
  return stage === "confirmed" && fulfillment === "withdrawal";
}
