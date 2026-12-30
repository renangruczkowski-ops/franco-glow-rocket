import { describe, expect, it } from "vitest";
import { isReplacementRequest, stageDateTime, ticketStage } from "./replacement-status";

describe("etapas da reposição", () => {
  it("chamado aberto = pendente", () => expect(ticketStage("open")).toBe("pending"));
  it("chamado em atendimento ou aguardando o cliente = em andamento", () => {
    expect(ticketStage("in_progress")).toBe("in_progress");
    expect(ticketStage("waiting_customer")).toBe("in_progress");
  });
  it("chamado encerrado = concluída", () => expect(ticketStage("closed")).toBe("done"));
});

describe("quais chamados são pedidos de reposição", () => {
  it("categoria Entrega conta", () =>
    expect(isReplacementRequest({ subject: "link da bm", category: "Entrega" })).toBe(true));
  it("assunto de acesso à BM conta", () =>
    expect(isReplacementRequest({ subject: "Acesso de BM", category: "Pedidos" })).toBe(true));
  it("login de e-mail e pagamento não contam", () => {
    expect(isReplacementRequest({ subject: "E-MAIL NAO LOGA", category: "Pedidos" })).toBe(false);
    expect(isReplacementRequest({ subject: "zap pedido grande", category: "Pagamentos" })).toBe(
      false,
    );
  });
});

it("data e horário no horário de São Paulo", () => {
  expect(stageDateTime("2026-11-18T11:18:35Z")).toBe("18/11/2026 às 08:18");
});
