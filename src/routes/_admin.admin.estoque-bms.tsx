import { createFileRoute, redirect } from "@tanstack/react-router";

// "Estoque de unidades" foi unificado na tela Estoque (produto → itens).
export const Route = createFileRoute("/_admin/admin/estoque-bms")({
  beforeLoad: () => {
    throw redirect({ to: "/admin/estoque", search: {}, replace: true });
  },
});
