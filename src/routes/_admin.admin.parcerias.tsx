import { createFileRoute } from "@tanstack/react-router";
import { tabSearch } from "@/lib/admin-tabs";
import { Handshake } from "lucide-react";
import { AdminSection } from "@/components/admin-section";
import { AdminCrud } from "@/components/admin-crud";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";

export const Route = createFileRoute("/_admin/admin/parcerias")({
  head: () => ({
    meta: [
      { title: "Parcerias | Admin Franco" },
      { name: "description", content: "Parceiros, fornecedores e indicações." },
      { property: "og:title", content: "Parcerias | Admin Franco" },
      { property: "og:description", content: "Parceiros, fornecedores e indicações." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      { name: "robots", content: "noindex" },
    ],
  }),
  validateSearch: tabSearch,
  component: PartnersPage,
});

function PartnersPage() {
  const { tab } = Route.useSearch();
  const navigate = Route.useNavigate();
  const setTab = (value: string) => {
    void navigate({ to: ".", search: { tab: value } });
  };
  return (
    <AdminSection
      eyebrow="Relações"
      title="Parcerias, fornecedores e indicações"
      description="Publique parcerias como a Multilogin, aprove fornecedores e acompanhe indicações. Nada aparece no site enquanto o status não estiver ativo."
      icon={Handshake}
    >
      <Tabs value={tab || "parceiros"} onValueChange={setTab} className="mt-8">
        <TabsList className="flex-wrap">
          <TabsTrigger value="parceiros">Parceiros</TabsTrigger>
          <TabsTrigger value="fornecedores">Fornecedores</TabsTrigger>
          <TabsTrigger value="solicitacoes">Solicitações</TabsTrigger>
          <TabsTrigger value="indicacoes">Indicações</TabsTrigger>
        </TabsList>

        <TabsContent value="parceiros" className="mt-6">
          <AdminCrud
            table="partners"
            searchKeys={["name", "slug"]}
            columns={[
              { key: "name", label: "Parceiro" },
              { key: "slug", label: "Endereço" },
              { key: "status", label: "Status", kind: "badge" },
              { key: "coupon", label: "Cupom" },
              { key: "sort_order", label: "Ordem" },
            ]}
            fields={[
              { key: "name", label: "Nome", type: "text" },
              {
                key: "slug",
                label: "Endereço (slug)",
                type: "text",
                help: "Ex.: multilogin — vira /parcerias/multilogin.",
              },
              {
                key: "status",
                label: "Status",
                type: "select",
                options: [
                  { value: "draft", label: "Rascunho (não aparece)" },
                  { value: "active", label: "Ativa (publicada)" },
                  { value: "paused", label: "Pausada" },
                ],
              },
              { key: "eyebrow", label: "Linha superior", type: "text" },
              { key: "headline", label: "Título", type: "text" },
              { key: "coupon", label: "Cupom", type: "text" },
              {
                key: "partner_url",
                label: "Link de cadastro / site oficial",
                type: "text",
                help: "Somente https://. Use o link oficial exatamente como o parceiro enviou (mantém a identificação de afiliado).",
              },
              {
                key: "download_url",
                label: "Link oficial de download",
                type: "text",
                help: "Somente https://. Botão fica desativado se vazio.",
              },
              {
                key: "trial_url",
                label: "Link do teste gratuito",
                type: "text",
                help: "Somente https://.",
              },
              { key: "buy_url", label: "Link de compra", type: "text", help: "Somente https://." },
              { key: "logo_url", label: "Logo (URL)", type: "text", help: "Somente https://." },
              {
                key: "banner_url",
                label: "Banner / imagem de preview (URL)",
                type: "text",
                help: "Somente https://. Use imagem autorizada pelo parceiro.",
              },
              { key: "sort_order", label: "Ordem", type: "number" },
              { key: "description", label: "Descrição", type: "textarea" },
              {
                key: "benefits",
                label: "Benefícios (lista JSON)",
                type: "json",
                help: '["Benefício 1","Benefício 2"]',
              },
              {
                key: "tutorial_videos",
                label: "Tutoriais (JSON)",
                type: "json",
                help: '[{"title":"Aula 1","url":"https://...","description":"...","topic":"Primeiros passos"}]',
              },
              {
                key: "faq",
                label: "Perguntas frequentes (JSON)",
                type: "json",
                help: '[{"question":"...","answer":"..."}]',
              },
            ]}
          />
        </TabsContent>

        <TabsContent value="fornecedores" className="mt-6">
          <AdminCrud
            table="suppliers"
            searchKeys={["legal_name", "cnpj"]}
            columns={[
              { key: "legal_name", label: "Fornecedor" },
              { key: "cnpj", label: "CNPJ" },
              { key: "contact_name", label: "Contato" },
              { key: "status", label: "Status", kind: "badge" },
            ]}
            fields={[
              { key: "legal_name", label: "Razão social", type: "text" },
              { key: "cnpj", label: "CNPJ", type: "text" },
              { key: "contact_name", label: "Contato", type: "text" },
              { key: "contact_phone", label: "Telefone", type: "text" },
              {
                key: "status",
                label: "Status",
                type: "select",
                options: [
                  { value: "pending", label: "Em análise" },
                  { value: "active", label: "Ativo" },
                  { value: "suspended", label: "Suspenso" },
                ],
              },
              { key: "notes", label: "Observações", type: "textarea" },
            ]}
          />
        </TabsContent>

        <TabsContent value="solicitacoes" className="mt-6">
          <AdminCrud
            table="supplier_applications"
            searchKeys={["legal_name", "cnpj", "status"]}
            allowCreate={false}
            allowDelete={false}
            emptyLabel="Nenhuma solicitação de fornecedor."
            columns={[
              { key: "legal_name", label: "Empresa" },
              { key: "cnpj", label: "CNPJ" },
              { key: "status", label: "Status", kind: "badge" },
              { key: "submitted_at", label: "Enviada em", kind: "date" },
            ]}
            fields={[
              {
                key: "status",
                label: "Status",
                type: "select",
                options: [
                  { value: "pending", label: "Em análise" },
                  { value: "approved", label: "Aprovada" },
                  { value: "rejected", label: "Recusada" },
                ],
              },
              { key: "review_note", label: "Parecer", type: "textarea" },
            ]}
          />
        </TabsContent>

        <TabsContent value="indicacoes" className="mt-6">
          <AdminCrud
            table="referrals"
            searchKeys={["code", "status"]}
            allowCreate={false}
            allowDelete={false}
            emptyLabel="Nenhuma indicação registrada."
            columns={[
              { key: "code", label: "Código" },
              { key: "status", label: "Status", kind: "badge" },
              { key: "environment", label: "Ambiente" },
              { key: "created_at", label: "Criada em", kind: "date" },
            ]}
            fields={[
              {
                key: "status",
                label: "Status",
                type: "select",
                options: [
                  { value: "pending", label: "Pendente" },
                  { value: "qualified", label: "Qualificada" },
                  { value: "rejected", label: "Recusada" },
                ],
              },
            ]}
          />
        </TabsContent>
      </Tabs>
    </AdminSection>
  );
}
