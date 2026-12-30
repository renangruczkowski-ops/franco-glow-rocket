// @vitest-environment jsdom
import React from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MobileDelivery } from "../components/mobile-delivery";
import { unitFields } from "./customer-units";

const raw = [
  "  FICTICIO-228 - exemplo - https://example.invalid/acesso?q=1 - final  ",
  "FICTICIO-233 - outro-exemplo - http://example.invalid/acesso#trecho - fim",
];

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe("conteúdo fictício sem formato: ações da entrega", () => {
  it("revela, copia e baixa as unidades inteiras, separadas por linha em branco", async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    vi.stubGlobal("isSecureContext", true);
    Object.defineProperty(navigator, "clipboard", {
      configurable: true,
      get: () => ({ writeText }),
    });
    let downloaded: Blob | undefined;
    vi.stubGlobal(
      "URL",
      Object.assign(URL, {
        createObjectURL: vi.fn((blob: Blob) => {
          downloaded = blob;
          return "blob:ficticio";
        }),
        revokeObjectURL: vi.fn(),
      }),
    );
    vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});
    const fetchValue = vi.fn(async (index: number, label: string) => {
      if (label !== "Conteúdo original" || raw[index] === undefined)
        throw new Error("Campo inesperado");
      return raw[index];
    });
    const units = raw.map((value, index) => {
      const fields = unitFields(value);
      return { index, structured: fields !== null, fields: fields ?? [] };
    });
    expect(units.map((u) => u.structured)).toEqual([false, false]);
    render(
      <MobileDelivery
        units={units}
        total={2}
        filtered={false}
        fileBase="ficticio"
        noun="Unidade fictícia"
        fetchValue={fetchValue}
      />,
    );
    expect(document.body.textContent).not.toContain(raw[0]);
    fireEvent.click(screen.getByRole("button", { name: "Revelar tudo" }));
    await waitFor(() => expect(document.querySelector("pre")?.textContent).toBe(raw.join("\n\n")));
    fireEvent.click(screen.getByRole("button", { name: "Minimizar" }));
    expect(document.querySelector("pre")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Copiar tudo" }));
    await waitFor(() => expect(writeText).toHaveBeenLastCalledWith(raw.join("\n\n")));
    fireEvent.click(screen.getByRole("button", { name: "Baixar dados" }));
    await waitFor(() => expect(downloaded).toBeDefined());
    const blob = downloaded;
    if (!blob) throw new Error("Nenhum arquivo gerado");
    const text = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result));
      reader.onerror = reject;
      reader.readAsText(blob);
    });
    expect(text).toBe(raw.join("\n\n"));
    fireEvent.click(screen.getByRole("button", { name: "Dados separados por campo" }));
    fireEvent.click(screen.getByRole("button", { name: /^Revelar$/ }));
    await waitFor(() => expect(document.querySelector(".mdl-value")?.textContent).toBe(raw[0]));
    fireEvent.click(screen.getByRole("button", { name: /^Copiar$/ }));
    await waitFor(() => expect(writeText).toHaveBeenLastCalledWith(raw[0]));
    fireEvent.click(screen.getByRole("button", { name: "Copiar esta unidade" }));
    await waitFor(() => expect(writeText).toHaveBeenLastCalledWith(raw[0]));
  });
});
