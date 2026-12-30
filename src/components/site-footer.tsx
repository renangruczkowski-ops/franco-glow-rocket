import { Link } from "@tanstack/react-router";
import { Instagram, Youtube } from "lucide-react";
import { FrancoBrand } from "@/components/franco-brand";
import { siteText, useSiteLinks, useSiteSettings } from "@/lib/site-config";
import { useSectionVisibility } from "@/lib/section-visibility";
import { useAdminIdentity } from "@/lib/use-admin-identity";
const storeSearch = { categoria: "", q: "", ordem: "vendas", estoque: false, pagina: 1 } as const;
export function SiteFooter() {
  const platformLinks = useSiteLinks();
  const { isVisible: v } = useSectionVisibility();
  const texts = useSiteSettings();
  const isAdmin = useAdminIdentity().isAdmin;
  return (
    <footer className="border-t border-border bg-background-secondary">
      <div className="mx-auto max-w-7xl px-5 py-12 lg:px-8">
        <div className="grid gap-10 sm:grid-cols-2 lg:grid-cols-[1.2fr_repeat(4,1fr)]">
          <div>
            <FrancoBrand />
            <p className="mt-4 max-w-xs text-sm leading-6 text-muted-foreground">
              {siteText(
                texts,
                "footer.tagline",
                "Ativos e recursos para manter sua operação em movimento.",
              )}
            </p>
            <div className="mt-5 flex gap-3">
              {platformLinks.instagram && v("link.instagram") && (
                <a
                  href={platformLinks.instagram}
                  target="_blank"
                  rel="noreferrer"
                  aria-label="Instagram"
                  className="text-muted-foreground hover:text-foreground"
                >
                  <Instagram className="size-5" />
                </a>
              )}
              {platformLinks.youtube && v("link.youtube") && (
                <a
                  href={platformLinks.youtube}
                  target="_blank"
                  rel="noreferrer"
                  aria-label="YouTube"
                  className="text-muted-foreground hover:text-foreground"
                >
                  <Youtube className="size-5" />
                </a>
              )}
            </div>
          </div>
          <FooterGroup title="Produtos">
            {v("loja") && (
              <Link to="/loja" search={storeSearch}>
                Loja
              </Link>
            )}
            {<Link to="/bms-com-gastos">BMS com Gastos</Link>}
            {v("mais-vendidos") && <Link to="/mais-vendidos">Mais vendidos</Link>}
            {v("proxy") && (
              <Link to="/proxy" search={{ plano: "" }}>
                Proxy
              </Link>
            )}
            {(v("email-temporario") || isAdmin) && (
              <Link to="/email-temporario">E-mail Temporário</Link>
            )}
          </FooterGroup>
          <FooterGroup title="Recursos">
            {v("mentorias") && <Link to="/mentorias">Mentorias</Link>}
            {v("conteudos-gratuitos") && <Link to="/conteudos-gratuitos">Conteúdos Gratuitos</Link>}
            {v("ferramentas") && <Link to="/ferramentas">Ferramentas</Link>}
            {v("parcerias") && <Link to="/parcerias">Parcerias</Link>}
          </FooterGroup>
          <FooterGroup title="Franco Contingência">
            <Link to="/">Início</Link>
            {v("venda-conosco") && <Link to="/venda-conosco">Venda conosco</Link>}
            <Link to="/dashboard">Área do cliente</Link>
          </FooterGroup>
          <FooterGroup title="Suporte">
            <Link to="/dashboard/suporte">Atendimento</Link>
            <Link to="/dashboard/ajuda">Ajuda</Link>
            {platformLinks.community && v("link.comunidade") && (
              <a href={platformLinks.community} target="_blank" rel="noreferrer">
                Comunidade
              </a>
            )}
          </FooterGroup>
        </div>
        <div className="mt-10 flex flex-wrap items-center justify-between gap-3 border-t border-border pt-6 text-xs text-muted-foreground">
          <span>
            {siteText(
              texts,
              "footer.copyright",
              "© 2026 Franco Contingência. Todos os direitos reservados.",
            )}
          </span>
          <button
            type="button"
            className="underline hover:text-foreground"
            onClick={() => window.dispatchEvent(new Event("franco:open-consent"))}
          >
            Preferências de analytics
          </button>
        </div>
      </div>
    </footer>
  );
}
function FooterGroup({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div>
      <h2 className="text-sm font-semibold">{title}</h2>
      <nav className="mt-4 flex flex-col gap-3 text-sm text-muted-foreground [&_a]:transition-colors [&_a:hover]:text-foreground">
        {children}
      </nav>
    </div>
  );
}
