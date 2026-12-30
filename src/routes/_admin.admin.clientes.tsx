import { SupplierProfilePanel } from "@/components/admin-supplier-panel";
import { SupplierBadge } from "@/components/supplier-badge";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useState } from "react";
import {
  AlertTriangle,
  Eye,
  FileText,
  KeyRound,
  LogOut,
  Mail,
  Pencil,
  Phone,
  RotateCcw,
  Search,
  UserPlus,
  Users,
  Wallet,
} from "lucide-react";
import { toast } from "sonner";
import { AdminSection } from "@/components/admin-section";
import { QueryErrorState } from "@/components/query-state";
import { isAccessDenied } from "@/lib/query-errors";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { listCustomers, setCustomerBlocked } from "@/lib/admin-modules.functions";
import { addCustomerNote, getCustomerDetail, setCustomerTag } from "@/lib/admin-crm.functions";
import {
  createUserAccount,
  endCustomerSessions,
  sendPasswordReset,
  setUserPassword,
  updateCustomer,
} from "@/lib/admin-records.functions";
import { LegacyCustomersHistory } from "@/components/admin-legacy-history";
import { ProxyAccess } from "@/components/proxy-access";
import { listWalletTopupAccess, setWalletTopupUnlock } from "@/lib/wallet-topup-access.functions";

const PROXY_STATUS: Record<string, string> = {
  active: "Ativa",
  expired: "Vencida",
  cancelled: "Cancelada",
  awaiting_payment: "Aguardando pagamento",
  provisioning: "Em preparação",
  suspended: "Suspensa",
  failed: "Falhou",
  renewal_window: "Em renovação",
};

