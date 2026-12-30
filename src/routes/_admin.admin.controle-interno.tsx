import { createFileRoute, redirect } from "@tanstack/react-router";

// "Controle interno" foi unificado na tela Estoque (produto → itens).
export const Route = createFileRoute("/_admin/admin/controle-interno")({
  beforeLoad: () => {
    throw redirect({ to: "/admin/estoque", search: {}, replace: true });
  },
});
