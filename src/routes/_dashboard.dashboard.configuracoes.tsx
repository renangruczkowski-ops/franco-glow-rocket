import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Skeleton } from "@/components/ui/skeleton";
import { DashboardPageHeader } from "@/components/dashboard-shell";
import { ThemeToggleCard } from "@/components/theme-toggle-card";
import { updateCustomerPreferences } from "@/lib/dashboard.functions";
import { useCustomerPortal } from "@/lib/use-customer-portal";

const fields = [
  {
    key: "emailOrders",
    label: "E-mails sobre meus pedidos",
    description: "Confirmações de pagamento, processamento e entrega.",
  },
  {
    key: "productAlerts",
    label: "Avisos de disponibilidade",
    description: "Receber aviso quando um ativo salvo voltar ao estoque.",
  },
  {
    key: "emailMarketing",
    label: "Novidades e promoções por e-mail",
    description: "Ofertas, lançamentos e campanhas da Franco.",
  },
  {
    key: "whatsappUpdates",
    label: "Avisos por WhatsApp",
    description: "Mensagens operacionais no número cadastrado.",
  },
] as const;

type PrefKey = (typeof fields)[number]["key"];

export const Route = createFileRoute("/_dashboard/dashboard/configuracoes")({
  head: () => ({
    meta: [
      { title: "Configurações | Franco Contingência" },
      { name: "description", content: "Preferências de notificação e aparência da sua conta." },
      { property: "og:title", content: "Configurações | Franco Contingência" },
      { property: "og:description", content: "Preferências da sua experiência Franco." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: SettingsPage,
});

function SettingsPage() {
  const { data, isLoading } = useCustomerPortal();
  const save = useServerFn(updateCustomerPreferences);
  const queryClient = useQueryClient();
  const [values, setValues] = useState<Record<PrefKey, boolean>>({
    emailOrders: true,
    productAlerts: true,
    emailMarketing: false,
    whatsappUpdates: false,
  });
  const [saving, setSaving] = useState(false);
  useEffect(() => {
    const prefs = data?.preferences;
    if (prefs)
      setValues({
        emailOrders: prefs.email_orders,
        productAlerts: prefs.product_alerts,
        emailMarketing: prefs.email_marketing,
        whatsappUpdates: prefs.whatsapp_updates,
      });
  }, [data]);
  if (isLoading || !data) return <Skeleton className="h-[55vh]" />;
  async function submit() {
    setSaving(true);
    try {
      await save({ data: values });
      await queryClient.invalidateQueries({ queryKey: ["customer-portal"] });
      toast.success("Preferências salvas.");
    } catch {
      toast.error("Não foi possível salvar as preferências.");
    } finally {
      setSaving(false);
    }
  }
  return (
    <>
      <DashboardPageHeader
        title="Configurações"
        description="Ajuste as notificações e a aparência da sua conta."
      />
      <div className="grid gap-6 lg:grid-cols-2">
        <section className="rounded-lg border border-border bg-surface p-6">
          <h2 className="font-display text-xl font-semibold">Notificações</h2>
          <div className="mt-5 space-y-5">
            {fields.map((field) => (
              <div key={field.key} className="flex items-start justify-between gap-4">
                <div>
                  <Label htmlFor={field.key} className="font-medium">
                    {field.label}
                  </Label>
                  <p className="mt-1 text-sm text-muted-foreground">{field.description}</p>
                </div>
                <Switch
                  id={field.key}
                  checked={values[field.key]}
                  onCheckedChange={(checked) =>
                    setValues((current) => ({ ...current, [field.key]: checked }))
                  }
                />
              </div>
            ))}
          </div>
          <Button className="mt-6" onClick={() => void submit()} disabled={saving}>
            {saving ? "Salvando..." : "Salvar preferências"}
          </Button>
        </section>
        <ThemeToggleCard />
      </div>
    </>
  );
}
