import { useState } from "react";
import { Link } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { MessageCircleQuestion, Star } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { ProductFaq } from "@/components/product-faq";
import type { ProductFaqItem } from "@/lib/product-faq-preview";
import { useAuth } from "@/lib/auth-context";
import {
  askProductQuestion,
  getMyProductFeedback,
  getProductFeedback,
  submitProductReview,
} from "@/lib/product-feedback.functions";
import { QUESTION_MAX, QUESTION_MIN, REVIEW_COMMENT_MAX } from "@/lib/product-feedback";
import { useViewAsUserId } from "@/lib/view-mode";
import { VIEW_READ_ONLY } from "@/lib/storefront-view-policy";

const QSTATUS: Record<string, string> = {
  pending: "Aguardando resposta",
  published: "Respondida",
  hidden: "Não publicada",
};

function Stars({ value, size = "size-4" }: { value: number; size?: string }) {
  return (
    <span className="inline-flex" aria-label={`${value} de 5 estrelas`}>
      {[1, 2, 3, 4, 5].map((n) => (
        <Star
          key={n}
          className={`${size} ${n <= Math.round(value) ? "fill-warning text-warning" : "text-muted-foreground/40"}`}
        />
      ))}
    </span>
  );
}

export function ProductFeedbackSections({
  productId,
  faqs,
}: {
  productId: number;
  faqs: ProductFaqItem[];
}) {
  const viewAs = useViewAsUserId();
  const { user } = useAuth();
  const qc = useQueryClient();
  const fetchPublic = useServerFn(getProductFeedback);
  const fetchMine = useServerFn(getMyProductFeedback);
  const ask = useServerFn(askProductQuestion);
  const review = useServerFn(submitProductReview);
  const pub = useQuery({
    queryKey: ["product-feedback", productId],
    queryFn: () => fetchPublic({ data: { productId } }),
  });
  const mine = useQuery({
    queryKey: ["product-feedback-mine", productId, user?.id],
    queryFn: () => fetchMine({ data: { productId } }),
    enabled: Boolean(user) && !viewAs,
  });
  const [question, setQuestion] = useState("");
  const [rating, setRating] = useState(0);
  const [comment, setComment] = useState("");
  const [sending, setSending] = useState<"q" | "r" | null>(null);

  const refresh = () =>
    Promise.all([
      qc.invalidateQueries({ queryKey: ["product-feedback", productId] }),
      qc.invalidateQueries({ queryKey: ["product-feedback-mine", productId] }),
    ]);
  const sendQuestion = async () => {
    if (viewAs) return;
    setSending("q");
    try {
      await ask({ data: { productId, question } });
      setQuestion("");
      toast.success("Pergunta enviada. A equipe Franco vai responder em breve.");
      await refresh();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Não foi possível enviar.");
    } finally {
      setSending(null);
    }
  };
  const sendReview = async (orderId: string) => {
    if (viewAs) return;
    setSending("r");
    try {
      await review({ data: { productId, orderId, rating, comment } });
      toast.success("Avaliação enviada. Ela aparece aqui depois da aprovação da equipe.");
      await refresh();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Não foi possível enviar.");
    } finally {
      setSending(null);
    }
  };

  const errorBox = (retry: () => void) => (
    <div role="alert" className="mt-4 rounded-xl border border-destructive/40 p-5 text-sm">
      Não foi possível carregar.{" "}
      <Button variant="outline" size="sm" className="ml-2" onClick={retry}>
        Tentar novamente
      </Button>
    </div>
  );
  const data = pub.data;

  return (
    <>
      <section
        className="mt-6 rounded-2xl border border-border bg-surface p-5 sm:p-9"
        aria-labelledby="product-reviews-title"
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <Star className="size-5 text-warning" />
            <h2
              id="product-reviews-title"
              className="font-display text-xl font-semibold sm:text-2xl"
            >
              Avaliações
            </h2>
          </div>
          {data && data.average !== null && (
            <p className="flex items-center gap-2 text-sm">
              <strong className="font-display text-2xl">
                {data.average.toFixed(1).replace(".", ",")}
              </strong>
              <Stars value={data.average} />
              <span className="text-muted-foreground">({data.count})</span>
            </p>
          )}
        </div>
        {pub.isError ? (
          errorBox(() => pub.refetch())
        ) : pub.isLoading ? (
          <p className="mt-4 text-sm text-muted-foreground">Carregando…</p>
        ) : data && data.count === 0 ? (
          <p className="mt-4 rounded-xl border border-dashed border-border p-6 text-center text-sm text-muted-foreground">
            Este produto ainda não tem avaliações
          </p>
        ) : (
          <ul className="mt-5 space-y-3">
            {data?.reviews.map((r) => (
              <li
                key={r.id}
                className="rounded-xl border border-border/60 bg-background-secondary/40 p-4"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <Stars value={r.rating} />
                  <span className="text-xs text-muted-foreground">
                    {r.author} · {new Date(r.createdAt).toLocaleDateString("pt-BR")}
                  </span>
                </div>
                {r.comment && (
                  <p className="mt-2 whitespace-pre-line break-words text-sm leading-6 text-muted-foreground">
                    {r.comment}
                  </p>
                )}
              </li>
            ))}
          </ul>
        )}
        {user && mine.data?.review && (
          <p className="mt-4 rounded-lg bg-primary/5 p-3 text-sm text-muted-foreground">
            Sua avaliação: {mine.data.review.rating} estrela(s) —{" "}
            {mine.data.review.status === "approved"
              ? "publicada"
              : mine.data.review.status === "pending"
                ? "aguardando aprovação"
                : "não publicada"}
            .
          </p>
        )}
        {user && mine.data?.eligibleOrderId && (
          <div className="mt-5 rounded-xl border border-primary/25 p-4">
            <p className="text-sm font-semibold">Avalie sua compra</p>
            <div className="mt-2 flex gap-1" role="radiogroup" aria-label="Nota">
              {[1, 2, 3, 4, 5].map((n) => (
                <button
                  key={n}
                  type="button"
                  role="radio"
                  aria-checked={rating === n}
                  aria-label={`${n} estrela(s)`}
                  onClick={() => setRating(n)}
                  className="p-1"
                >
                  <Star
                    className={`size-7 ${n <= rating ? "fill-warning text-warning" : "text-muted-foreground/50"}`}
                  />
                </button>
              ))}
            </div>
            <Textarea
              className="mt-3"
              rows={3}
              maxLength={REVIEW_COMMENT_MAX}
              placeholder="Conte como foi sua experiência (opcional)"
              value={comment}
              onChange={(e) => setComment(e.target.value)}
            />
            <Button
              className="mt-3"
              disabled={Boolean(viewAs) || rating === 0 || sending === "r"}
              onClick={() => {
                const id = mine.data?.eligibleOrderId;
                if (id) void sendReview(id);
              }}
            >
              Enviar avaliação
            </Button>
          </div>
        )}
      </section>

      <section
        className="mt-6 rounded-2xl border border-primary/25 bg-surface p-5 sm:p-9"
        aria-labelledby="product-questions-title"
      >
        <div className="flex items-center gap-2">
          <MessageCircleQuestion className="size-5 text-brand-light" />
          <h2
            id="product-questions-title"
            className="font-display text-xl font-semibold sm:text-2xl"
          >
            Perguntas sobre o produto
          </h2>
        </div>
        <p className="mt-2 text-sm text-muted-foreground">
          Dúvidas respondidas pela equipe Franco.
        </p>
        {user ? (
          <form
            className="mt-5"
            onSubmit={(event) => {
              event.preventDefault();
              void sendQuestion();
            }}
          >
            <label htmlFor="product-question" className="sr-only">
              Sua pergunta
            </label>
            <div className="flex flex-col gap-3 sm:flex-row">
              <Textarea
                disabled={Boolean(viewAs)}
                id="product-question"
                rows={2}
                maxLength={QUESTION_MAX}
                placeholder="Escreva sua pergunta sobre este produto"
                value={question}
                onChange={(e) => setQuestion(e.target.value)}
                className="min-h-12 flex-1"
              />
              <Button
                title={viewAs ? VIEW_READ_ONLY : undefined}
                type="submit"
                disabled={
                  Boolean(viewAs) || question.trim().length < QUESTION_MIN || sending === "q"
                }
                className="h-12 sm:w-40"
              >
                Perguntar
              </Button>
            </div>
            <p className="mt-2 text-xs text-muted-foreground">
              Sua pergunta aparece aqui depois que a equipe responder.
            </p>
          </form>
        ) : (
          <p className="mt-5 rounded-xl border border-border p-4 text-sm text-muted-foreground">
            <Link to="/login" className="font-semibold text-brand-light hover:underline">
              Entre na sua conta
            </Link>{" "}
            para fazer uma pergunta.
          </p>
        )}
        {user && (mine.data?.questions.length ?? 0) > 0 && (
          <div className="mt-5">
            <h3 className="text-sm font-semibold">Suas perguntas</h3>
            <ul className="mt-2 space-y-2">
              {mine.data?.questions.map((q) => (
                <li key={q.id} className="rounded-lg border border-border/60 p-3 text-sm">
                  <p className="break-words">{q.question}</p>
                  <p className="mt-1 text-xs text-muted-foreground">{QSTATUS[q.status]}</p>
                </li>
              ))}
            </ul>
          </div>
        )}
        {pub.isError
          ? errorBox(() => pub.refetch())
          : (data?.questions.length ?? 0) > 0 && (
              <ul className="mt-6 space-y-3">
                {data?.questions.map((q) => (
                  <li
                    key={q.id}
                    className="rounded-xl border border-border/60 bg-background-secondary/40 p-4"
                  >
                    <p className="break-words text-sm font-semibold">{q.question}</p>
                    <p className="mt-1 text-xs text-muted-foreground">
                      {q.author} · {new Date(q.createdAt).toLocaleDateString("pt-BR")}
                    </p>
                    <div className="mt-3 rounded-lg border-l-2 border-primary bg-primary/5 p-3">
                      <p className="text-xs font-semibold text-brand-light">
                        Resposta da equipe Franco
                      </p>
                      <p className="mt-1 whitespace-pre-line break-words text-sm leading-6 text-muted-foreground">
                        {q.answer}
                      </p>
                    </div>
                  </li>
                ))}
              </ul>
            )}
        {faqs.length > 0 ? (
          <ProductFaq items={faqs} />
        ) : (
          !pub.isLoading &&
          !pub.isError &&
          (data?.questions.length ?? 0) === 0 && (
            <p className="mt-5 rounded-xl border border-dashed border-border p-6 text-center text-sm text-muted-foreground">
              Nenhuma pergunta respondida ainda.
            </p>
          )
        )}
      </section>
    </>
  );
}
