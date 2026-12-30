// @vitest-environment jsdom
import React from "react";
import { afterEach, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { unitFields } from "./customer-units";

const fixture = vi.hoisted(() => ({
  raw: "Produto: Conta Google fictícia\nE-mail: conta@example.invalid\nSenha: SENHA_FICTICIA\nChave de configuração do 2FA: CHAVE_FICTICIA\nID Google: ID_FICTICIO",
  data: {} as unknown,
}));
vi.mock("@tanstack/react-router", () => ({
  createFileRoute: () => (options: object) => ({
    options,
    useParams: () => ({ orderId: "order-ficticio", itemId: "item-ficticio" }),
  }),
  Link: ({ children }: { children: React.ReactNode }) => <a>{children}</a>,
}));
vi.mock("@tanstack/react-query", () => ({
  useQuery: () => ({ data: fixture.data, isLoading: false, isError: false }),
}));
vi.mock("@tanstack/react-start", () => ({ useServerFn: (fn: unknown) => fn }));
vi.mock("./order-delivery.functions", () => ({
  getMyOrderItemUnits: vi.fn(),
  revealMyUnitField: async ({ data }: { data: { label: string } }) => ({
    value:
      data.label === "Conteúdo original"
        ? fixture.raw
        : (unitFields(fixture.raw)?.find((f) => f.label === data.label)?.value ?? ""),
  }),
}));
vi.mock("./use-customer-portal", () => ({
  useCustomerPortal: () => ({
    data: {
      orders: [{ id: "order-ficticio", order_number: "FICTICIO" }],
      items: [{ id: "item-ficticio", order_id: "order-ficticio", product_id: 223 }],
    },
  }),
}));
import { Route } from "../routes/_dashboard.dashboard.compras.$orderId.$itemId";

afterEach(cleanup);
it("#223 exibe campos na ordem armazenada, ocultos até revelar e recolher", async () => {
  const fields = unitFields(fixture.raw);
  if (!fields) throw new Error("Unidade fictícia não reconhecida");
  fixture.data = {
    order: { paymentStatus: "confirmed", status: "completed" },
    item: {
      orderItemId: "item-ficticio",
      productName: "CONTA GOOGLE ADS VERIFICADA",
      quantity: 1,
      ready: true,
      format: null,
      units: [
        {
          structured: true,
          fields: fields.map((f) => ({ ...f, value: f.secret ? null : f.value })),
        },
      ],
    },
  };
  const Component = Route.options.component;
  if (!Component) throw new Error("Página ausente");
  render(<Component />);
  expect(
    Array.from(document.querySelectorAll("thead th"))
      .slice(1, 6)
      .map((e) => e.textContent),
  ).toEqual(["Produto", "E-mail", "Senha", "Chave de configuração do 2FA", "ID Google"]);
  expect(document.body.textContent).not.toContain("SENHA_FICTICIA");
  expect(document.body.textContent).not.toContain("CHAVE_FICTICIA");
  fireEvent.click(screen.getByRole("button", { name: "Revelar Chave de configuração do 2FA" }));
  await waitFor(() => expect(document.body.textContent).toContain("CHAVE_FICTICIA"));
  fireEvent.click(screen.getByRole("button", { name: "Ocultar Chave de configuração do 2FA" }));
  expect(document.body.textContent).not.toContain("CHAVE_FICTICIA");
  fireEvent.click(screen.getByRole("button", { name: "Dados separados por campo" }));
  expect(Array.from(document.querySelectorAll(".mdl-label")).map((e) => e.textContent)).toEqual(
    fields.map((f) => f.label),
  );
  expect(document.body.textContent).not.toContain("SENHA_FICTICIA");
  expect(document.body.textContent).not.toContain("CHAVE_FICTICIA");
});
