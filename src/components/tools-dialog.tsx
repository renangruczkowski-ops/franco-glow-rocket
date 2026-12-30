import { ExternalLink, Puzzle } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { useSiteSettings } from "@/lib/site-config";
import { extensionLinks } from "@/lib/contact-tools";

export function ToolsList() {
  const links = extensionLinks(useSiteSettings());
  return links.length ? (
    <div className="mt-2 grid max-h-[55vh] gap-3 overflow-y-auto">
      {links.map((link) => (
        <Button
          key={link.url}
          asChild
          variant="outline"
          className="tool-option h-auto min-h-20 justify-between gap-3 rounded-lg p-4"
        >
          <a href={link.url} target="_blank" rel="noopener noreferrer">
            <span className="flex min-w-0 items-center gap-4">
              <span className="flex size-11 shrink-0 items-center justify-center rounded-lg bg-accent text-accent-foreground">
                <Puzzle className="size-6" />
              </span>
              <span className="min-w-0 whitespace-normal break-words text-left text-base font-semibold">
                {link.name}
              </span>
            </span>
            <ExternalLink className="size-5 shrink-0 text-brand-light" />
          </a>
        </Button>
      ))}
    </div>
  ) : (
    <div
      role="status"
      className="flex flex-col items-center gap-4 rounded-lg border border-dashed border-border bg-background-secondary px-6 py-10 text-center"
    >
      <Puzzle className="size-10 text-muted-foreground" />
      <p className="text-sm text-muted-foreground">Nenhuma extensão disponível no momento.</p>
    </div>
  );
}

export function ToolsDialog({ mobile = false }: { mobile?: boolean }) {
  return (
    <Dialog>
      <DialogTrigger asChild>
        <Button
          variant="ghost"
          className={
            mobile
              ? "h-auto w-full justify-start rounded-lg px-4 py-3 font-medium"
              : "gap-1.5 px-0 text-sm text-muted-foreground hover:text-brand-light"
          }
        >
          <Puzzle className="size-4" />
          Ferramentas
        </Button>
      </DialogTrigger>
      <DialogContent className="feature-dialog max-w-lg rounded-lg p-6 sm:p-8">
        <DialogHeader className="mb-3 border-b border-border pb-6 text-left">
          <span className="mb-4 flex size-12 items-center justify-center rounded-lg bg-accent text-accent-foreground">
            <Puzzle className="size-6" />
          </span>
          <DialogTitle className="text-2xl font-bold">Ferramentas</DialogTitle>
          <DialogDescription className="mt-2">Extensões</DialogDescription>
        </DialogHeader>
        <ToolsList />
      </DialogContent>
    </Dialog>
  );
}
