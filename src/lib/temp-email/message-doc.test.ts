import { describe, expect, it } from "vitest";
import { readTempMailLinkColor, tempMailDocStyle } from "./message-doc";

describe("tempMailDocStyle", () => {
  it("pinta os caracteres de branco sobre fundo escuro no tema escuro", () => {
    const doc = tempMailDocStyle("dark");
    expect(doc).toContain("color-scheme:dark");
    expect(doc).toContain("background:Canvas!important");
    expect(doc).toContain("color:CanvasText!important");
  });

  it("acompanha o tema claro em vez de forçar texto branco", () => {
    const doc = tempMailDocStyle("light");
    expect(doc).toContain("color-scheme:light");
    expect(doc).not.toContain("color-scheme:dark");
  });

  it("só devolve estilos: nada que execute script dentro do iframe isolado", () => {
    const doc = tempMailDocStyle("dark");
    expect(doc.startsWith("<style>")).toBe(true);
    expect(doc.endsWith("</style>")).toBe(true);
    expect(doc.toLowerCase()).not.toContain("<script");
    expect(doc.toLowerCase()).not.toContain("onclick");
  });

  it("usa a cor de link recebida e sublinha o link no tema escuro", () => {
    const doc = tempMailDocStyle("dark", "#D9A6F7");
    expect(doc).toContain("color:#D9A6F7!important");
    expect(doc).toContain("text-decoration:underline!important");
    expect(doc).not.toContain("LinkText");
  });

  it("volta à cor do navegador quando nenhuma cor de link é informada", () => {
    expect(tempMailDocStyle("dark")).toContain("color:LinkText!important");
  });

  it("não deixa uma cor maliciosa escapar do bloco de estilo", () => {
    const doc = tempMailDocStyle("dark", "</style><img src=x onerror=alert(1)>");
    expect(doc).toContain("color:LinkText!important");
    expect(doc.toLowerCase()).not.toContain("<img");
    expect(doc.toLowerCase()).not.toContain("onerror");
  });

  it("não força cor nem sublinhado em links que já são botões", () => {
    const doc = tempMailDocStyle("dark", "#D9A6F7");
    expect(doc).toContain(':not([style*="background"])');
    expect(doc).toContain(':not([style*="bgcolor"])');
    expect(doc).toContain(':not([class*="btn"])');
    expect(doc).toContain(':not([class*="button"])');
  });
});

describe("readTempMailLinkColor", () => {
  it("não quebra fora do navegador", () => {
    expect(readTempMailLinkColor()).toBeUndefined();
  });
});
