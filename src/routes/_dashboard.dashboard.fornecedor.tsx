import { useEffect, useState, type FormEvent } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useQueryClient } from "@tanstack/react-query";
import { Building2, Clock3, LoaderCircle, ShieldCheck } from "lucide-react";
import { toast } from "sonner";
import { DashboardPageHeader } from "@/components/dashboard-shell";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { formatCnpj, isValidCnpj } from "@/lib/br-documents";
import { submitSupplierApplication } from "@/lib/dashboard.functions";
import { useCustomerPortal } from "@/lib/use-customer-portal";
export const Route = createFileRoute("/_dashboard/dashboard/fornecedor")({
  head: () => ({
    meta: [
      { title: "Sou fornecedor | Franco Contingência" },
      { name: "description", content: "Solicitação para fornecedores Franco." },
      { property: "og:title", content: "Sou fornecedor | Franco Contingência" },
      { property: "og:description", content: "Envie os dados da sua empresa para análise." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: SupplierPage,
});
function SupplierPage() {
  const { data, isLoading } = useCustomerPortal();
  const submit = useServerFn(submitSupplierApplication);
  const qc = useQueryClient();
  const [cnpj, setCnpj] = useState("");
  const [legalName, setLegalName] = useState("");
  const [saving, setSaving] = useState(false);
  useEffect(() => {
    if (data?.supplierApplication) {
      setCnpj(formatCnpj(data.supplierApplication.cnpj));
      setLegalName(data.supplierApplication.legal_name);
    }
  }, [data]);
  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    if (!isValidCnpj(cnpj)) {
      toast.error("Informe um CNPJ válido.");
      return;
    }
    setSaving(true);
    try {
      await submit({ data: { cnpj, legalName } });
      await qc.invalidateQueries({ queryKey: ["customer-portal"] });
      toast.success("Solicitação enviada para análise.");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Não foi possível enviar.");
    } finally {
      setSaving(false);
    }
  }
  if (isLoading || !data) return <Skeleton className="h-[60vh]" />;
  const application = data.supplierApplication;
  if (application)
    return (
      <>
        <DashboardPageHeader
          title="Sou fornecedor"
          description="Acompanhe a análise da sua empresa."
        />
        <section className="max-w-3xl rounded-lg border border-border bg-surface p-7">
          <div className="flex items-start gap-4">
            <div className="flex size-11 items-center justify-center rounded-lg bg-accent text-brand-light">
              <Clock3 />
            </div>
            <div>
              <p className="text-xs font-semibold uppercase text-brand-light">Em análise</p>
              <h2 className="mt-2 font-display text-2xl font-semibold">{application.legal_name}</h2>
              <p className="mt-2 text-sm text-muted-foreground">
                CNPJ {formatCnpj(application.cnpj)}
              </p>
            </div>
          </div>
          <div className="mt-7 border-t border-border pt-6 text-sm leading-6 text-muted-foreground">
            <p>
              A equipe Franco verificará os dados antes de liberar qualquer condição de fornecedor.
            </p>
            <p className="mt-2">Descontos e cupons exclusivos ainda não estão ativos.</p>
          </div>
        </section>
      </>
    );
  return (
    <>
      <DashboardPageHeader
        title="Sou fornecedor"
        description="Envie os dados da empresa para análise da Franco."
      />
      <form
        onSubmit={handleSubmit}
        className="max-w-3xl rounded-lg border border-border bg-surface p-6 sm:p-8"
      >
        <div className="mb-7 flex items-start gap-4">
          <Building2 className="mt-1 size-6 text-brand-light" />
          <div>
            <h2 className="font-display text-xl font-semibold">Solicitação empresarial</h2>
            <p className="mt-1 text-sm text-muted-foreground">
              O envio não garante aprovação automática.
            </p>
          </div>
        </div>
        <div className="grid gap-5 sm:grid-cols-2">
          <div className="space-y-2">
            <Label htmlFor="supplier-cnpj">CNPJ</Label>
            <Input
              id="supplier-cnpj"
              inputMode="numeric"
              value={cnpj}
              onChange={(event) => setCnpj(formatCnpj(event.target.value))}
              placeholder="00.000.000/0000-00"
              required
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="supplier-name">Razão social</Label>
            <Input
              id="supplier-name"
              value={legalName}
              onChange={(event) => setLegalName(event.target.value)}
              minLength={2}
              maxLength={160}
              required
            />
          </div>
        </div>
        <div className="mt-6 flex items-center gap-2 text-xs text-muted-foreground">
          <ShieldCheck className="size-4" />
          Dados usados somente na análise de fornecedor.
        </div>
        <Button type="submit" className="mt-6" disabled={saving}>
          {saving && <LoaderCircle className="animate-spin" />}Enviar para análise
        </Button>
      </form>
    </>
  );
}
