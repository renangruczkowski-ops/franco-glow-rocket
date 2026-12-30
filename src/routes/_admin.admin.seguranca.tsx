import { createFileRoute } from "@tanstack/react-router";
import { tabSearch } from "@/lib/admin-tabs";
import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { ShieldCheck } from "lucide-react";
import { toast } from "sonner";
import { AdminSection } from "@/components/admin-section";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  grantRole,
  listAdmins,
  listSecurityActivities,
  revokeRole,
} from "@/lib/admin-records.functions";
import { listAuditLog } from "@/lib/admin-modules.functions";
import { ADMIN_MFA_REQUIRED } from "@/lib/admin-security";
import { getSecurityPosture } from "@/lib/admin-governance.functions";
import { useAdminIdentity } from "@/lib/use-admin-identity";
import { SecurityAlertsPanel } from "@/components/admin-wallet-security";
import { QueryErrorState } from "@/components/query-state";

export const Route = createFileRoute("/_admin/admin/seguranca")({
  head: () => ({
    meta: [
      { title: "Segurança | Admin Franco" },
      { name: "description", content: "Administradores, permissões e auditoria." },
      { property: "og:title", content: "Segurança | Admin Franco" },
      { property: "og:description", content: "Administradores, permissões e auditoria." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      { name: "robots", content: "noindex" },
    ],
  }),
  validateSearch: tabSearch,
  component: SecurityPage,
});

const roles = [
  "super_admin",
  "admin",
  "catalog_manager",
  "order_manager",
  "finance_manager",
  "content_manager",
  "security_manager",
  "support_agent",
];

function SecurityPage() {
  const { tab } = Route.useSearch();
  const navigate = Route.useNavigate();
  const setTab = (value: string) => {
    void navigate({ to: ".", search: { tab: value } });
  };
  return (
    <AdminSection
      eyebrow="Proteção"
      title="Segurança e administradores"
      description="Controle quem administra a loja, o que cada função pode fazer e acompanhe todo o histórico de ações sensíveis."
      icon={ShieldCheck}
    >
      <div className="mt-6 rounded-lg border border-dashed border-border bg-surface p-5">
        <Badge variant="outline">
          {ADMIN_MFA_REQUIRED
            ? "Verificação em duas etapas obrigatória"
            : "Verificação em duas etapas desligada"}
        </Badge>
        <p className="mt-3 text-sm text-muted-foreground">
          O autenticador já está pronto e será exigido em todo o Admin assim que a loja abrir ao
          público.
        </p>
      </div>
      <WalletMfaToggle />
      <Tabs value={tab || "alertas"} onValueChange={setTab} className="mt-8">
        <TabsList className="flex-wrap">
          <TabsTrigger value="alertas">Alertas e ataque</TabsTrigger>
          <TabsTrigger value="postura">Panorama</TabsTrigger>
          <TabsTrigger value="admins">Administradores</TabsTrigger>
          <TabsTrigger value="permissoes">Permissões</TabsTrigger>
          <TabsTrigger value="logs">Logs administrativos</TabsTrigger>
          <TabsTrigger value="atividades">Atividades de conta</TabsTrigger>
        </TabsList>
        <TabsContent value="alertas" className="mt-6">
          <SecurityAlertsPanel />
        </TabsContent>
        <TabsContent value="postura" className="mt-6">
          <PosturePanel />
        </TabsContent>
        <TabsContent value="admins" className="mt-6">
          <AdminsPanel />
        </TabsContent>
        <TabsContent value="permissoes" className="mt-6">
          <PermissionsPanel />
        </TabsContent>
        <TabsContent value="logs" className="mt-6">
          <AuditPanel />
        </TabsContent>
        <TabsContent value="atividades" className="mt-6">
          <ActivitiesPanel />
        </TabsContent>
      </Tabs>
    </AdminSection>
  );
}

function PosturePanel() {
  const fetchPosture = useServerFn(getSecurityPosture);
  const { data, isLoading, isError, error, refetch, isFetching } = useQuery({
    queryKey: ["admin-security-posture"],
    queryFn: () => fetchPosture(),
  });
  if (isError)
    return (
      <QueryErrorState
        error={error}
        onRetry={() => void refetch()}
        retrying={isFetching}
        what="o panorama de segurança"
      />
    );
  if (isLoading) return <Skeleton className="h-72 w-full" />;
  const cards: Array<[string, string]> = [
    ["Super administradores", String(data?.superAdmins ?? 0)],
    ["Administradores", String(data?.admins ?? 0)],
    ["Ações auditadas (7 dias)", String(data?.auditEntries7d ?? 0)],
    ["Regras de bloqueio de IP", String(data?.ipBlockRules ?? 0)],
    ["Clientes bloqueados", String(data?.blockedCustomers ?? 0)],
  ];
  return (
    <div className="space-y-6">
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
        {cards.map(([name, value]) => (
          <div key={name} className="rounded-lg border border-border bg-surface p-4">
            <p className="text-xs uppercase tracking-wide text-muted-foreground">{name}</p>
            <p className="mt-1 text-xl font-semibold">{value}</p>
          </div>
        ))}
      </div>
      <div className="space-y-2">
        <h3 className="text-sm font-semibold">Controles ativos</h3>
        {data?.controls.map((control) => (
          <div
            key={control.name}
            className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-border bg-surface px-4 py-3"
          >
            <div>
              <p className="text-sm font-medium">{control.name}</p>
              <p className="text-xs text-muted-foreground">{control.detail}</p>
            </div>
            <Badge variant={control.status === "ok" ? "default" : "outline"}>
              {control.status === "ok" ? "Ativo" : "Pendente"}
            </Badge>
          </div>
        ))}
      </div>
      <div>
        <h3 className="text-sm font-semibold">Matriz de permissões</h3>
        <div className="mt-3 space-y-2">
          {data?.matrix.map((entry) => (
            <div key={entry.role} className="rounded-md border border-border bg-surface px-4 py-3">
              <p className="text-sm font-medium">{entry.role}</p>
              <p className="mt-1 text-xs text-muted-foreground">{entry.permissions.join(" · ")}</p>
            </div>
          ))}
        </div>
      </div>
      <div>
        <h3 className="text-sm font-semibold">Eventos de segurança</h3>
        {(data?.events.length ?? 0) === 0 ? (
          <p className="mt-2 text-sm text-muted-foreground">Nenhum evento registrado.</p>
        ) : (
          <ul className="mt-3 space-y-2 text-sm">
            {data?.events.map((event) => (
              <li key={event.id} className="rounded-md border border-border bg-surface px-3 py-2">
                <span className="font-medium">{event.kind}</span> · {event.severity} ·{" "}
                {new Date(event.created_at).toLocaleString("pt-BR")}
                {event.description ? (
                  <span className="block text-xs text-muted-foreground">{event.description}</span>
                ) : null}
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}

function useAdmins() {
  const fetchAdmins = useServerFn(listAdmins);
  return useQuery({ queryKey: ["admin-admins"], queryFn: () => fetchAdmins() });
}

function AdminsPanel() {
  const { data, isLoading, isError, error, refetch, isFetching } = useAdmins();
  const { canManageRoles } = useAdminIdentity();
  const grant = useServerFn(grantRole);
  const revoke = useServerFn(revokeRole);
  const queryClient = useQueryClient();
  const [email, setEmail] = useState("");
  const [role, setRole] = useState("admin");
  const invalidate = () => queryClient.invalidateQueries({ queryKey: ["admin-admins"] });

  const add = useMutation({
    mutationFn: () => grant({ data: { email: email.trim().toLowerCase(), role: role as "admin" } }),
    onSuccess: () => {
      toast.success("Função concedida.");
      setEmail("");
      void invalidate();
    },
    onError: (cause: Error) => toast.error(cause.message),
  });
  const drop = useMutation({
    mutationFn: (id: string) => revoke({ data: { id } }),
    onSuccess: () => {
      toast.success("Função removida.");
      void invalidate();
    },
    onError: (cause: Error) => toast.error(cause.message),
  });

  return (
    <div className="grid gap-6 lg:grid-cols-[.8fr_1.2fr]">
      <section className="rounded-lg border border-border bg-surface p-6">
        <h2 className="font-display text-xl font-semibold">Conceder acesso</h2>
        {!canManageRoles ? (
          <p className="mt-3 text-sm text-muted-foreground">
            Somente leitura: a sua função permite consultar a equipe, mas não conceder nem remover
            acessos.
          </p>
        ) : (
          <>
            <p className="mt-2 text-sm text-muted-foreground">
              A pessoa precisa já ter uma conta criada no site.
            </p>
            <div className="mt-5 grid gap-4">
              <div className="grid gap-2">
                <Label className="text-xs text-muted-foreground">E-mail da conta</Label>
                <Input
                  value={email}
                  onChange={(event) => setEmail(event.target.value)}
                  placeholder="pessoa@exemplo.com"
                />
              </div>
              <div className="grid gap-2">
                <Label className="text-xs text-muted-foreground">Função</Label>
                <select
                  className="h-10 rounded-md border border-border bg-background px-3 text-sm"
                  value={role}
                  onChange={(event) => setRole(event.target.value)}
                >
                  {roles.map((item) => (
                    <option key={item} value={item}>
                      {item}
                    </option>
                  ))}
                </select>
              </div>
              <Button disabled={!email.includes("@") || add.isPending} onClick={() => add.mutate()}>
                {add.isPending ? "Concedendo..." : "Conceder função"}
              </Button>
            </div>
          </>
        )}
      </section>
      <section className="rounded-lg border border-border bg-surface p-6">
        <h2 className="font-display text-xl font-semibold">Equipe administrativa</h2>
        {isError ? (
          <div className="mt-5">
            <QueryErrorState
              error={error}
              onRetry={() => void refetch()}
              retrying={isFetching}
              what="a equipe administrativa"
            />
          </div>
        ) : isLoading ? (
          <Skeleton className="mt-5 h-56 w-full" />
        ) : (
          <Table className="mt-5">
            <TableHeader>
              <TableRow>
                <TableHead>Usuário</TableHead>
                <TableHead>E-mail</TableHead>
                <TableHead>Função</TableHead>
                <TableHead className="text-right">Ação</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {(data?.admins ?? []).map((person) => (
                <TableRow key={person.id}>
                  <TableCell className="font-medium">{person.username}</TableCell>
                  <TableCell className="text-sm text-muted-foreground">{person.email}</TableCell>
                  <TableCell>
                    <Badge variant="outline">{person.role}</Badge>
                  </TableCell>
                  <TableCell className="text-right">
                    {canManageRoles ? (
                      <Button variant="outline" size="sm" onClick={() => drop.mutate(person.id)}>
                        Remover
                      </Button>
                    ) : (
                      <span className="text-xs text-muted-foreground">—</span>
                    )}
                  </TableCell>
                </TableRow>
              ))}
              {(data?.admins ?? []).length === 0 && (
                <TableRow>
                  <TableCell
                    colSpan={4}
                    className="py-10 text-center text-sm text-muted-foreground"
                  >
                    Nenhum administrador.
                  </TableCell>
                </TableRow>
              )}
            </TableBody>
          </Table>
        )}
      </section>
    </div>
  );
}

function PermissionsPanel() {
  const { data, isLoading, isError, error, refetch, isFetching } = useAdmins();
  if (isError)
    return (
      <QueryErrorState
        error={error}
        onRetry={() => void refetch()}
        retrying={isFetching}
        what="as permissões"
      />
    );
  if (isLoading) return <Skeleton className="h-72 w-full" />;
  const byRole = new Map<string, string[]>();
  for (const item of data?.permissions ?? [])
    byRole.set(item.role, [...(byRole.get(item.role) ?? []), item.permission]);
  return (
    <div className="grid gap-4 md:grid-cols-2">
      <article className="rounded-lg border border-border bg-surface p-5">
        <h3 className="font-semibold">super_admin</h3>
        <p className="mt-2 text-sm text-muted-foreground">
          Acesso total a todos os módulos, sem restrição de permissão.
        </p>
        <p className="mt-2 text-xs text-muted-foreground">
          Conceder e remover funções administrativas (<strong>admin_roles:write</strong>) é
          exclusivo do super_admin. A permissão <strong>security:write</strong> dá acesso a
          bloqueios de IP e integrações, mas nunca à gestão de funções.
        </p>
      </article>
      {[...byRole.entries()].map(([role, permissions]) => (
        <article key={role} className="rounded-lg border border-border bg-surface p-5">
          <h3 className="font-semibold">{role}</h3>
          <div className="mt-3 flex flex-wrap gap-2">
            {permissions.map((permission) => (
              <Badge key={permission} variant="outline">
                {permission}
              </Badge>
            ))}
          </div>
        </article>
      ))}
    </div>
  );
}

function AuditPanel() {
  const fetchLog = useServerFn(listAuditLog);
  const { data, isLoading, isError, error, refetch, isFetching } = useQuery({
    queryKey: ["admin-audit"],
    queryFn: () => fetchLog(),
  });
  if (isError)
    return (
      <QueryErrorState
        error={error}
        onRetry={() => void refetch()}
        retrying={isFetching}
        what="os logs administrativos"
      />
    );
  if (isLoading) return <Skeleton className="h-72 w-full" />;
  return (
    <div className="overflow-x-auto rounded-lg border border-border bg-surface">
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>Data</TableHead>
            <TableHead>Ação</TableHead>
            <TableHead>Registro</TableHead>
            <TableHead>Motivo</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {(data ?? []).map((entry) => (
            <TableRow key={entry.id}>
              <TableCell className="text-xs text-muted-foreground">
                {new Date(entry.created_at).toLocaleString("pt-BR")}
              </TableCell>
              <TableCell className="text-sm">{entry.action}</TableCell>
              <TableCell className="text-xs text-muted-foreground">
                {entry.entity_type} {entry.entity_id ?? ""}
              </TableCell>
              <TableCell className="text-xs text-muted-foreground">{entry.reason ?? "—"}</TableCell>
            </TableRow>
          ))}
          {(data ?? []).length === 0 && (
            <TableRow>
              <TableCell colSpan={4} className="py-10 text-center text-sm text-muted-foreground">
                Nenhuma ação registrada.
              </TableCell>
            </TableRow>
          )}
        </TableBody>
      </Table>
    </div>
  );
}

function ActivitiesPanel() {
  const fetchActivities = useServerFn(listSecurityActivities);
  const { data, isLoading, isError, error, refetch, isFetching } = useQuery({
    queryKey: ["admin-security-activities"],
    queryFn: () => fetchActivities(),
  });
  if (isError)
    return (
      <QueryErrorState
        error={error}
        onRetry={() => void refetch()}
        retrying={isFetching}
        what="as atividades de conta"
      />
    );
  if (isLoading) return <Skeleton className="h-72 w-full" />;
  return (
    <div className="overflow-x-auto rounded-lg border border-border bg-surface">
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>Data</TableHead>
            <TableHead>Evento</TableHead>
            <TableHead>Resumo</TableHead>
            <TableHead>Status</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {(data ?? []).map((entry) => (
            <TableRow key={String(entry["id"])}>
              <TableCell className="text-xs text-muted-foreground">
                {new Date(String(entry["created_at"])).toLocaleString("pt-BR")}
              </TableCell>
              <TableCell className="text-sm">{String(entry["event_type"])}</TableCell>
              <TableCell className="text-sm text-muted-foreground">
                {String(entry["summary"])}
              </TableCell>
              <TableCell>
                <Badge variant="outline">{String(entry["status"])}</Badge>
              </TableCell>
            </TableRow>
          ))}
          {(data ?? []).length === 0 && (
            <TableRow>
              <TableCell colSpan={4} className="py-10 text-center text-sm text-muted-foreground">
                Nenhuma atividade registrada.
              </TableCell>
            </TableRow>
          )}
        </TableBody>
      </Table>
    </div>
  );
}

/** Visível e alterável só por Super Admin (o servidor recusa os demais). */
function WalletMfaToggle() {
  return (
    <div className="mt-4 flex flex-wrap items-center justify-between gap-4 rounded-lg border border-border bg-surface p-5">
      <div>
        <p className="font-semibold">Lançamentos manuais de saldo</p>
        <p className="mt-1 text-sm text-muted-foreground">
          Sandbox: sem código, com login, permissão financeira e auditoria. Produção: exige
          comprovante e código enviado ao e-mail ou WhatsApp do próprio administrador — bloqueado
          até esse envio ser configurado.
        </p>
      </div>
      <Badge variant="outline">PRODUÇÃO BLOQUEADA</Badge>
    </div>
  );
}