export const Route = createFileRoute("/_admin/admin/clientes")({
  head: () => ({
    meta: [
      { title: "Clientes | Admin Franco" },
      { name: "description", content: "Administração segura de clientes." },
      { property: "og:title", content: "Clientes | Admin Franco" },
      { property: "og:description", content: "Administração segura de clientes." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: CustomersPage,
});

type EditState = { userId: string; username: string; displayName: string; phone: string };
type PasswordState = { userId: string; email: string; label: string };
const emptyAccount = { email: "", password: "", username: "", phone: "", role: "" };

function CustomersPage() {
  const fetchCustomers = useServerFn(listCustomers);
  const block = useServerFn(setCustomerBlocked);
  const save = useServerFn(updateCustomer);
  const revokeSessions = useServerFn(endCustomerSessions);
  const queryClient = useQueryClient();
  const { data, isLoading, isError, error, refetch, isRefetching } = useQuery({
    queryKey: ["admin-customers"],
    queryFn: () => fetchCustomers(),
  });
  const [search, setSearch] = useState("");
  const [edit, setEdit] = useState<EditState | null>(null);
  const [detailUser, setDetailUser] = useState<string | null>(null);
  const [note, setNote] = useState("");
  const [tag, setTag] = useState("");
  const fetchDetail = useServerFn(getCustomerDetail);
  const createNote = useServerFn(addCustomerNote);
  const toggleTag = useServerFn(setCustomerTag);
  const detail = useQuery({
    queryKey: ["admin-customer-detail", detailUser],
    queryFn: () => fetchDetail({ data: { userId: detailUser! } }),
    enabled: Boolean(detailUser),
  });
  const refreshDetail = () =>
    queryClient.invalidateQueries({ queryKey: ["admin-customer-detail"] });
  const addNote = useMutation({
    mutationFn: () => createNote({ data: { userId: detailUser!, body: note.trim() } }),
    onSuccess: () => {
      toast.success("Anotação registrada.");
      setNote("");
      void refreshDetail();
    },
    onError: (error: Error) => toast.error(error.message),
  });
  const applyTag = useMutation({
    mutationFn: (input: { tag: string; remove: boolean }) =>
      toggleTag({ data: { userId: detailUser!, ...input } }),
    onSuccess: () => {
      setTag("");
      void refreshDetail();
    },
    onError: (error: Error) => toast.error(error.message),
  });

  const invalidate = () => queryClient.invalidateQueries({ queryKey: ["admin-customers"] });
  const mutate = useMutation({
    mutationFn: (input: {
      userId: string;
      blocked: boolean;
      verificationRequired?: boolean;
      reason?: string;
    }) => block({ data: input }),
    onSuccess: () => {
      toast.success("Cliente atualizado.");
      void invalidate();
    },
    onError: (error: Error) => toast.error(error.message),
  });
  const persist = useMutation({
    mutationFn: () =>
      save({
        data: {
          userId: edit!.userId,
          username: edit!.username.trim(),
          displayName: edit!.displayName.trim(),
          phone: edit!.phone.trim(),
        },
      }),
    onSuccess: () => {
      toast.success("Dados do cliente salvos.");
      setEdit(null);
      void invalidate();
    },
    onError: (error: Error) => toast.error(error.message),
  });
  const signOut = useMutation({
    mutationFn: (userId: string) =>
      revokeSessions({ data: { userId, reason: "Encerramento administrativo de sessões" } }),
    onSuccess: () => toast.success("Sessões encerradas."),
    onError: (error: Error) => toast.error(error.message),
  });

  const createAccountFn = useServerFn(createUserAccount);
  const setPasswordFn = useServerFn(setUserPassword);
  const resetEmailFn = useServerFn(sendPasswordReset);
  const [account, setAccount] = useState<typeof emptyAccount | null>(null);
  const [password, setPassword] = useState<PasswordState | null>(null);
  const [newPassword, setNewPassword] = useState("");
  const createAccount = useMutation({
    mutationFn: () =>
      createAccountFn({
        data: {
          email: account!.email.trim(),
          password: account!.password,
          username: account!.username.trim(),
          phone: account!.phone.trim(),
          ...(account!.role ? { role: account!.role as "admin" } : {}),
        },
      }),
    onSuccess: () => {
      toast.success("Conta criada com e-mail já confirmado.");
      setAccount(null);
      void invalidate();
    },
    onError: (error: Error) => toast.error(error.message),
  });
  const changePassword = useMutation({
    mutationFn: () =>
      setPasswordFn({
        data: {
          userId: password!.userId,
          password: newPassword,
          reason: "Troca de senha pelo Admin",
        },
      }),
    onSuccess: () => {
      toast.success("Senha alterada.");
      setPassword(null);
      setNewPassword("");
    },
    onError: (error: Error) => toast.error(error.message),
  });
  const sendReset = useMutation({
    mutationFn: (userId: string) => resetEmailFn({ data: { userId } }),
    onSuccess: () => toast.success("E-mail de redefinição enviado."),
    onError: (error: Error) => toast.error(error.message),
  });

  const fetchTopupAccess = useServerFn(listWalletTopupAccess);
  const saveTopupUnlock = useServerFn(setWalletTopupUnlock);
  const topupAccess = useQuery({
    queryKey: ["admin-topup-access"],
    queryFn: () => fetchTopupAccess(),
    retry: false,
  });
  const topupUnlock = useMutation({
    mutationFn: (input: { userId: string; unlocked: boolean }) => saveTopupUnlock({ data: input }),
    onSuccess: (_r, input) => {
      toast.success(
        input.unlocked ? "Recarga liberada para o cliente." : "Liberação de recarga retirada.",
      );
      void queryClient.invalidateQueries({ queryKey: ["admin-topup-access"] });
    },
    onError: (error: Error) => toast.error(error.message),
  });
  const topupButton = (userId: string) => {
    if (!topupAccess.data) return null;
    if (topupAccess.data.history.includes(userId))
      return (
        <Badge
          variant="outline"
          className="border-primary/40 text-primary"
          title="Já recarregou antes: recarga livre"
        >
          <Wallet className="mr-1 size-3" />
          Recarga livre
        </Badge>
      );
    const unlocked = topupAccess.data.unlocked.includes(userId);
    return (
      <Button
        variant={unlocked ? "secondary" : "outline"}
        size="sm"
        className="cli-btn"
        disabled={topupUnlock.isPending}
        onClick={() => topupUnlock.mutate({ userId, unlocked: !unlocked })}
      >
        <Wallet className="mr-1 size-4" />
        {unlocked ? "Recarga liberada" : "Liberar recarga"}
      </Button>
    );
  };

  const customers = (data ?? []).filter((person) =>
    `${person.username} ${person.email}`.toLowerCase().includes(search.toLowerCase()),
  );
  const brl = (c: number) =>
    (c / 100).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
  const status = (p: (typeof customers)[number]) => (
    <>
      {p.account_status === "blocked" ? (
        <Badge variant="destructive">
          {p.identity_hold ? "Verificação pendente" : "Bloqueado"}
        </Badge>
      ) : (
        <Badge>Ativo</Badge>
      )}
      {p.missing_data.length > 0 && (
        <Badge
          variant="outline"
          className="border-warning text-warning"
          title={`Faltam: ${p.missing_data.join(", ")}`}
        >
          <AlertTriangle className="mr-1 size-3" />
          {p.missing_data.join(" · ")} pendente
        </Badge>
      )}
    </>
  );
  const spentChip = (c: number) => (
    <span
      className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-xs font-semibold tabular-nums ${c > 0 ? "border-primary/40 bg-primary/10 text-primary" : "border-border text-muted-foreground"}`}
    >
      <Wallet className="size-3" />
      {brl(c)}
    </span>
  );
  const cpf = (p: (typeof customers)[number]) =>
    p.cpf_masked ?? <span className="italic text-muted-foreground/80">CPF não informado</span>;
  const phone = (p: (typeof customers)[number]) =>
    p.phone?.trim() ? (
      p.phone
    ) : (
      <span className="italic text-muted-foreground/80">Telefone não informado</span>
    );
  const actions = (person: (typeof customers)[number]) => (
    <>
      <Button
        variant="ghost"
        size="sm"
        className="cli-btn"
        aria-label="Editar"
        onClick={() =>
          setEdit({
            userId: person.user_id,
            username: person.username,
            displayName: "",
            phone: person.phone,
          })
        }
      >
        <Pencil className="size-4" />
      </Button>
      <Button
        variant="ghost"
        size="sm"
        className="cli-btn"
        aria-label="Alterar senha"
        onClick={() => {
          setNewPassword("");
          setPassword({ userId: person.user_id, email: person.email, label: person.username });
        }}
      >
        <KeyRound className="size-4" />
      </Button>
      <Button
        variant="ghost"
        size="sm"
        className="cli-btn"
        aria-label="Encerrar sessões"
        onClick={() => signOut.mutate(person.user_id)}
      >
        <LogOut className="size-4" />
      </Button>
      {topupButton(person.user_id)}
      <Button
        variant="secondary"
        size="sm"
        className="cli-btn"
        onClick={() => setDetailUser(person.user_id)}
      >
        <FileText className="mr-1 size-4" />
        Ficha
      </Button>
      <Button asChild variant="outline" size="sm" className="cli-btn">
        <Link
          to="/admin/visualizar/$userId"
          params={{ userId: person.user_id }}
          aria-label={`Ver painel de ${person.username}`}
        >
          <Eye className="mr-1 size-4" />
          Ver painel
        </Link>
      </Button>
      <Button
        variant="outline"
        size="sm"
        className="cli-btn"
        disabled={mutate.isPending || person.identity_hold}
        onClick={() =>
          mutate.mutate({
            userId: person.user_id,
            blocked: person.account_status !== "blocked",
            reason: "Ação administrativa",
          })
        }
      >
        {person.account_status === "blocked" ? "Desbloquear" : "Bloquear"}
      </Button>
      {!person.identity_hold && (
        <Button
          variant="outline"
          size="sm"
          className="cli-btn"
          disabled={mutate.isPending}
          onClick={() => {
            if (
              window.confirm(
                "Restringir esta conta até comprovar nome/CPF e WhatsApp? A liberação ainda depende da conexão dos serviços de verificação.",
              )
            )
              mutate.mutate({ userId: person.user_id, blocked: true, verificationRequired: true });
          }}
        >
          <KeyRound className="mr-1 size-4" />
          Exigir verificação
        </Button>
      )}
    </>
  );

  return (
    <AdminSection
      eyebrow="Relacionamento"
      title="Clientes"
      description="Perfis reais da base. Edições, bloqueios e encerramento de sessões ficam registrados na auditoria administrativa."
      icon={Users}
    >
      <div className="mt-8 flex flex-wrap items-center gap-3 rounded-xl border border-primary/25 bg-surface p-3 shadow-sm">
        <div className="relative w-full max-w-sm">
          <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Buscar por usuário ou e-mail"
            className="pl-9"
          />
        </div>
        <span className="rounded-full border border-border px-3 py-1 text-sm text-muted-foreground">
          {customers.length} cliente(s)
        </span>
        <Button className="cli-btn ml-auto" onClick={() => setAccount({ ...emptyAccount })}>
          <UserPlus className="mr-2 size-4" />
          Nova conta
        </Button>
      </div>
      {isLoading ? (
        <div className="mt-6 grid gap-3">
          {[0, 1, 2, 3].map((i) => (
            <Skeleton key={i} className="h-20 w-full rounded-xl" />
          ))}
        </div>
      ) : isError ? (
        <div className="mt-6">
          <QueryErrorState
            error={error}
            what="a lista de clientes"
            onRetry={() => void refetch()}
            retrying={isRefetching}
          />
        </div>
      ) : (
        <>
          {(data ?? []).some((person) => person.missing_data.length > 0) && (
            <p
              role="alert"
              className="mt-5 flex items-center gap-2 border-l-2 border-warning pl-3 text-sm text-warning"
            >
              <AlertTriangle className="size-4 shrink-0" />
              {(data ?? []).filter((person) => person.missing_data.length > 0).length} cadastro(s)
              com dados incompletos para análise.
            </p>
          )}
          <div className="mt-6 hidden overflow-x-auto rounded-xl border border-primary/25 bg-surface shadow-sm md:block cli-fade">
            <Table>
              <TableHeader>
                <TableRow className="bg-primary/5">
                  <TableHead>Usuário</TableHead>
                  <TableHead>Contato</TableHead>
                  <TableHead className="hidden 2xl:table-cell">CPF</TableHead>
                  <TableHead className="hidden 2xl:table-cell">Cadastro</TableHead>
                  <TableHead>Status · Total gasto</TableHead>
                  <TableHead className="text-right">Ações</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {customers.map((person) => (
                  <TableRow
                    key={person.user_id}
                    className={`cli-row ${person.is_supplier ? "cli-supplier" : ""}`}
                  >
                    <TableCell>
                      <div className="flex items-center gap-2">
                        <span className="grid size-8 place-items-center rounded-full border border-primary/30 bg-primary/10 text-xs font-bold uppercase text-primary">
                          {person.username.slice(0, 2)}
                        </span>
                        <span className="font-medium">{person.username}</span>
                        {person.is_supplier && <SupplierBadge />}
                      </div>
                    </TableCell>
                    <TableCell className="text-sm text-muted-foreground">
                      <div className="flex items-center gap-1">
                        <Mail className="size-3" />
                        {person.email}
                      </div>
                      <div className="flex items-center gap-1">
                        <Phone className="size-3" />
                        {phone(person)}
                      </div>
                    </TableCell>
                    <TableCell className="hidden font-mono text-sm text-muted-foreground 2xl:table-cell">
                      {cpf(person)}
                    </TableCell>
                    <TableCell className="hidden text-sm text-muted-foreground 2xl:table-cell">
                      {new Date(person.created_at).toLocaleDateString("pt-BR")}
                    </TableCell>
                    <TableCell>
                      <div className="flex flex-wrap items-center gap-2">
                        {status(person)}
                        {spentChip(person.spent_cents)}
                      </div>
                    </TableCell>
                    <TableCell className="w-[200px] min-w-[180px]">
                      <div className="flex flex-wrap justify-end gap-1">{actions(person)}</div>
                    </TableCell>
                  </TableRow>
                ))}
                {customers.length === 0 && (
                  <TableRow>
                    <TableCell
                      colSpan={6}
                      className="py-10 text-center text-sm text-muted-foreground"
                    >
                      Nenhum cliente encontrado.
                    </TableCell>
                  </TableRow>
                )}
              </TableBody>
            </Table>
          </div>
          <div className="mt-6 grid gap-3 md:hidden">
            {customers.map((person) => (
              <article
                key={person.user_id}
                className={`cli-card cli-fade rounded-xl border bg-surface p-3 shadow-sm ${person.is_supplier ? "cli-supplier border-success/70" : "border-primary/25"}`}
              >
                <div className="flex items-center gap-2">
                  <span className="grid size-9 shrink-0 place-items-center rounded-full border border-primary/30 bg-primary/10 text-xs font-bold uppercase text-primary">
                    {person.username.slice(0, 2)}
                  </span>
                  <div className="min-w-0">
                    <p className="flex items-center gap-1.5 truncate font-semibold">
                      {person.username}
                      {person.is_supplier && <SupplierBadge />}
                    </p>
                    <p className="truncate text-xs text-muted-foreground">{person.email}</p>
                  </div>
                </div>
                <div className="mt-2 flex flex-wrap items-center gap-2">
                  {status(person)}
                  {spentChip(person.spent_cents)}
                </div>
                <dl className="mt-2 grid grid-cols-2 gap-2 text-xs">
                  <div className="rounded-md border border-border p-2">
                    <dt className="text-muted-foreground">Telefone</dt>
                    <dd className="truncate">{phone(person)}</dd>
                  </div>
                  <div className="rounded-md border border-border p-2">
                    <dt className="text-muted-foreground">CPF</dt>
                    <dd className="font-mono">{cpf(person)}</dd>
                  </div>
                </dl>
                <div className="mt-2 flex flex-wrap gap-1">{actions(person)}</div>
              </article>
            ))}
            {customers.length === 0 && (
              <p className="py-10 text-center text-sm text-muted-foreground">
                Nenhum cliente encontrado.
              </p>
            )}
          </div>
        </>
      )}

      <Dialog open={Boolean(edit)} onOpenChange={(value) => !value && setEdit(null)}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>Editar cliente</DialogTitle>
          </DialogHeader>
          {edit && (
            <div className="grid gap-4">
              <div className="grid gap-2">
                <Label className="text-xs text-muted-foreground">Usuário</Label>
                <Input
                  value={edit.username}
                  onChange={(event) => setEdit({ ...edit, username: event.target.value })}
                />
              </div>
              <div className="grid gap-2">
                <Label className="text-xs text-muted-foreground">Nome de exibição</Label>
                <Input
                  value={edit.displayName}
                  onChange={(event) => setEdit({ ...edit, displayName: event.target.value })}
                />
              </div>
              <div className="grid gap-2">
                <Label className="text-xs text-muted-foreground">Celular</Label>
                <Input
                  value={edit.phone}
                  onChange={(event) => setEdit({ ...edit, phone: event.target.value })}
                />
              </div>
            </div>
          )}
          <DialogFooter>
            <Button variant="outline" onClick={() => setEdit(null)}>
              Cancelar
            </Button>
            <Button onClick={() => persist.mutate()} disabled={persist.isPending}>
              {persist.isPending ? "Salvando..." : "Salvar"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog
        open={Boolean(detailUser)}
        onOpenChange={(value) => {
          if (!value) setDetailUser(null);
        }}
      >
        <DialogContent className="max-h-[88vh] overflow-y-auto sm:max-w-3xl">
          <DialogHeader>
            <DialogTitle>Ficha do cliente</DialogTitle>
          </DialogHeader>
          {detail.isLoading ? (
            <Skeleton className="h-64 w-full" />
          ) : detail.isError ? (
            <div
              role="alert"
              className="space-y-3 rounded-md border border-destructive/40 bg-destructive/10 p-4 text-sm"
            >
              <p className="flex items-center gap-2">
                <AlertTriangle className="size-4 shrink-0 text-destructive" />
                {(detail.error as Error).message}
              </p>
              {!isAccessDenied(detail.error) && (
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => void detail.refetch()}
                  disabled={detail.isRefetching}
                >
                  <RotateCcw className="mr-2 size-4" />
                  {detail.isRefetching ? "Tentando…" : "Tentar novamente"}
                </Button>
              )}
            </div>
          ) : (
            detail.data && (
              <div className="space-y-5 text-sm">
                <div>
                  <p className="font-medium">
                    {detail.data.profile.display_name || detail.data.profile.username}
                  </p>
                  <p className="text-muted-foreground">
                    {detail.data.profile.email} · {detail.data.profile.phone ?? "sem celular"}
                  </p>
                </div>
                <FichaExtra d={detail.data as never} />
                <SupplierProfilePanel userId={detailUser!} />
                <div className="grid gap-3 sm:grid-cols-3">
                  <div className="rounded-md border border-border p-3">
                    <p className="text-xs text-muted-foreground">Compras pagas</p>
                    <p className="text-lg font-semibold">{detail.data.summary.paidOrders}</p>
                  </div>
                  <div className="rounded-md border border-border p-3">
                    <p className="text-xs text-muted-foreground">Total gasto</p>
                    <p className="text-lg font-semibold">
                      {(detail.data.summary.spentCents / 100).toLocaleString("pt-BR", {
                        style: "currency",
                        currency: "BRL",
                      })}
                    </p>
                  </div>
                  <div className="rounded-md border border-border p-3">
                    <p className="text-xs text-muted-foreground">Pontos</p>
                    <p className="text-lg font-semibold">{detail.data.summary.pointsBalance}</p>
                  </div>
                </div>
                <div>
                  <p className="font-medium">Etiquetas</p>
                  <div className="mt-2 flex flex-wrap items-center gap-2">
                    {detail.data.tags.map((t) => (
                      <Badge
                        key={t.id}
                        variant="outline"
                        className="cursor-pointer"
                        onClick={() => applyTag.mutate({ tag: t.tag, remove: true })}
                      >
                        {t.tag} ×
                      </Badge>
                    ))}
                    {detail.data.tags.length === 0 && (
                      <span className="text-muted-foreground">Nenhuma etiqueta.</span>
                    )}
                  </div>
                  <div className="mt-2 flex gap-2">
                    <Input
                      value={tag}
                      onChange={(event) => setTag(event.target.value)}
                      placeholder="Nova etiqueta"
                      className="max-w-xs"
                    />
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => applyTag.mutate({ tag: tag.trim(), remove: false })}
                      disabled={tag.trim().length < 2}
                    >
                      Adicionar
                    </Button>
                  </div>
                </div>
                <div>
                  <p className="font-medium">Pedidos recentes</p>
                  {detail.data.orders.length === 0 ? (
                    <p className="text-muted-foreground">Nenhum pedido.</p>
                  ) : (
                    <ul className="mt-1 space-y-1 text-muted-foreground">
                      {detail.data.orders.slice(0, 8).map((o) => (
                        <li key={o.id}>
                          #{o.order_number} · {o.status} ·{" "}
                          {(o.total_cents / 100).toLocaleString("pt-BR", {
                            style: "currency",
                            currency: "BRL",
                          })}
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
                <div>
                  <p className="font-medium">Proxies ({detail.data.proxies.length})</p>
                  {detail.data.proxies.length === 0 ? (
                    <p className="text-muted-foreground">Nenhuma proxy.</p>
                  ) : (
                    <ul className="mt-2 space-y-2">
                      {detail.data.proxies.map((p) => {
                        const days = p.cycleEnd
                          ? Math.ceil((new Date(p.cycleEnd).getTime() - Date.now()) / 86_400_000)
                          : null;
                        const events = detail.data.proxyEvents.filter(
                          (e) => e.subscriptionId === p.id,
                        );
                        const reads = detail.data.credentialReads.filter(
                          (r) => r.subscriptionId === p.id,
                        );
                        return (
                          <li key={p.id} className="rounded-md border border-border p-3">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="font-medium">
                                PX-{String(p.number).padStart(6, "0")}
                              </span>
                              <Badge variant="outline">{PROXY_STATUS[p.status] ?? p.status}</Badge>
                              {p.isQa && <Badge variant="secondary">Teste</Badge>}
                              <span className="text-xs text-muted-foreground">
                                {p.kind || "—"} · {p.location || "—"} · {p.protocol || "—"}
                              </span>
                            </div>
                            <p className="mt-1 text-xs text-muted-foreground">
                              Vence:{" "}
                              {p.cycleEnd ? new Date(p.cycleEnd).toLocaleDateString("pt-BR") : "—"}
                              {days != null && ` (${days >= 0 ? `${days} dia(s)` : "vencida"})`} ·
                              Renovação automática: {p.autoRenew ? "ligada" : "desligada"}
                            </p>
                            <details className="mt-2">
                              <summary className="cursor-pointer text-xs">
                                Renovações e histórico ({events.length})
                              </summary>
                              {events.length === 0 ? (
                                <p className="mt-1 text-xs text-muted-foreground">Sem registros.</p>
                              ) : (
                                <ul className="mt-1 space-y-0.5 text-xs text-muted-foreground">
                                  {events.map((e) => (
                                    <li key={e.id}>
                                      {new Date(e.at).toLocaleString("pt-BR")} · {e.from ?? "—"} →{" "}
                                      {e.to}
                                      {e.reason ? ` · ${e.reason}` : ""}
                                    </li>
                                  ))}
                                </ul>
                              )}
                            </details>
                            <details className="mt-1">
                              <summary className="cursor-pointer text-xs">
                                Credenciais (leitura registrada · {reads.length} leitura(s) por
                                Admin)
                              </summary>
                              {reads.length > 0 && (
                                <ul className="mt-1 space-y-0.5 text-xs text-muted-foreground">
                                  {reads.slice(0, 5).map((r) => (
                                    <li key={r.id}>
                                      {new Date(r.at).toLocaleString("pt-BR")} · Admin{" "}
                                      {r.actor?.slice(0, 8)}
                                    </li>
                                  ))}
                                </ul>
                              )}
                              <div className="mt-2">
                                <ProxyAccess
                                  subscriptionId={p.id}
                                  kind={p.kind}
                                  hasSupplier={p.hasSupplier}
                                  isQa={p.isQa}
                                  onSynced={() => void refreshDetail()}
                                />
                              </div>
                            </details>
                          </li>
                        );
                      })}
                    </ul>
                  )}
                </div>
                <div>
                  <p className="font-medium">Chamados</p>
                  {detail.data.tickets.length === 0 ? (
                    <p className="text-muted-foreground">Nenhum chamado.</p>
                  ) : (
                    <ul className="mt-1 space-y-1 text-muted-foreground">
                      {detail.data.tickets.slice(0, 8).map((t) => (
                        <li key={t.id}>
                          #{t.ticket_number} · {t.subject} · {t.status}
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
                <div>
                  <p className="font-medium">Anotações internas</p>
                  <ul className="mt-1 space-y-1 text-muted-foreground">
                    {detail.data.notes.map((n) => (
                      <li key={n.id}>
                        {new Date(n.created_at).toLocaleString("pt-BR")} · {n.body}
                      </li>
                    ))}
                    {detail.data.notes.length === 0 && <li>Nenhuma anotação.</li>}
                  </ul>
                  <div className="mt-2 grid gap-2">
                    <Input
                      value={note}
                      onChange={(event) => setNote(event.target.value)}
                      placeholder="Escreva uma anotação interna"
                    />
                    <Button
                      size="sm"
                      onClick={() => addNote.mutate()}
                      disabled={addNote.isPending || note.trim().length < 2}
                    >
                      Salvar anotação
                    </Button>
                  </div>
                </div>
              </div>
            )
          )}
        </DialogContent>
      </Dialog>
      <Dialog open={Boolean(account)} onOpenChange={(value) => !value && setAccount(null)}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>Nova conta</DialogTitle>
          </DialogHeader>
          {account && (
            <div className="grid gap-4">
              <div className="grid gap-2">
                <Label className="text-xs text-muted-foreground">E-mail</Label>
                <Input
                  type="email"
                  value={account.email}
                  onChange={(event) => setAccount({ ...account, email: event.target.value })}
                />
              </div>
              <div className="grid gap-2">
                <Label className="text-xs text-muted-foreground">Usuário</Label>
                <Input
                  value={account.username}
                  onChange={(event) => setAccount({ ...account, username: event.target.value })}
                />
              </div>
              <div className="grid gap-2">
                <Label className="text-xs text-muted-foreground">Celular</Label>
                <Input
                  value={account.phone}
                  onChange={(event) => setAccount({ ...account, phone: event.target.value })}
                  placeholder="(11) 99999-0000"
                />
              </div>
              <div className="grid gap-2">
                <Label className="text-xs text-muted-foreground">
                  Senha inicial (mínimo 8 caracteres)
                </Label>
                <Input
                  value={account.password}
                  onChange={(event) => setAccount({ ...account, password: event.target.value })}
                />
              </div>
              <div className="grid gap-2">
                <Label className="text-xs text-muted-foreground">
                  Acesso administrativo (opcional)
                </Label>
                <select
                  className="h-10 rounded-md border border-border bg-background px-3 text-sm"
                  value={account.role}
                  onChange={(event) => setAccount({ ...account, role: event.target.value })}
                >
                  <option value="">Cliente comum</option>
                  <option value="admin">Administrador</option>
                  <option value="super_admin">Super administrador</option>
                  <option value="catalog_manager">Catálogo</option>
                  <option value="order_manager">Pedidos</option>
                  <option value="support_agent">Suporte</option>
                  <option value="finance_manager">Financeiro</option>
                  <option value="content_manager">Conteúdo</option>
                  <option value="security_manager">Segurança</option>
                </select>
              </div>
            </div>
          )}
          <DialogFooter>
            <Button variant="outline" onClick={() => setAccount(null)}>
              Cancelar
            </Button>
            <Button
              onClick={() => createAccount.mutate()}
              disabled={
                createAccount.isPending ||
                !account ||
                account.password.length < 8 ||
                account.username.trim().length < 3 ||
                account.phone.trim().length < 8 ||
                !account.email.includes("@")
              }
            >
              {createAccount.isPending ? "Criando..." : "Criar conta"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={Boolean(password)} onOpenChange={(value) => !value && setPassword(null)}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Senha de {password?.label}</DialogTitle>
          </DialogHeader>
          <div className="grid gap-4">
            <div className="grid gap-2">
              <Label className="text-xs text-muted-foreground">
                Nova senha (mínimo 8 caracteres)
              </Label>
              <Input value={newPassword} onChange={(event) => setNewPassword(event.target.value)} />
            </div>
            <Button
              variant="outline"
              onClick={() => password && sendReset.mutate(password.userId)}
              disabled={sendReset.isPending}
            >
              {sendReset.isPending ? "Enviando..." : "Ou enviar e-mail de redefinição"}
            </Button>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setPassword(null)}>
              Cancelar
            </Button>
            <Button
              onClick={() => changePassword.mutate()}
              disabled={changePassword.isPending || newPassword.length < 8}
            >
              {changePassword.isPending ? "Salvando..." : "Definir senha"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      <LegacyCustomersHistory />
    </AdminSection>
  );
}

const dt = (v: unknown) =>
  v
    ? new Date(String(v)).toLocaleString("pt-BR", {
        timeZone: "America/Sao_Paulo",
        day: "2-digit",
        month: "2-digit",
        year: "numeric",
        hour: "2-digit",
        minute: "2-digit",
        second: "2-digit",
      })
    : "Não registrado";
const money = (c: number) =>
  (c / 100).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const NR = "Não registrado";
type FichaData = {
  profile: Record<string, unknown>;
  identity?: {
    personType: "pf" | "pj";
    status: string;
    companyName: string | null;
    cnpjMasked: string | null;
    repName: string | null;
    repCpfMasked: string | null;
  };
  finance: {
    realCents: number;
    promoCents: number;
    sandboxCents: number;
    sandboxPromoCents: number;
    topupsCents: number;
    spentCents: number;
    refundsCents: number;
    manual: number;
  };
  adminView: null | {
    security: {
      created_at?: string;
      updated_at?: string;
      email_confirmed_at?: string;
      last_sign_in_at?: string;
      providers?: string[];
      signup_meta_suspicious?: boolean;
      signup_meta_keys?: string[];
      sessions?: Array<{
        created_at: string;
        updated_at: string;
        ip: string | null;
        user_agent: string | null;
        aal: string;
      }>;
      mfa?: Array<{ type: string; status: string; created_at: string }>;
      auth_events?: Array<{ at: string; action: string; ip: string | null }>;
    };
    roles: Array<{ role: string; created_at: string }>;
    origin: { kind: string; by: string | null; at: string | null };
    coupons: Array<{ coupon_id: string; discount_cents: number; created_at: string }>;
    timeline: Array<{ at: string; label: string }>;
    manualBy: Array<{
      id: string;
      created_at: string;
      environment: string;
      real_amount_cents: number;
      real_balance_after_cents: number;
      adjustment_reason: string | null;
      actor: string;
    }>;
  };
};
function Kv({ k, v }: { k: string; v: unknown }) {
  const txt = v == null || v === "" ? NR : String(v);
  return (
    <div className="flex justify-between gap-3 border-b border-border/50 py-1">
      <dt className="text-muted-foreground">{k}</dt>
      <dd
        className={`text-right font-medium break-all ${txt === NR ? "text-muted-foreground" : ""}`}
      >
        {txt}
      </dd>
    </div>
  );
}
function FichaExtra({ d }: { d: FichaData }) {
  const p = d.profile;
  const a = d.adminView;
  const s = a?.security;
  const f = d.finance;
  const mfaOn = (s?.mfa ?? []).some((m) => m.status === "verified");
  return (
    <div className="space-y-4">
      <section className="rounded-md border border-border p-3">
        <p className="mb-2 font-medium">Dados da conta</p>
        <dl className="grid gap-x-6 sm:grid-cols-2">
          <Kv k="ID interno" v={p["user_id"]} />
          <Kv k="Nome" v={p["display_name"]} />
          <Kv k="Usuário" v={p["username"]} />
          <Kv k="E-mail" v={p["email"]} />
          <Kv k="Telefone" v={p["phone"]} />
          <Kv k="Tipo" v={d.identity?.personType === "pj" ? "Pessoa jurídica" : "Pessoa física"} />
          <Kv
            k={d.identity?.personType === "pj" ? "Razão social" : "Nome"}
            v={d.identity?.personType === "pj" ? d.identity.companyName : p["display_name"]}
          />
          <Kv
            k={d.identity?.personType === "pj" ? "CNPJ" : "CPF"}
            v={d.identity?.personType === "pj" ? d.identity.cnpjMasked : p["cpf"]}
          />
          {d.identity?.personType === "pj" && (
            <>
              <Kv k="Representante" v={d.identity.repName} />
              <Kv k="CPF do representante" v={d.identity.repCpfMasked} />
            </>
          )}
          <Kv
            k="Dados do responsável"
            v={
              d.identity?.status === "data_validated" ? "Dados informados e validados" : "Pendente"
            }
          />
          <Kv k="Data de nascimento" v={null} />
          <Kv k="Status" v={p["account_status"]} />
          <Kv k="Funções" v={a ? a.roles.map((r) => r.role).join(", ") || "Cliente" : "—"} />
          <Kv k="Conta QA" v={p["is_qa_account"] ? "Sim" : "Não"} />
          <Kv k="Criada em" v={dt(s?.created_at ?? p["created_at"])} />
          <Kv k="Atualizada em" v={dt(p["updated_at"])} />
        </dl>
      </section>
      {a && (
        <section className="rounded-md border border-border p-3">
          <p className="mb-2 font-medium">
            Segurança e origem{" "}
            <span className="text-xs text-muted-foreground">(somente Super Admin)</span>
          </p>
          <dl className="grid gap-x-6 sm:grid-cols-2">
            <Kv k="Origem" v={`${a.origin.kind}${a.origin.by ? ` — ${a.origin.by}` : ""}`} />
            <Kv k="Método" v={(s?.providers ?? []).join(", ")} />
            <Kv
              k="E-mail confirmado"
              v={s?.email_confirmed_at ? dt(s.email_confirmed_at) : "Não"}
            />
            <Kv k="Último login" v={dt(s?.last_sign_in_at)} />
            <Kv k="2FA" v={mfaOn ? "Ativo" : "Desativado"} />
            <Kv k="IP de criação" v={null} />
          </dl>
          {s?.signup_meta_suspicious && (
            <p className="mt-2 rounded border border-destructive/50 bg-destructive/10 p-2 text-xs text-destructive">
              Alerta: no cadastro foram enviados campos de permissão (
              {(s.signup_meta_keys ?? []).join(", ")}). O formulário do site não envia esses campos
              — indica cadastro feito direto pela API tentando se passar por Admin. Esses campos não
              dão nenhuma permissão.
            </p>
          )}
          <p className="mt-3 text-xs font-semibold">
            Sessões / acessos (IP e dispositivo registrados pelo servidor)
          </p>
          {(s?.sessions ?? []).length === 0 ? (
            <p className="text-xs text-muted-foreground">{NR}</p>
          ) : (
            <ul className="mt-1 space-y-1 text-xs">
              {s!.sessions!.map((x, i) => (
                <li key={i}>
                  {dt(x.created_at)} · IP {x.ip ?? NR} · {x.aal} ·{" "}
                  <span className="text-muted-foreground">{x.user_agent ?? NR}</span>
                </li>
              ))}
            </ul>
          )}
          {(s?.auth_events ?? []).length > 0 && (
            <>
              <p className="mt-3 text-xs font-semibold">Histórico de login</p>
              <ul className="mt-1 space-y-0.5 text-xs">
                {s!.auth_events!.slice(0, 30).map((x, i) => (
                  <li key={i}>
                    {dt(x.at)} · {x.action} · IP {x.ip || NR}
                  </li>
                ))}
              </ul>
            </>
          )}
        </section>
      )}
      <section className="rounded-md border border-border p-3">
        <p className="mb-2 font-medium">Financeiro</p>
        <div className="grid gap-2 sm:grid-cols-3">
          <div className="rounded border border-border p-2">
            <p className="text-xs text-muted-foreground">Saldo real (Produção)</p>
            <p className="font-semibold">{money(f.realCents)}</p>
          </div>
          <div className="rounded border border-border p-2">
            <p className="text-xs text-muted-foreground">Saldo promocional (Produção)</p>
            <p className="font-semibold">{money(f.promoCents)}</p>
          </div>
          <div className="rounded border border-dashed border-border p-2">
            <p className="text-xs text-muted-foreground">Saldo Sandbox (teste)</p>
            <p className="font-semibold">{money(f.sandboxCents)}</p>
          </div>
        </div>
        <dl className="mt-2 grid gap-x-6 sm:grid-cols-2">
          <Kv k="Total de recargas (Produção)" v={money(f.topupsCents)} />
          <Kv k="Total gasto com saldo (Produção)" v={money(f.spentCents)} />
          <Kv k="Estornos (Produção)" v={money(f.refundsCents)} />
          <Kv k="Movimentações manuais" v={f.manual} />
          {a && <Kv k="Cupons utilizados" v={a.coupons.length} />}
        </dl>
        {a && a.manualBy.length > 0 && (
          <ul className="mt-2 space-y-0.5 text-xs">
            {a.manualBy.map((m) => (
              <li key={m.id}>
                {dt(m.created_at)} · {m.environment === "sandbox" ? "Sandbox" : "Produção"} ·{" "}
                {money(Number(m.real_amount_cents))} → saldo{" "}
                {money(Number(m.real_balance_after_cents))} · {m.actor} · {m.adjustment_reason}
              </li>
            ))}
          </ul>
        )}
      </section>
      {a && (
        <section className="rounded-md border border-border p-3">
          <p className="mb-2 font-medium">Histórico da conta</p>
          {a.timeline.length === 0 ? (
            <p className="text-xs text-muted-foreground">{NR}</p>
          ) : (
            <ol className="max-h-72 space-y-1 overflow-y-auto text-xs">
              {a.timeline.map((t, i) => (
                <li key={i}>
                  <span className="font-mono">{dt(t.at)}</span> — {t.label}
                </li>
              ))}
            </ol>
          )}
        </section>
      )}
    </div>
  );
}
