import { createFileRoute, redirect } from "@tanstack/react-router";

// Endereço antigo do Admin: leva para a tela atual equivalente.
export const Route = createFileRoute("/_admin/admin/conteudos")({
  beforeLoad: () => {
    throw redirect({
      to: "/admin/configuracoes",
      search: { tab: "conteudo" } as never,
      replace: true,
    });
  },
});
