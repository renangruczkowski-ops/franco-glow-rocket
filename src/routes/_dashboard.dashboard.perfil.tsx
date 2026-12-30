import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useState, type FormEvent } from "react";
import { useServerFn } from "@tanstack/react-start";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { DashboardPageHeader } from "@/components/dashboard-shell";
import { updateCustomerProfile } from "@/lib/dashboard.functions";
import { useCustomerPortal } from "@/lib/use-customer-portal";
export const Route = createFileRoute("/_dashboard/dashboard/perfil")({
  head: () => ({
    meta: [
      { title: "Meu perfil | Franco Contingência" },
      { name: "description", content: "Dados da sua conta Franco." },
      { property: "og:title", content: "Meu perfil | Franco Contingência" },
      { property: "og:description", content: "Gerencie os dados permitidos da sua conta." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: ProfilePage,
});
function ProfilePage() {
  const { data, isLoading } = useCustomerPortal();
  const save = useServerFn(updateCustomerProfile);
  const qc = useQueryClient();
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  useEffect(() => {
    if (data?.profile) {
      setName(data.profile.display_name ?? data.profile.username);
      setPhone(data.profile.phone);
    }
  }, [data]);
  async function submit(e: FormEvent) {
    e.preventDefault();
    try {
      await save({ data: { displayName: name, phone } });
      await qc.invalidateQueries({ queryKey: ["customer-portal"] });
      toast.success("Perfil atualizado.");
    } catch {
      toast.error("Não foi possível atualizar o perfil.");
    }
  }
  if (isLoading || !data) return <Skeleton className="h-[55vh]" />;
  const initials = (name || data.profile?.username || "FC").slice(0, 2).toUpperCase();
  return (
    <>
      <DashboardPageHeader title="Meu perfil" description="Edite somente seus dados permitidos." />
      <form onSubmit={submit} className="max-w-2xl rounded-lg border border-border bg-surface p-6">
        <div className="mb-7 flex items-center gap-4">
          <Avatar className="size-16">
            <AvatarImage src={data.profile?.avatar_url ?? undefined} />
            <AvatarFallback>{initials}</AvatarFallback>
          </Avatar>
          <div>
            <p className="font-semibold">{name || data.profile?.username}</p>
            <p className="text-sm text-muted-foreground">{data.profile?.email}</p>
          </div>
        </div>
        <div className="grid gap-5 sm:grid-cols-2">
          <div className="space-y-2">
            <Label htmlFor="display-name">Nome</Label>
            <Input
              id="display-name"
              value={name}
              onChange={(e) => setName(e.target.value)}
              minLength={2}
              maxLength={80}
              required
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="profile-phone">Telefone</Label>
            <Input
              id="profile-phone"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              minLength={8}
              maxLength={24}
              required
            />
          </div>
          <div className="space-y-2 sm:col-span-2">
            <Label htmlFor="profile-email">E-mail</Label>
            <Input id="profile-email" value={data.profile?.email ?? ""} disabled />
            <p className="text-xs text-muted-foreground">
              Alterações de e-mail exigirão confirmação de segurança.
            </p>
          </div>
        </div>
        <Button type="submit" className="mt-6">
          Salvar alterações
        </Button>
      </form>
    </>
  );
}
