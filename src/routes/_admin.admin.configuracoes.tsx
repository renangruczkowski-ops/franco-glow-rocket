import { Link } from "@tanstack/react-router";
import { QueryErrorState } from "@/components/query-state";
import { createFileRoute, redirect } from "@tanstack/react-router";
import { tabSearch } from "@/lib/admin-tabs";
import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Settings } from "lucide-react";
import { toast } from "sonner";
import { AdminSection } from "@/components/admin-section";
import { AdminCrud } from "@/components/admin-crud";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { listSettings, saveSetting } from "@/lib/admin-records.functions";
import { getSystemHealth } from "@/lib/admin-system.functions";

export const Route = createFileRoute("/_admin/admin/configuracoes")({
  head: () => ({
    meta: [
      { title: "Configurações | Admin Franco" },
      { name: "description", content: "Conteúdo, links, banners e integrações." },
      { property: "og:title", content: "Configurações | Admin Franco" },
      { property: "og:description", content: "Conteúdo, links, banners e integrações." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      { name: "robots", content: "noindex" },
    ],
  }),
  validateSearch: tabSearch,
  // Links antigos: abas que viraram telas próprias levam direto ao lugar certo.
  beforeLoad: ({ search }) => {
    if (search.tab === "categorias")
      throw redirect({ to: "/admin/produtos", search: { tab: "categorias" } });
    if (search.tab === "banners") throw redirect({ to: "/admin/conteudo" });
    if (search.tab === "apis")
      throw redirect({ to: "/admin/integracoes", search: { tab: "apis" } });
  },
  component: SettingsPage,
});

function SettingsPage() {
  const { tab } = Route.useSearch();
  const navigate = Route.useNavigate();
  const setTab = (value: string) => {
    void navigate({ to: ".", search: { tab: value } });
  };
  return (
    <AdminSection
      eyebrow={tab === "sistema" ? "Sistema" : "Conteúdo do site"}
      title={
        tab === "sistema"
          ? "Sistema"
          : tab === "menu"
            ? "Conteúdo do site · Menu do cliente"
            : "Conteúdo do site · Textos e links"
      }
      description={
        tab === "sistema"
          ? "Saúde do sistema e configurações técnicas."
          : "Textos da Home, links (Notion, WhatsApp, comunidade, YouTube) e menu do cliente. Banners e categorias têm telas próprias, indicadas abaixo."
      }
      icon={Settings}
    >
      <p className="mt-4 text-xs text-muted-foreground">
        Também no conteúdo do site:{" "}
        <Link to="/admin/banners-home" className="text-brand-light hover:underline">
          Banners da Home (visitantes)
        </Link>{" "}
        ·{" "}
        <Link to="/admin/conteudo" className="text-brand-light hover:underline">
          Banners do cliente logado
        </Link>{" "}
        ·{" "}
        <Link
          to="/admin/produtos"
          search={{ tab: "categorias" }}
          className="text-brand-light hover:underline"
        >
          Categorias
        </Link>{" "}
        ·{" "}
        <Link to="/admin/visibilidade" className="text-brand-light hover:underline">
          Visibilidade e ordem das seções
        </Link>
      </p>
      <Tabs value={tab || "conteudo"} onValueChange={setTab} className="mt-8">
        <TabsList className="flex-wrap">
          <TabsTrigger value="conteudo">Textos e links</TabsTrigger>
          <TabsTrigger value="menu">Menu do cliente</TabsTrigger>
          <TabsTrigger value="sistema">Sistema</TabsTrigger>
        </TabsList>

        <TabsContent value="conteudo" className="mt-6">
          <SettingsEditor />
        </TabsContent>

        <TabsContent value="sistema" className="mt-6">
          <SystemPanel />
        </TabsContent>

        <TabsContent value="menu" className="mt-6">
          <div
            role="note"
            className="mb-4 rounded-lg border border-warning/40 bg-surface p-4 text-sm"
          >
            Mostrar ou ocultar itens do painel do cliente agora é feito em um único lugar:{" "}
            <Link
              to="/admin/visibilidade"
              className="font-semibold text-brand-light hover:underline"
            >
              Conteúdo › Visibilidade das seções
            </Link>
            . Aqui você edita só título, rota, ícone e ordem.
          </div>
          <AdminCrud
            table="customer_menu_items"
            searchKeys={["label", "route"]}
            columns={[
              { key: "label", label: "Item" },
              { key: "route", label: "Rota" },
              { key: "sort_order", label: "Ordem" },
              { key: "active", label: "Visível (controle central)", kind: "bool" },
            ]}
            fields={[
              { key: "label", label: "Título", type: "text" },
              { key: "route", label: "Rota", type: "text" },
              { key: "icon_key", label: "Ícone", type: "text" },
              { key: "sort_order", label: "Ordem", type: "number" },
            ]}
          />
        </TabsContent>
      </Tabs>
    </AdminSection>
  );
}

function SystemPanel() {
  const fetchHealth = useServerFn(getSystemHealth);
  const { data, isLoading, isError, error, refetch, isFetching } = useQuery({
    queryKey: ["admin-system-health"],
    queryFn: () => fetchHealth(),
  });
  if (isError)
    return (
      <QueryErrorState
        error={error}
        onRetry={() => void refetch()}
        retrying={isFetching}
        what="a saúde do sistema"
      />
    );
  if (isLoading) return <Skeleton className="h-64 w-full" />;
  const cards: Array<[string, string]> = [
    ["Chamadas com erro (24h)", String(data?.failedCalls24h ?? 0)],
    ["Webhooks com falha", String(data?.failedWebhooks ?? 0)],
    ["Unidades disponíveis", String(data?.availableUnits ?? 0)],
    ["Pedidos aguardando entrega", String(data?.ordersAwaitingDelivery ?? 0)],
  ];
  return (
    <div className="space-y-6">
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {cards.map(([name, value]) => (
          <div key={name} className="rounded-lg border border-border bg-surface p-4">
            <p className="text-xs uppercase tracking-wide text-muted-foreground">{name}</p>
            <p className="mt-1 text-xl font-semibold">{value}</p>
          </div>
        ))}
      </div>
      <div>
        <h3 className="text-sm font-semibold">Integrações</h3>
        {(data?.integrations.length ?? 0) === 0 ? (
          <p className="mt-2 text-sm text-muted-foreground">Nenhuma integração cadastrada.</p>
        ) : (
          <ul className="mt-3 space-y-2 text-sm">
            {data?.integrations.map((item) => (
              <li
                key={item.provider}
                className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-border bg-surface px-3 py-2"
              >
                <span>
                  {item.display_name} · {item.environment === "sandbox" ? "Sandbox" : "Produção"}
                </span>
                <Badge
                  variant={
                    item.status === "active"
                      ? "default"
                      : item.status === "error"
                        ? "destructive"
                        : "outline"
                  }
                >
                  {item.status === "not_configured" ? "Não configurado" : item.status}
                </Badge>
              </li>
            ))}
          </ul>
        )}
      </div>
      <div>
        <h3 className="text-sm font-semibold">Modo manutenção e chaves de recurso</h3>
        <p className="mt-1 text-sm text-muted-foreground">
          Edite estes valores na aba “Textos e links” (grupo sistema). Use “true” ou “false”.
        </p>
        <ul className="mt-3 space-y-2 text-sm">
          {data?.systemSettings.map((setting) => (
            <li
              key={setting.key}
              className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-border bg-surface px-3 py-2"
            >
              <span>{setting.label ?? setting.key}</span>
              <Badge variant="outline">{String(setting.value)}</Badge>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}

function SettingsEditor() {
  const fetchSettings = useServerFn(listSettings);
  const persist = useServerFn(saveSetting);
  const queryClient = useQueryClient();
  const { data, isLoading } = useQuery({
    queryKey: ["admin-settings"],
    queryFn: () => fetchSettings(),
  });
  const [draft, setDraft] = useState<Record<string, string>>({});

  useEffect(() => {
    if (!data) return;
    const next: Record<string, string> = {};
    for (const item of data)
      next[item.key] =
        typeof item.value === "string"
          ? item.value
          : item.value == null
            ? ""
            : JSON.stringify(item.value);
    setDraft(next);
  }, [data]);

  const save = useMutation({
    mutationFn: (key: string) => persist({ data: { key, value: draft[key] ?? "" } }),
    onSuccess: () => {
      toast.success("Configuração salva.");
      void queryClient.invalidateQueries({ queryKey: ["admin-settings"] });
    },
    onError: (cause: Error) => toast.error(cause.message),
  });

  if (isLoading) return <Skeleton className="h-80 w-full" />;

  const groups = [...new Set((data ?? []).map((item) => item.group_name))];

  return (
    <div className="grid gap-6">
      {groups.map((group) => (
        <section key={group} className="rounded-lg border border-border bg-surface p-6">
          <div className="flex items-center gap-3">
            <h2 className="font-display text-xl font-semibold capitalize">{group}</h2>
            <Badge variant="outline">
              {(data ?? []).filter((item) => item.group_name === group).length} campos
            </Badge>
          </div>
          <div className="mt-5 grid gap-4">
            {(data ?? [])
              .filter((item) => item.group_name === group)
              .map((item) => {
                // Ajustes de liga/desliga e numéricos ganham o controle certo: texto livre
                // permitia salvar valores inválidos (ex.: "false QA") em campos booleanos.
                const kind =
                  typeof item.value === "boolean"
                    ? "boolean"
                    : typeof item.value === "number"
                      ? "number"
                      : "text";
                return (
                  <div key={item.key} className="grid gap-2">
                    <Label className="text-xs text-muted-foreground">{item.label}</Label>
                    <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3">
                      {kind === "boolean" ? (
                        <div className="flex items-center gap-3">
                          <Switch
                            checked={draft[item.key] === "true"}
                            onCheckedChange={(checked: boolean) =>
                              setDraft({ ...draft, [item.key]: checked ? "true" : "false" })
                            }
                          />
                          <span className="text-sm text-muted-foreground">
                            {draft[item.key] === "true" ? "Ativado" : "Desativado"}
                          </span>
                        </div>
                      ) : (
                        <Input
                          type={kind === "number" ? "number" : "text"}
                          value={draft[item.key] ?? ""}
                          onChange={(event) =>
                            setDraft({ ...draft, [item.key]: event.target.value })
                          }
                          placeholder="Não configurado"
                        />
                      )}
                      <Button
                        variant="outline"
                        onClick={() => save.mutate(item.key)}
                        disabled={save.isPending}
                      >
                        Salvar
                      </Button>
                    </div>
                  </div>
                );
              })}
          </div>
        </section>
      ))}
    </div>
  );
}
