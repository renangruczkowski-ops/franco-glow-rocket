// @vitest-environment jsdom
import { describe, expect, it, vi, afterEach } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { QueryErrorState } from "./query-state";

afterEach(cleanup);

describe("QueryErrorState", () => {
  it("falha de consulta oferece nova tentativa", () => {
    const retry = vi.fn();
    render(
      <QueryErrorState
        error={new Error("Não foi possível carregar os dados financeiros.")}
        onRetry={retry}
        what="o extrato"
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: /Tentar novamente/ }));
    expect(retry).toHaveBeenCalledTimes(1);
  });
  it("durante a nova tentativa o botão fica desabilitado", () => {
    render(
      <QueryErrorState
        error={new Error("Não foi possível carregar os chamados.")}
        onRetry={() => {}}
        retrying
        what="os chamados"
      />,
    );
    const button = screen.getByRole("button", { name: /Tentando/ });
    expect((button as HTMLButtonElement).disabled).toBe(true);
  });
  it("acesso negado não oferece nova tentativa", () => {
    render(
      <QueryErrorState
        error={new Error("Você não tem permissão para esta ação.")}
        onRetry={() => {}}
        what="o extrato"
      />,
    );
    expect(screen.getByRole("alert").textContent).toContain("não tem permissão");
    expect(screen.queryByRole("button")).toBeNull();
  });
});
