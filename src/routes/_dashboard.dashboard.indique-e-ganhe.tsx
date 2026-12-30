import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { Copy, Users } from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { DashboardEmpty } from "@/components/dashboard-empty";
import { DashboardPageHeader } from "@/components/dashboard-shell";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { useCustomerPortal } from "@/lib/use-customer-portal";

export const Route = createFileRoute("/_dashboard/dashboard/indique-e-ganhe")({
  head: () => ({
    meta: [
      { title: "Indique e Ganhe | Franco Contingência" },
      { name: "description", content: "Seu código de indicação e o status de cada convite." },
      { property: "og:title", content: "Indique e Ganhe | Franco Contingência" },
      {
        property: "og:description",
        content: "Compartilhe seu código e acompanhe suas indicações.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: ReferralPage,
});

function ReferralPage() {
  const { data, isLoading } = useCustomerPortal();
  const [copied, setCopied] = useState(false);
  if (isLoading || !data) return <Skeleton className="h-[60vh]" />;
  const code = data.profile?.referral_code ?? "";
  const enabled = data.settings["referral.enabled"] === true;
  const rewardText =
    typeof data.settings["referral.reward_text"] === "string"
      ? (data.settings["referral.reward_text"] as string)
      : "";
  const link = code
    ? `${typeof window !== "undefined" ? window.location.origin : ""}/cadastro?ref=${code}`
    : "";
  async function copy(value: string) {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(true);
      toast.success("Copiado.");
      setTimeout(() => setCopied(false), 2000);
    } catch {
      toast.error("Não foi possível copiar.");
    }
  }
  return (
    <>
      <DashboardPageHeader
        title="Indique e Ganhe"
        description="Convide novos clientes com seu código exclusivo e acompanhe cada indicação."
      />
      <section className="grid gap-3 lg:grid-cols-[1.3fr_.7fr]">
        <div className="rounded-lg border border-border bg-surface p-6">
          <Users className="size-5 text-brand-light" />
          <p className="mt-5 text-xs font-semibold uppercase text-muted-foreground">Seu código</p>
          <p className="mt-2 font-display text-3xl font-semibold tracking-widest">{code || "—"}</p>
          <div className="mt-5 flex flex-col gap-2 sm:flex-row">
            <Input readOnly value={link} aria-label="Link de indicação" />
            <Button onClick={() => void copy(link)} disabled={!code}>
              <Copy />
              {copied ? "Copiado" : "Copiar link"}
            </Button>
          </div>
          <p className="mt-4 text-sm text-muted-foreground">
            {enabled ? rewardText : rewardText || "O programa de indicações ainda não está ativo."}
          </p>
        </div>
        <div className="grid gap-3">
          <div className="rounded-lg border border-border bg-surface p-5">
            <p className="text-xs uppercase text-muted-foreground">Indicações</p>
            <p className="mt-3 text-2xl font-semibold">{data.metrics.referralsTotal}</p>
          </div>
          <div className="rounded-lg border border-border bg-surface p-5">
            <p className="text-xs uppercase text-muted-foreground">Qualificadas</p>
            <p className="mt-3 text-2xl font-semibold">{data.metrics.referralsQualified}</p>
          </div>
        </div>
      </section>
      <section className="mt-6">
        <h2 className="mb-4 font-display text-xl font-semibold">Minhas indicações</h2>
        {data.referrals.length === 0 ? (
          <DashboardEmpty
            title="Nenhuma indicação ainda"
            description="Compartilhe seu link. Cada cadastro feito por ele aparecerá aqui."
          />
        ) : (
          <div className="rounded-lg border border-border bg-surface">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Data</TableHead>
                  <TableHead>Código</TableHead>
                  <TableHead>Status</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {data.referrals.map((item) => (
                  <TableRow key={item.id}>
                    <TableCell>{new Date(item.created_at).toLocaleDateString("pt-BR")}</TableCell>
                    <TableCell>{item.code}</TableCell>
                    <TableCell>
                      <Badge variant="outline">{item.status}</Badge>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        )}
      </section>
    </>
  );
}
