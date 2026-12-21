import { describe, expect, it } from "vitest";
import { abbreviateName, averageRating, feedbackErrorMessage } from "./product-feedback";

describe("product feedback rules", () => {
  it("abrevia o nome do cliente sem expor e-mail", () => {
    expect(abbreviateName("Bruno Marques Luz")).toBe("Bruno L.");
    expect(abbreviateName("bruno@gmail.com")).toBe("Bruno");
    expect(abbreviateName("")).toBe("Cliente Franco");
  });
  it("média só com notas de 1 a 5; sem avaliações = null", () => {
    expect(averageRating([])).toBeNull();
    expect(averageRating([5, 4, 4])).toBe(4.3);
    expect(averageRating([0, 6, 5])).toBe(5);
  });
  it("limite diário de perguntas é 5", () => {
    expect(feedbackErrorMessage("question_daily_limit")).toContain("5 perguntas");
  });
  it("avaliação exige pedido pago e entregue", () => {
    expect(feedbackErrorMessage("review_not_eligible")).toContain("pagos e entregues");
  });
});
