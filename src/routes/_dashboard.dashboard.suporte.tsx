import { SupportPlainText } from "@/components/support-plain-text";
import { createFileRoute } from "@tanstack/react-router";
import { useMemo, useState, type FormEvent } from "react";
import { useServerFn } from "@tanstack/react-start";
import { useQueryClient } from "@tanstack/react-query";
import { formatUpdatedAt } from "@/lib/support-live";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Skeleton } from "@/components/ui/skeleton";
import { DashboardEmpty } from "@/components/dashboard-empty";
import { DashboardPageHeader } from "@/components/dashboard-shell";
import {
  closeSupportTicket,
  openSupportTicket,
  replySupportTicket,
} from "@/lib/dashboard.functions";
import { useCustomerPortal } from "@/lib/use-customer-portal";

export const Route = createFileRoute("/_dashboard/dashboard/suporte")({
  head: () => ({
    meta: [
      { title: "Suporte | Franco Contingência" },
      { name: "description", content: "Abra e acompanhe seus atendimentos." },
      { property: "og:title", content: "Suporte | Franco Contingência" },
      { property: "og:description", content: "Acompanhe seus atendimentos." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: SupportPage,
});

function SupportPage() {
  const queryClient = useQueryClient();
  const [selected, setSelected] = useState<string | null>(null);
  // Atualiza sozinho só enquanto um chamado não encerrado está aberto na tela.
  const cached = queryClient.getQueryData<{ tickets: Array<{ id: string; status: string }> }>([
    "customer-portal",
  ]);
  const selectedStatus = cached?.tickets.find((ticket) => ticket.id === selected)?.status;
  const live = Boolean(selected) && selectedStatus !== undefined && selectedStatus !== "closed";
  const { data, isLoading, dataUpdatedAt, isRefetchError } = useCustomerPortal(true, live);
  const create = useServerFn(openSupportTicket);
  const reply = useServerFn(replySupportTicket);
  const close = useServerFn(closeSupportTicket);
  const [open, setOpen] = useState(false);
  const [subject, setSubject] = useState("");
  const [category, setCategory] = useState("");
  const [message, setMessage] = useState("");
  const [answer, setAnswer] = useState("");
  const categories = useMemo(
    () =>
      Array.isArray(data?.settings["support.categories"])
        ? (data?.settings["support.categories"] as string[])
        : [],
    [data],
  );
  if (isLoading || !data) return <Skeleton className="h-[60vh]" />;
  const hours =
    typeof data.settings["support.hours_text"] === "string"
      ? (data.settings["support.hours_text"] as string)
      : "";
  const activeTicket = data.tickets.find((ticket) => ticket.id === selected) ?? null;
  const thread = activeTicket
    ? data.ticketMessages.filter((item) => item.ticket_id === activeTicket.id)
    : [];

  async function submit(event: FormEvent) {
    event.preventDefault();
    try {
      await create({ data: { subject, message, category: category || "geral" } });
      setSubject("");
      setMessage("");
      setCategory("");
      setOpen(false);
      await queryClient.invalidateQueries({ queryKey: ["customer-portal"] });
      toast.success("Atendimento aberto.");
    } catch {
      toast.error("Não foi possível abrir o atendimento.");
    }
  }
  async function sendReply(event: FormEvent) {
    event.preventDefault();
    if (!activeTicket) return;
    try {
      await reply({ data: { ticketId: activeTicket.id, message: answer } });
      setAnswer("");
      await queryClient.invalidateQueries({ queryKey: ["customer-portal"] });
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Não foi possível enviar a mensagem.");
    }
  }
  async function closeTicket(id: string) {
    try {
      await close({ data: { ticketId: id } });
      await queryClient.invalidateQueries({ queryKey: ["customer-portal"] });
      toast.success("Atendimento encerrado.");
    } catch {
      toast.error("Não foi possível encerrar o atendimento.");
    }
  }

  return (
    <>
      <DashboardPageHeader
        title="Mensagens e suporte"
        description={hours || "Abra e acompanhe solicitações sem excesso de etapas."}
        action={
          <Dialog open={open} onOpenChange={setOpen}>
            <DialogTrigger asChild>
              <Button>Abrir atendimento</Button>
            </DialogTrigger>
            <DialogContent>
              <DialogHeader>
                <DialogTitle>Novo atendimento</DialogTitle>
                <DialogDescription>Descreva sua necessidade de forma objetiva.</DialogDescription>
              </DialogHeader>
              <form onSubmit={submit} className="space-y-4">
                <Input
                  value={subject}
                  onChange={(event) => setSubject(event.target.value)}
                  placeholder="Assunto"
                  minLength={3}
                  maxLength={160}
                  required
                />
                {categories.length > 0 ? (
                  <select
                    value={category}
                    onChange={(event) => setCategory(event.target.value)}
                    aria-label="Categoria"
                    className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm"
                  >
                    <option value="">Selecione a categoria</option>
                    {categories.map((item) => (
                      <option key={item} value={item}>
                        {item}
                      </option>
                    ))}
                  </select>
                ) : null}
                <Textarea
                  value={message}
                  onChange={(event) => setMessage(event.target.value)}
                  placeholder="Como podemos ajudar?"
                  maxLength={5000}
                  required
                />
                <Button
                  type="submit"
                  data-track="support:novo-chamado"
                  data-track-event="support_click"
                  className="w-full"
                >
                  Enviar
                </Button>
              </form>
            </DialogContent>
          </Dialog>
        }
      />
      {data.tickets.length === 0 ? (
        <DashboardEmpty
          title="Nenhum atendimento"
          description="Se precisar de ajuda, abra um atendimento e acompanhe o status aqui."
        />
      ) : (
        <div className="grid gap-4 lg:grid-cols-[.9fr_1.1fr]">
          <div className="space-y-3">
            {data.tickets.map((ticket) => (
              <button
                key={ticket.id}
                type="button"
                data-track="support:abrir-chamado"
                data-track-event="support_click"
                onClick={() => setSelected(ticket.id)}
                className={`w-full rounded-lg border p-5 text-left transition-colors ${selected === ticket.id ? "border-brand bg-accent" : "border-border bg-surface hover:bg-accent/50"}`}
              >
                <div className="flex items-center justify-between gap-3">
                  <p className="font-semibold">
                    #{ticket.ticket_number} · <SupportPlainText text={ticket.subject} />
                  </p>
                  <Badge variant={ticket.status === "closed" ? "outline" : "default"}>
                    {ticket.status === "closed" ? "Encerrado" : "Aberto"}
                  </Badge>
                </div>
                <p className="mt-1 text-sm text-muted-foreground">
                  {ticket.category} · {new Date(ticket.created_at).toLocaleString("pt-BR")}
                </p>
              </button>
            ))}
          </div>
          <div className="rounded-lg border border-border bg-surface p-5">
            {activeTicket ? (
              <>
                <div className="flex items-center justify-between gap-3">
                  <h2 className="font-display text-lg font-semibold">
                    #{activeTicket.ticket_number} · <SupportPlainText text={activeTicket.subject} />
                  </h2>
                  {activeTicket.status !== "closed" ? (
                    <Button
                      size="sm"
                      variant="ghost"
                      data-track="support:encerrar"
                      data-track-event="support_click"
                      onClick={() => void closeTicket(activeTicket.id)}
                    >
                      Encerrar
                    </Button>
                  ) : null}
                </div>
                <div className="mt-5 max-h-[45vh] space-y-3 overflow-y-auto pr-1">
                  {thread.length === 0 ? (
                    <p className="text-sm text-muted-foreground">Nenhuma mensagem ainda.</p>
                  ) : (
                    thread.map((item) => (
                      <div
                        key={item.id}
                        className={`rounded-lg border border-border p-4 text-sm ${item.sender_kind === "customer" ? "bg-accent/40" : "bg-background"}`}
                      >
                        <p className="text-xs font-semibold uppercase text-muted-foreground">
                          {item.sender_kind === "customer" ? "Você" : "Equipe Franco"}
                        </p>
                        <p className="mt-2 whitespace-pre-wrap">
                          <SupportPlainText text={item.body} />
                        </p>
                        <p className="mt-2 text-xs text-muted-foreground">
                          {new Date(item.created_at).toLocaleString("pt-BR")}
                        </p>
                      </div>
                    ))
                  )}
                </div>
                {live && (
                  <p className="mt-1 text-xs text-muted-foreground" aria-live="polite">
                    {isRefetchError
                      ? "Não foi possível atualizar agora; tentaremos de novo em instantes."
                      : `Atualiza automaticamente · última atualização ${formatUpdatedAt(dataUpdatedAt)}`}
                  </p>
                )}
                {activeTicket.status !== "closed" ? (
                  <form onSubmit={sendReply} className="mt-5 space-y-3">
                    <Textarea
                      value={answer}
                      onChange={(event) => setAnswer(event.target.value)}
                      placeholder="Escreva sua mensagem"
                      maxLength={5000}
                      required
                    />
                    <Button type="submit">Enviar mensagem</Button>
                  </form>
                ) : (
                  <p className="mt-5 text-sm text-muted-foreground">
                    Este atendimento foi encerrado.
                  </p>
                )}
              </>
            ) : (
              <p className="text-sm text-muted-foreground">
                Selecione um atendimento para ver a conversa.
              </p>
            )}
          </div>
        </div>
      )}
    </>
  );
}
