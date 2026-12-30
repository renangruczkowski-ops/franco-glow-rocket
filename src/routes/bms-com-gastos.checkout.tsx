import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { ArrowLeft, LockKeyhole, MessageCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { SiteFooter } from "@/components/site-footer";
import { SiteHeader } from "@/components/site-header";
import { useAuth } from "@/lib/auth-context";
import { prepareBmCheckout, previewBmCheckout } from "@/lib/bm-stock.functions";
import { bmWhatsappLink, formatBmPrice } from "@/lib/bm-stock";
import { useSiteLinks } from "@/lib/site-config";

const searchSchema = z.object({
  itens: z.string().max(2000).catch(""),
  origem: z.enum(["carrinho", "produto"]).optional().catch(undefined),
  cupom: z.string().max(40).optional().catch(undefined),
});
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export const Route = createFileRoute("/bms-com-gastos/checkout")({
  validateSearch: searchSchema,
  head: () => ({
    meta: [
      { title: "Checkout | BMs com Gastos | Franco Contingência" },
      { name: "description", content: "Confira os ativos escolhidos e finalize a compra." },
      { property: "og:title", content: "Checkout | Franco Contingência" },
      { property: "og:description", content: "Finalize a compra dos ativos escolhidos." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: CheckoutPage,
});

function CheckoutPage() {
  const { itens, origem, cupom } = Route.useSearch();
  const ids = [...new Set(itens.split(",").filter((id) => UUID.test(id)))].slice(0, 50);
  const { user, loading } = useAuth();
  const links = useSiteLinks();
  const preview = useServerFn(previewBmCheckout);
  const prepare = useServerFn(prepareBmCheckout);
  // Logado: conferência autenticada; visitante: prévia pública. Ambas revalidam preço e disponibilidade no servidor.
  const q = useQuery({
    queryKey: ["bm-checkout", user?.id ?? "anon", ids, cupom],
    queryFn: () =>
      user ? prepare({ data: { ids, coupon: cupom } }) : preview({ data: { ids, coupon: cupom } }),
    enabled: !loading && ids.length > 0,
  });
  const backTo = origem === "carrinho" ? "/bms-com-gastos/carrinho" : "/bms-com-gastos";
  const resumePath = `/bms-com-gastos/checkout?itens=${ids.join(",")}${origem ? `&origem=${origem}` : ""}${cupom ? `&cupom=${encodeURIComponent(cupom)}` : ""}`;
  const saveResume = () => {
    window.sessionStorage.setItem("franco-login-destination", resumePath);
    window.localStorage.setItem(
      "franco-bm-checkout-resume",
      JSON.stringify({ path: resumePath, at: Date.now() }),
    );
  };
  const data = q.data;
  const unavailable = data?.lines.filter((l) => !l.available) ?? [];

  return (
    <div className="min-h-screen bg-background text-foreground">
      <SiteHeader />
      <main className="mx-auto max-w-4xl px-5 py-6 lg:px-8">
        <Button asChild variant="ghost" size="sm" className="mb-4">
          <Link to={backTo}>
            <ArrowLeft />
            Voltar
          </Link>
        </Button>
        <h1 className="font-display text-2xl font-semibold">Finalizar compra</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Preços, promoções e disponibilidade são conferidos novamente pelo servidor.
        </p>

        {ids.length === 0 ? (
          <div className="mt-6 rounded-lg border border-dashed border-border bg-surface p-10 text-center">
            <p>Nenhum ativo selecionado.</p>
            <Button asChild className="mt-5">
              <Link to="/bms-com-gastos">Ver ativos</Link>
            </Button>
          </div>
        ) : q.isLoading || loading ? (
          <Skeleton className="mt-6 h-72" />
        ) : q.isError ? (
          <div className="mt-6 rounded-lg border border-destructive/40 bg-surface p-6 text-sm text-destructive">
            Não foi possível conferir os itens agora.{" "}
            <button className="font-semibold underline" onClick={() => void q.refetch()}>
              Tentar novamente
            </button>
          </div>
        ) : (
          data && (
            <div className="mt-6 grid gap-6 lg:grid-cols-[1.4fr_.6fr]">
              <section>
                {unavailable.length > 0 && (
                  <div
                    role="alert"
                    className="mb-4 rounded-lg border border-destructive/40 bg-surface p-4 text-sm"
                  >
                    <p className="font-semibold text-destructive">
                      {unavailable.length === data.lines.length
                        ? "Os itens escolhidos não estão mais disponíveis."
                        : "Alguns itens ficaram indisponíveis e não serão cobrados."}
                    </p>
                    <p className="mt-1 text-muted-foreground">
                      Revise sua compra antes de continuar.
                    </p>
                    <Button asChild variant="outline" size="sm" className="mt-3">
                      <Link to={backTo}>Revisar compra</Link>
                    </Button>
                  </div>
                )}
                <ul className="divide-y divide-border rounded-lg border border-border bg-surface">
                  {data.lines.map((l) => (
                    <li key={l.id} className="flex items-center gap-3 p-4">
                      <div className="min-w-0 flex-1">
                        {l.slug ? (
                          <Link
                            to="/bms-com-gastos/$slug"
                            params={{ slug: l.slug }}
                            className="line-clamp-2 text-sm font-medium hover:text-brand-light"
                          >
                            {l.title}
                          </Link>
                        ) : (
                          <p className="text-sm font-medium">{l.title}</p>
                        )}
                        {!l.available && (
                          <p className="text-xs text-destructive">
                            {l.reason === "sold"
                              ? "Vendido"
                              : l.reason === "whatsapp_only"
                                ? "Compra somente pelo WhatsApp"
                                : "Indisponível"}
                          </p>
                        )}
                      </div>
                      <span
                        className={`shrink-0 text-sm font-semibold ${l.available ? "" : "text-muted-foreground line-through"}`}
                      >
                        {formatBmPrice(l.available ? l.priceCents : l.listCents)}
                      </span>
                    </li>
                  ))}
                </ul>
              </section>
              <aside className="h-fit rounded-lg border border-border bg-surface p-5 lg:sticky lg:top-24">
                <h2 className="font-display text-lg font-semibold">Pagamento</h2>
                {data.discountCents > 0 && data.coupon?.ok && (
                  <>
                    <p className="mt-4 flex justify-between text-sm text-muted-foreground">
                      <span>Subtotal</span>
                      <span>{formatBmPrice(data.subtotalCents)}</span>
                    </p>
                    <p className="mt-1 flex justify-between text-sm text-success">
                      <span>Cupom {data.coupon.code}</span>
                      <span>-{formatBmPrice(data.discountCents)}</span>
                    </p>
                  </>
                )}
                {data.coupon && !data.coupon.ok && (
                  <p className="mt-3 text-xs text-destructive">{data.coupon.reason}</p>
                )}
                <p className="mt-4 flex justify-between border-t border-border pt-3 text-lg font-semibold">
                  <span>Total</span>
                  <span>{formatBmPrice(data.totalCents)}</span>
                </p>
                <div className="mt-4 flex gap-2 rounded-lg border border-border bg-background p-3 text-xs text-muted-foreground">
                  <MessageCircle className="mt-0.5 size-4 shrink-0 text-brand-light" />
                  <p>
                    Entrega pelo WhatsApp após a confirmação do pagamento: fale com a equipe e envie
                    o seu e-mail para receber o link de convite.
                  </p>
                </div>
                {!user ? (
                  <>
                    <p className="mt-4 text-sm text-muted-foreground">
                      Entre na sua conta para continuar. Seus itens ficam guardados.
                    </p>
                    <Button asChild className="mt-3 h-11 w-full">
                      <Link to="/login" onClick={saveResume}>
                        Entrar para continuar
                      </Link>
                    </Button>
                    <Button asChild variant="outline" className="mt-2 h-11 w-full">
                      <Link to="/cadastro" onClick={saveResume}>
                        Criar conta
                      </Link>
                    </Button>
                  </>
                ) : (
                  <>
                    <Button className="mt-5 h-11 w-full" disabled>
                      <LockKeyhole />
                      Pagamento indisponível
                    </Button>
                    <p className="mt-3 text-xs text-muted-foreground">
                      O pagamento online destes ativos ainda está sendo ativado. Nenhuma cobrança é
                      feita por aqui. Para comprar agora, fale com a equipe.
                    </p>
                  </>
                )}
                <Button asChild variant="outline" className="mt-3 w-full">
                  <a
                    href={bmWhatsappLink(
                      links.whatsapp,
                      data.lines
                        .filter((l) => l.available)
                        .map((l) => l.title)
                        .join(", ") || "BMs com Gastos",
                    )}
                    target="_blank"
                    rel="noreferrer"
                  >
                    <MessageCircle />
                    Falar com a equipe
                  </a>
                </Button>
              </aside>
            </div>
          )
        )}
      </main>
      <SiteFooter />
    </div>
  );
}
