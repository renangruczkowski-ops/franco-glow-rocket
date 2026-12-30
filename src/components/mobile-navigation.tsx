import { Link } from "@tanstack/react-router";
import { ExternalLink, LogIn, Menu, UserPlus, Youtube } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Sheet,
  SheetClose,
  SheetContent,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from "@/components/ui/sheet";
import { useSiteLinks } from "@/lib/site-config";
import { useAuth } from "@/lib/auth-context";
import { useSectionVisibility, type SectionKey } from "@/lib/section-visibility";
import { useAdminIdentity } from "@/lib/use-admin-identity";
import { ToolsDialog } from "@/components/tools-dialog";
import { useMentorshipPreview } from "@/lib/use-mentorship-preview";

const futureLinks = [
  { to: "/sms", label: "SMS" },
  { to: "/email-temporario", label: "E-mail Temporário" },
  { to: "/conteudos-gratuitos", label: "Conteúdos Gratuitos" },
  { to: "/parcerias", label: "Parcerias" },
  { to: "/venda-conosco", label: "Venda conosco" },
] as const;

export function MobileNavigation() {
  const { user } = useAuth();
  const platformLinks = useSiteLinks();
  const { isVisible: v, orderOf: o } = useSectionVisibility();
  const isAdmin = useAdminIdentity().isAdmin;
  const mentorshipToolsPreview = useMentorshipPreview();
  return (
    <Sheet>
      <SheetTrigger asChild>
        <Button variant="ghost" size="icon" aria-label="Abrir menu">
          <Menu />
        </Button>
      </SheetTrigger>
      <SheetContent side="left" className="w-[min(86vw,22rem)]">
        <SheetHeader>
          <SheetTitle>Menu</SheetTitle>
        </SheetHeader>
        <nav aria-label="Navegação móvel" className="mt-8 flex flex-col gap-2">
          {v("loja") && (
            <SheetClose asChild style={{ order: o("loja") }}>
              <Link
                to="/loja"
                search={{ categoria: "", q: "", ordem: "vendas", estoque: false, pagina: 1 }}
                className="rounded-lg px-4 py-3 font-medium hover:bg-accent data-[status=active]:bg-primary/15 data-[status=active]:text-primary data-[status=active]:font-semibold"
              >
                Loja
              </Link>
            </SheetClose>
          )}
          <SheetClose asChild style={{ order: o("bms-com-gastos") }}>
            <Link
              to="/bms-com-gastos"
              className="rounded-lg px-4 py-3 font-medium hover:bg-accent data-[status=active]:bg-primary/15 data-[status=active]:text-primary data-[status=active]:font-semibold"
            >
              BMS com Gastos
            </Link>
          </SheetClose>
          {v("mais-vendidos") && (
            <SheetClose asChild style={{ order: o("mais-vendidos") }}>
              <Link
                to="/mais-vendidos"
                className="rounded-lg px-4 py-3 font-medium hover:bg-accent data-[status=active]:bg-primary/15 data-[status=active]:text-primary data-[status=active]:font-semibold"
              >
                Mais vendidos
              </Link>
            </SheetClose>
          )}
          {v("proxy") && (
            <SheetClose asChild style={{ order: o("proxy") }}>
              <Link
                to="/proxy"
                search={{ plano: "" }}
                className="rounded-lg px-4 py-3 font-medium hover:bg-accent data-[status=active]:bg-primary/15 data-[status=active]:text-primary data-[status=active]:font-semibold"
              >
                Proxy
              </Link>
            </SheetClose>
          )}
          {(v("mentorias") || mentorshipToolsPreview) && (
            <SheetClose asChild style={{ order: o("mentorias") }}>
              <Link
                to="/mentorias"
                className="rounded-lg px-4 py-3 font-medium hover:bg-accent data-[status=active]:bg-primary/15 data-[status=active]:text-primary data-[status=active]:font-semibold"
              >
                Mentorias
              </Link>
            </SheetClose>
          )}
          {(v("ferramentas") || mentorshipToolsPreview) && (
            <div style={{ order: o("ferramentas") }}>
              <ToolsDialog mobile />
            </div>
          )}
          {futureLinks
            .filter(
              (item) =>
                v(item.to.slice(1) as SectionKey) || (isAdmin && item.to === "/email-temporario"),
            )
            .map((item) => (
              <SheetClose
                asChild
                key={item.to}
                style={{ order: o(item.to.slice(1) as SectionKey) }}
              >
                <Link
                  to={item.to}
                  className="rounded-lg px-4 py-3 font-medium hover:bg-accent data-[status=active]:bg-primary/15 data-[status=active]:text-primary data-[status=active]:font-semibold"
                >
                  {item.label}
                </Link>
              </SheetClose>
            ))}
          {platformLinks.youtube && v("link.youtube") && (
            <SheetClose asChild style={{ order: 99999 }}>
              <a
                href={platformLinks.youtube}
                target="_blank"
                rel="noreferrer"
                className="flex items-center gap-2 rounded-lg px-4 py-3 font-medium hover:bg-accent"
              >
                <Youtube className="size-4" />
                YouTube
                <ExternalLink className="ml-auto size-4" />
              </a>
            </SheetClose>
          )}
          {!user && (
            <div style={{ order: 100000 }} className="mt-4 grid gap-2 border-t border-border pt-4">
              <SheetClose asChild>
                <Link
                  to="/login"
                  className="flex items-center gap-2 rounded-lg px-4 py-3 font-medium hover:bg-accent"
                >
                  <LogIn className="size-4" />
                  Entrar
                </Link>
              </SheetClose>
              <SheetClose asChild>
                <Link
                  to="/cadastro"
                  className="flex items-center gap-2 rounded-lg bg-primary px-4 py-3 font-medium text-primary-foreground"
                >
                  <UserPlus className="size-4" />
                  Criar conta
                </Link>
              </SheetClose>
            </div>
          )}
        </nav>
      </SheetContent>
    </Sheet>
  );
}
