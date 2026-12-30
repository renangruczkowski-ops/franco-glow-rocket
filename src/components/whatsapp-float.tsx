import { ArrowUpRight, Headphones } from "lucide-react";
import { WhatsappIcon } from "@/components/whatsapp-icon";
import { useLocation } from "@tanstack/react-router";
import { useSiteSettings } from "@/lib/site-config";
import { useAuth } from "@/lib/auth-context";
import { useViewAsUserId } from "@/lib/view-mode";
import { whatsappAudience, whatsappContactHref } from "@/lib/contact-tools";
import { useMentorshipPreview } from "@/lib/use-mentorship-preview";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";

/**
 * Botão de atendimento. No celular vira um ícone redondo no canto inferior direito
 * (os botões principais das páginas ficam alinhados à esquerda); no desktop mantém o rótulo.
 */
export function WhatsappFloat() {
  const settings = useSiteSettings();
  const { user, loading } = useAuth();
  const { pathname } = useLocation();
  const viewAs = useViewAsUserId();
  const allowed = useMentorshipPreview();
  const audience = whatsappAudience(pathname, !loading && Boolean(user));
  if (!allowed || !audience || viewAs) return null;
  // Número oficial de contato; o Admin pode trocar por chave própria em Configurações.
  const href = whatsappContactHref(audience, settings);
  const label = `Falar com o ${audience}`;
  return (
    <div className="whatsapp-contact fixed bottom-4 right-4 z-40">
      <Popover key={audience}>
        <PopoverTrigger asChild>
          <Button
            variant="outline"
            aria-label={`Abrir WhatsApp de ${audience}`}
            className="whatsapp-launcher h-14 gap-3 rounded-full border-platform-whatsapp/40 px-4 sm:px-5"
          >
            <WhatsappIcon className="size-7 shrink-0" />
            <span className="hidden text-sm font-bold sm:inline">
              {audience === "suporte" ? "Suporte" : "Atendimento"}
            </span>
          </Button>
        </PopoverTrigger>
        <PopoverContent
          side="top"
          sideOffset={12}
          align="end"
          className="feature-dialog w-[min(22rem,calc(100vw-2rem))] overflow-hidden rounded-lg p-0"
        >
          <div className="flex items-center gap-4 border-b border-platform-whatsapp/20 bg-platform-whatsapp/10 p-5">
            <span className="flex size-12 shrink-0 items-center justify-center rounded-full bg-platform-whatsapp/15 text-platform-whatsapp">
              <WhatsappIcon className="size-8" />
            </span>
            <div>
              <p className="text-xs font-medium text-muted-foreground">WhatsApp Franco</p>
              <h2 className="mt-1 flex items-center gap-2 text-xl font-bold">
                {audience === "suporte" ? (
                  <>
                    <Headphones className="size-5" />
                    Suporte
                  </>
                ) : (
                  "Atendimento"
                )}
              </h2>
            </div>
          </div>
          <div className="p-5">
            {href ? (
              <Button asChild className="whatsapp-action h-12 w-full justify-between rounded-lg">
                <a href={href} target="_blank" rel="noopener noreferrer">
                  <span className="flex items-center gap-2">
                    <WhatsappIcon className="size-5" />
                    {label}
                  </span>
                  <ArrowUpRight className="size-5" />
                </a>
              </Button>
            ) : (
              <>
                <Button disabled className="h-12 w-full rounded-lg">
                  <WhatsappIcon className="size-5" />
                  {label}
                </Button>
                <p className="mt-3 text-xs leading-5 text-muted-foreground">
                  Canal de atendimento em configuração.
                </p>
              </>
            )}
          </div>
        </PopoverContent>
      </Popover>
    </div>
  );
}
