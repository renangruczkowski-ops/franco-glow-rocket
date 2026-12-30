const PAY: Record<string, string> = {
  confirmed: "Confirmado",
  pending: "Pendente",
  awaiting: "Aguardando",
  failed: "Falhou",
  refunded: "Reembolsado",
  cancelled: "Cancelado",
  expired: "Expirado",
};
const ST: Record<string, string> = {
  awaiting_payment: "Aguardando pagamento",
  paid: "Pago",
  processing: "Processando",
  awaiting_delivery: "Aguardando entrega",
  delivered: "Entregue",
  completed: "Concluído",
  cancelled: "Cancelado",
  refunded: "Reembolsado",
  charged_back: "Estornado",
  pending: "Pendente",
  failed: "Falhou",
};
export const paymentLabel = (s: string) => PAY[s] ?? s;
export const orderStatusLabel = (s: string) => ST[s] ?? s;
