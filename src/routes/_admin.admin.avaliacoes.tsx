import { useState } from "react";
import { QueryErrorState } from "@/components/query-state";
import { createFileRoute } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { MessageSquare, Star } from "lucide-react";
import { toast } from "sonner";
import { AdminSection } from "@/components/admin-section";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  adminAnswerQuestion,
  adminListProductFeedback,
  adminModerateReview,
} from "@/lib/product-feedback.functions";

export const Route = createFileRoute("/_admin/admin/avaliacoes")({
  head: () => ({
    meta: [
      { title: "Avaliações e perguntas | Admin Franco" },
      {
        name: "description",
        content: "Moderação de avaliações e respostas às perguntas dos clientes.",
      },
      { property: "og:title", content: "Avaliações e perguntas | Admin Franco" },
      {
        property: "og:description",
        content: "Moderação de avaliações e respostas às perguntas dos clientes.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: FeedbackAdmin,
});

const STATUS: Record<string, string> = {
  pending: "Aguardando",
  approved: "Aprovada",
  hidden: "Oculta",
  published: "Publicada",
};

function FeedbackAdmin() {
  const list = useServerFn(adminListProductFeedback);
  const moderate = useServerFn(adminModerateReview);
  const answer = useServerFn(adminAnswerQuestion);
  const qc = useQueryClient();
  const query = useQuery({ queryKey: ["admin-product-feedback"], queryFn: () => list() });
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState<string | null>(null);
  const run = async (id: string, fn: () => Promise<unknown>, ok: string) => {
    setBusy(id);
    try {
      await fn();
      toast.success(ok);
      await qc.invalidateQueries({ queryKey: ["admin-product-feedback"] });
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Não foi possível salvar.");
    } finally {
      setBusy(null);
    }
  };

  return (
    <AdminSection
      eyebrow="Conteúdo"
      title="Avaliações e perguntas"
      description="Avaliações só aparecem na página do produto depois de aprovadas. Perguntas só aparecem depois de respondidas e publicadas. Cada ação fica registrada na auditoria."
      icon={MessageSquare}
    >
      {query.isError ? (
        <div className="mt-8">
          <QueryErrorState
            error={query.error}
            onRetry={() => void query.refetch()}
            retrying={query.isFetching}
            what="as avaliações e perguntas"
          />
        </div>
      ) : query.isLoading ? (
        <p className="mt-8 text-sm text-muted-foreground">Carregando…</p>
      ) : (
        <Tabs defaultValue="perguntas" className="mt-8">
          <TabsList>
            <TabsTrigger value="perguntas">
              Perguntas ({query.data?.questions.filter((q) => q.status === "pending").length ?? 0}{" "}
              pendentes)
            </TabsTrigger>
            <TabsTrigger value="avaliacoes">
              Avaliações ({query.data?.reviews.filter((r) => r.status === "pending").length ?? 0}{" "}
              pendentes)
            </TabsTrigger>
          </TabsList>
          <TabsContent value="perguntas" className="mt-6 space-y-4">
            {query.data?.questions.length === 0 && (
              <p className="rounded-xl border border-dashed border-border p-6 text-center text-sm text-muted-foreground">
                Nenhuma pergunta recebida.
              </p>
            )}
            {query.data?.questions.map((q) => {
              const text = drafts[q.id] ?? q.answer ?? "";
              return (
                <article key={q.id} className="rounded-xl border border-border bg-surface p-5">
                  <p className="text-xs text-muted-foreground">
                    {q.productName} · {q.author} · {new Date(q.created_at).toLocaleString("pt-BR")}{" "}
                    · <strong>{STATUS[q.status]}</strong>
                  </p>
                  <p className="mt-2 whitespace-pre-line text-sm font-semibold">{q.question}</p>
                  <Textarea
                    className="mt-3"
                    rows={3}
                    maxLength={2000}
                    placeholder="Resposta da equipe"
                    value={text}
                    onChange={(e) => setDrafts((d) => ({ ...d, [q.id]: e.target.value }))}
                  />
                  <div className="mt-3 flex flex-wrap gap-2">
                    <Button
                      size="sm"
                      disabled={busy === q.id || !text.trim()}
                      onClick={() =>
                        run(
                          q.id,
                          () => answer({ data: { id: q.id, answer: text, status: "published" } }),
                          "Resposta publicada.",
                        )
                      }
                    >
                      Responder e publicar
                    </Button>
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={busy === q.id}
                      onClick={() =>
                        run(
                          q.id,
                          () => answer({ data: { id: q.id, answer: text, status: "hidden" } }),
                          "Pergunta ocultada.",
                        )
                      }
                    >
                      Ocultar
                    </Button>
                  </div>
                </article>
              );
            })}
          </TabsContent>
          <TabsContent value="avaliacoes" className="mt-6 space-y-4">
            {query.data?.reviews.length === 0 && (
              <p className="rounded-xl border border-dashed border-border p-6 text-center text-sm text-muted-foreground">
                Nenhuma avaliação recebida.
              </p>
            )}
            {query.data?.reviews.map((r) => (
              <article key={r.id} className="rounded-xl border border-border bg-surface p-5">
                <p className="text-xs text-muted-foreground">
                  {r.productName} · {r.author} · {new Date(r.created_at).toLocaleString("pt-BR")} ·{" "}
                  <strong>{STATUS[r.status]}</strong>
                </p>
                <p className="mt-2 flex items-center gap-1 text-sm font-semibold">
                  {r.rating} <Star className="size-4 fill-warning text-warning" />
                </p>
                {r.comment && (
                  <p className="mt-2 whitespace-pre-line text-sm text-muted-foreground">
                    {r.comment}
                  </p>
                )}
                <Textarea
                  className="mt-3"
                  rows={2}
                  maxLength={300}
                  placeholder="Motivo (opcional)"
                  value={drafts[r.id] ?? r.moderation_note ?? ""}
                  onChange={(e) => setDrafts((d) => ({ ...d, [r.id]: e.target.value }))}
                />
                <div className="mt-3 flex flex-wrap gap-2">
                  <Button
                    size="sm"
                    disabled={busy === r.id}
                    onClick={() =>
                      run(
                        r.id,
                        () =>
                          moderate({
                            data: { id: r.id, status: "approved", note: drafts[r.id] ?? "" },
                          }),
                        "Avaliação aprovada.",
                      )
                    }
                  >
                    Aprovar
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={busy === r.id}
                    onClick={() =>
                      run(
                        r.id,
                        () =>
                          moderate({
                            data: { id: r.id, status: "hidden", note: drafts[r.id] ?? "" },
                          }),
                        "Avaliação ocultada.",
                      )
                    }
                  >
                    Ocultar
                  </Button>
                </div>
              </article>
            ))}
          </TabsContent>
        </Tabs>
      )}
    </AdminSection>
  );
}
