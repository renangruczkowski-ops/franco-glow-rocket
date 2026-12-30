import { createFileRoute, redirect } from "@tanstack/react-router";

// Endereço antigo do Admin: leva para a tela atual equivalente.
export const Route = createFileRoute("/_admin/admin/categorias")({
  beforeLoad: () => {
    throw redirect({
      to: "/admin/produtos",
      search: { tab: "categorias" } as never,
      replace: true,
    });
  },
});
