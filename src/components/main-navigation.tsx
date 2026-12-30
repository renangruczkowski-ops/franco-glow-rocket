import { Link } from "@tanstack/react-router";
import { ChevronDown, ExternalLink, Youtube } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { useSiteLinks } from "@/lib/site-config";
import { useSectionVisibility } from "@/lib/section-visibility";
import { useAdminIdentity } from "@/lib/use-admin-identity";
import { ToolsDialog } from "@/components/tools-dialog";
import { useMentorshipPreview } from "@/lib/use-mentorship-preview";

const primaryClass =
  "whitespace-nowrap rounded-full px-2 py-1.5 text-sm font-medium text-muted-foreground transition-colors hover:text-foreground data-[status=active]:bg-primary/15 data-[status=active]:text-primary data-[status=active]:font-semibold data-[status=active]:ring-1 data-[status=active]:ring-primary/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background";

export function MainNavigation() {
  const platformLinks = useSiteLinks();
  const { isVisible: v, orderOf: o } = useSectionVisibility();
  const isAdmin = useAdminIdentity().isAdmin;
  const mentorshipToolsPreview = useMentorshipPreview();
  return (
    <nav aria-label="Navegação principal" className="hidden items-center gap-1 2xl:gap-3 xl:flex">
      {v("loja") && (
        <Link
          to="/loja"
          search={{ categoria: "", q: "", ordem: "vendas", estoque: false, pagina: 1 }}
          style={{ order: o("loja") }}
          className={primaryClass}
        >
          Loja
        </Link>
      )}
      <Link to="/bms-com-gastos" style={{ order: o("bms-com-gastos") }} className={primaryClass}>
        BMS com Gastos
      </Link>
      {v("mais-vendidos") && (
        <Link to="/mais-vendidos" style={{ order: o("mais-vendidos") }} className={primaryClass}>
          Mais vendidos
        </Link>
      )}
      {(v("email-temporario") || isAdmin) && (
        <Link
          to="/email-temporario"
          style={{ order: o("email-temporario") }}
          className={primaryClass}
        >
          E-mail Temporário
        </Link>
      )}
      {v("proxy") && (
        <Link
          to="/proxy"
          search={{ plano: "" }}
          activeOptions={{ includeSearch: false }}
          style={{ order: o("proxy") }}
          className={primaryClass}
        >
          Proxy
        </Link>
      )}
      {v("parcerias") && (
        <Link to="/parcerias" style={{ order: o("parcerias") }} className={primaryClass}>
          Parcerias
        </Link>
      )}
      {(v("mentorias") || mentorshipToolsPreview) && (
        <Link to="/mentorias" style={{ order: o("mentorias") }} className={primaryClass}>
          Mentorias
        </Link>
      )}
      {(v("ferramentas") || mentorshipToolsPreview) && (
        <div style={{ order: o("ferramentas") }}>
          <ToolsDialog />
        </div>
      )}
      <div style={{ order: 9999 }}>
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button variant="ghost" className="gap-1 px-2 text-muted-foreground">
              Mais <ChevronDown className="size-4" />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="center" className="flex w-56 flex-col">
            {v("sms") && (
              <DropdownMenuItem asChild style={{ order: o("sms") }}>
                <Link to="/sms">SMS</Link>
              </DropdownMenuItem>
            )}
            {v("conteudos-gratuitos") && (
              <DropdownMenuItem asChild style={{ order: o("conteudos-gratuitos") }}>
                <Link to="/conteudos-gratuitos">Conteúdos Gratuitos</Link>
              </DropdownMenuItem>
            )}
            {v("venda-conosco") && (
              <DropdownMenuItem asChild style={{ order: o("venda-conosco") }}>
                <Link to="/venda-conosco">Venda conosco</Link>
              </DropdownMenuItem>
            )}
            {platformLinks.youtube && v("link.youtube") && (
              <div className="flex flex-col" style={{ order: 99999 }}>
                <DropdownMenuSeparator />
                <DropdownMenuItem asChild>
                  <a href={platformLinks.youtube} target="_blank" rel="noreferrer">
                    <Youtube />
                    Canal no YouTube
                    <ExternalLink className="ml-auto" />
                  </a>
                </DropdownMenuItem>
              </div>
            )}
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
    </nav>
  );
}
