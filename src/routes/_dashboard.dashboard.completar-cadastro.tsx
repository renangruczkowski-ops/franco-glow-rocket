import { useEffect, useState, type FormEvent } from "react";
import { useCustomerPortal } from "@/lib/use-customer-portal";
import { useAdminIdentity } from "@/lib/use-admin-identity";
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useQueryClient } from "@tanstack/react-query";
import { FileCheck2, LoaderCircle } from "lucide-react";
import { toast } from "sonner";
import { DashboardPageHeader } from "@/components/dashboard-shell";
import { Button } from "@/components/ui/button";
import { PhoneConfirmation } from "@/components/phone-confirmation";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { normalizeSignupPhone } from "@/lib/signup-security";
import { completeCustomerProfile } from "@/lib/dashboard.functions";
export const Route = createFileRoute("/_dashboard/dashboard/completar-cadastro")({
  head: () => ({
    meta: [
      { title: "Complete seu cadastro | Franco Contingência" },
      { name: "description", content: "Complete os dados obrigatórios da sua conta." },
      { property: "og:title", content: "Complete seu cadastro | Franco Contingência" },
      { property: "og:description", content: "Complete os dados obrigatórios da sua conta." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: CompleteProfile,
});
function CompleteProfile() {
  const save = useServerFn(completeCustomerProfile);
  const { data: portal } = useCustomerPortal(true);
  const identity = useAdminIdentity();
  const qaAccount = Boolean(portal?.profile?.is_qa_account);
  const qc = useQueryClient();
  const navigate = useNavigate();
  const [phone, setPhone] = useState("");
  useEffect(() => {
    const stored = portal?.profile?.phone;
    if (stored) setPhone((p) => p || stored);
  }, [portal?.profile?.phone]);
  const [loading, setLoading] = useState(false);
  // Contas QA e equipe administrativa (papel confirmado no servidor) nao precisam completar CPF/celular.
  useEffect(() => {
    if (qaAccount || identity.isAdmin) void navigate({ to: "/dashboard", replace: true });
  }, [qaAccount, identity.isAdmin, navigate]);
  async function submit(event: FormEvent) {
    event.preventDefault();
    const normalized = normalizeSignupPhone(phone);
    if (!normalized) {
      toast.error("Informe um celular válido.");
      return;
    }
    setLoading(true);
    try {
      await save({ data: { phone: normalized } });
      await qc.invalidateQueries({ queryKey: ["customer-portal"] });
      await navigate({ to: "/dashboard", replace: true });
      toast.success("Cadastro concluído.");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Não foi possível salvar.");
    } finally {
      setLoading(false);
    }
  }
  return (
    <>
      <DashboardPageHeader
        title="Complete seu cadastro"
        description="Precisamos destes dados antes de liberar sua área do cliente."
      />
      <div className="max-w-xl mb-4">
        <PhoneConfirmation />
      </div>
      <form
        onSubmit={submit}
        className="max-w-xl rounded-lg border border-border bg-surface p-6 sm:p-8"
      >
        <FileCheck2 className="size-7 text-brand-light" />
        <div className="mt-6 space-y-5">
          <div className="space-y-2">
            <Label htmlFor="complete-phone">Celular</Label>
            <Input
              id="complete-phone"
              type="tel"
              value={phone}
              onChange={(event) => setPhone(event.target.value)}
              minLength={8}
              maxLength={24}
              placeholder="(11) 99999-9999"
              required
            />
          </div>
        </div>
        <Button type="submit" className="mt-6" disabled={loading}>
          {loading && <LoaderCircle className="animate-spin" />}Salvar e continuar
        </Button>
      </form>
    </>
  );
}
