import { describe, expect, it } from "vitest";
import { parseProductDetails } from "./product-details-preview";
describe("detalhes por produto", () => {
  it("lê só o que foi salvo e descarta perguntas incompletas", () => {
    const d = parseProductDetails({
      details: {
        verified: true,
        spend: "R$ 10",
        faqs: [
          { question: "A?", answer: "B" },
          { question: "C?", answer: "" },
        ],
      },
    });
    expect(d.verified).toBe(true);
    expect(d.faqs).toEqual([{ question: "A?", answer: "B" }]);
    expect(parseProductDetails(null).verified).toBeNull();
  });
});
