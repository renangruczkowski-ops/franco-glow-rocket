import { createFileRoute } from "@tanstack/react-router";
import { DashboardEmpty } from "@/components/dashboard-empty";
import { DashboardPageHeader } from "@/components/dashboard-shell";
import { DeliveryDetails } from "@/components/delivery-details";
import type { DeliveryMapping } from "@/lib/delivery-fields";

export const Route = createFileRoute("/_dashboard/dashboard/entrega-demo")({
  head: () => ({
    meta: [
      { title: "Demonstração de entrega | Franco Contingência" },
      { name: "description", content: "Demonstração local da apresentação dos dados entregues." },
      { property: "og:title", content: "Demonstração de entrega | Franco Contingência" },
      {
        property: "og:description",
        content: "Demonstração local da apresentação dos dados entregues.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: DeliveryDemo,
});

// Dados 100% fictícios, apenas para o preview. Nada vem de lotes ou entregas reais.
const PERFIL: DeliveryMapping = {
  separator: "|",
  fields: [
    { label: "E-mail", kind: "text" },
    { label: "Senha", kind: "secret" },
    { label: "Chave de configuração do 2FA", kind: "totp_seed" },
    { label: "ID Google", kind: "text" },
  ],
};
const BM: DeliveryMapping = {
  separator: "|",
  fields: [
    { label: "ID da BM", kind: "text" },
    { label: "Empresa", kind: "text" },
    { label: "Link", kind: "link", purpose: "convite de administrador" },
    { label: "Link", kind: "link", purpose: "convite de backup" },
  ],
};
const CODIGO: DeliveryMapping = {
  separator: "|",
  fields: [
    { label: "E-mail", kind: "text" },
    { label: "Senha", kind: "secret" },
    { label: "Código temporário", kind: "temp_code" },
  ],
};

const DEMO = [
  {
    productName: "Lote em blocos — 2 itens (fictício)",
    mapping: null,
    value:
      "Produto: Perfil Fictício\nE-mail: bloco1@example.com\nSenha: Senha  Bloco#1\nChave de configuração do 2FA: ABCD EFGH IJKL\nID Google: 000-000-0001\n\nProduto: Perfil Fictício\nE-mail: bloco2@example.com\nSenha: OutraSenha!2\nChave de configuração do 2FA: MNOP QRST UVWX\nID Google: 000-000-0002",
  },
  {
    productName: "Perfil de exemplo (fictício)",
    mapping: PERFIL,
    value: "exemplo@example.com|SenhaFicticia123!|CHAVE-FICTICIA|000-000-0001",
  },
  {
    productName: "BM de exemplo (fictícia)",
    mapping: BM,
    value:
      "000000000000001|Empresa Fictícia LTDA|https://example.com/convite-admin|https://example.com/convite-backup\n000000000000002|Outra Empresa  Fictícia|https://example.com/convite-admin-2|https://example.com/convite-backup-2",
  },
  {
    productName: "Conta com código (fictícia)",
    mapping: CODIGO,
    value: "teste@example.com|Senha Com Espaço #1|482913",
  },
  { productName: "Produto sem mapeamento (fictício)", mapping: null, value: "AAA|bbb|CcC 123" },
];

function DeliveryDemo() {
  if (!import.meta.env.DEV)
    return (
      <DashboardEmpty
        title="Página indisponível"
        description="Esta demonstração existe apenas no preview."
      />
    );
  return (
    <>
      <DashboardPageHeader
        title="Demonstração da entrega"
        description="Dados fictícios locais. Nenhum lote, pedido ou entrega real é usado ou alterado."
      />
      <section className="mb-6 space-y-4 rounded-lg border border-border bg-surface p-4 sm:p-6">
        <h2 className="font-display text-xl font-semibold">Ativo entregue</h2>
        {DEMO.map((d) => (
          <DeliveryDetails key={d.productName} {...d} adminView />
        ))}
      </section>
    </>
  );
}
