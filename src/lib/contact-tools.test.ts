import { describe, expect, it } from "vitest";
import {
  extensionLinks,
  officialWhatsapp,
  whatsappAudience,
  whatsappContactHref,
} from "./contact-tools";

const NUMERO_OFICIAL = "https://wa.me/554788437993";
describe("Públicos dos contatos", () => {
  it("atendimento somente na Home", () => {
    expect(whatsappAudience("/", false)).toBe("atendimento");
    expect(whatsappAudience("/loja", true)).toBeNull();
  });
  it("suporte interno exige sessão", () => {
    expect(whatsappAudience("/dashboard/pedidos", true)).toBe("suporte");
    expect(whatsappAudience("/dashboard/pedidos", false)).toBeNull();
    expect(whatsappAudience("/login", true)).toBeNull();
  });
  it("aceita só destinos oficiais de WhatsApp", () => {
    expect(officialWhatsapp("https://wa.me/5547999087742")).toBe("https://wa.me/5547999087742");
    expect(officialWhatsapp("https://example.com")).toBeNull();
  });
  it("extensões somente em lojas oficiais", () => {
    expect(
      extensionLinks({
        "tools.extensions": JSON.stringify([
          { name: "Extensão", url: "https://chromewebstore.google.com/detail/example" },
          { name: "Falsa", url: "https://example.com" },
        ]),
      }),
    ).toEqual([{ name: "Extensão", url: "https://chromewebstore.google.com/detail/example" }]);
  });
  it("atendimento e suporte usam o número da dona quando nada foi salvo", () => {
    expect(whatsappContactHref("atendimento", {})).toBe(NUMERO_OFICIAL);
    expect(whatsappContactHref("suporte", {})).toBe(NUMERO_OFICIAL);
  });
  it("número salvo no Admin tem prioridade", () => {
    expect(
      whatsappContactHref("atendimento", {
        "contact.attendance_whatsapp": "https://wa.me/5511999999999",
      }),
    ).toBe("https://wa.me/5511999999999");
    expect(
      whatsappContactHref("suporte", { "contact.support_whatsapp": "https://wa.me/5511988888888" }),
    ).toBe("https://wa.me/5511988888888");
  });
  it("valor salvo inválido não substitui o número oficial", () => {
    expect(
      whatsappContactHref("atendimento", { "contact.attendance_whatsapp": "https://example.com" }),
    ).toBe(NUMERO_OFICIAL);
    expect(whatsappContactHref("suporte", { "contact.support_whatsapp": "" })).toBe(NUMERO_OFICIAL);
  });
});
