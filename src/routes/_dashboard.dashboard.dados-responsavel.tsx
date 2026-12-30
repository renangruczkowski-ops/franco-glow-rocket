import { useEffect, useState, type FormEvent } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { LoaderCircle, ShieldCheck } from "lucide-react";
import { toast } from "sonner";
import { DashboardPageHeader } from "@/components/dashboard-shell";
import { Button } from "@/components/ui/button";
import { PhoneConfirmation } from "@/components/phone-confirmation";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { formatCnpj, formatCpf, isValidCnpj, isValidCpf } from "@/lib/br-documents";
import { getMyIdentity, saveMyIdentity } from "@/lib/identity.functions";
import { safeReturnPath } from "@/lib/identity-redirect";

export const Route = createFileRoute("/_dashboard/dashboard/dados-responsavel")({
  validateSearch: (s: Record<string, unknown>) => ({
    voltar: typeof s["voltar"] === "string" ? (s["voltar"] as string) : undefined,
  }),
  head: () => ({
    meta: [
      { title: "Dados do responsável | Franco Contingência" },
      {
        name: "description",
        content: "Confirme os dados do responsável pela conta antes de compras e recargas.",
      },
      { property: "og:title", content: "Dados do responsável | Franco Contingência" },
      {
        property: "og:description",
        content: "Confirme os dados do responsável pela conta antes de compras e recargas.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: ResponsiblePage,
});

function ResponsiblePage() {
  const { voltar } = Route.useSearch();
  const fetchIdentity = useServerFn(getMyIdentity);
  const save = useServerFn(saveMyIdentity);
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ["my-identity"], queryFn: () => fetchIdentity(), staleTime: 0 });
  const st = q.data;
  const [type, setType] = useState<"pf" | "pj">("pf");
  const [cpf, setCpf] = useState("");
  const [company, setCompany] = useState("");
  const [cnpj, setCnpj] = useState("");
  const [repName, setRepName] = useState("");
  const [repCpf, setRepCpf] = useState("");
  const [declared, setDeclared] = useState(false);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (st) {
      setType(st.personType);
      setRepName(st.repName ?? "");
    }
  }, [st]);
  const lockedPj = st?.personType === "pj";
  const pfDone = st?.personType === "pf" && Boolean(st.cpfMasked);

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (type === "pf" && !isValidCpf(cpf)) return void toast.error("Informe um CPF válido.");
    if (type === "pj") {
      if (!st?.hasCnpj && !isValidCnpj(cnpj)) return void toast.error("Informe um CNPJ válido.");
      if (!isValidCpf(repCpf)) return void toast.error("Informe um CPF do representante válido.");
      if (!declared) return void toast.error("Confirme a declaração de representação.");
    }
    setBusy(true);
    try {
      const res = await save({
        data:
          type === "pf"
            ? { personType: "pf", cpf }
            : {
                personType: "pj",
                repName: repName.trim(),
                repCpf,
                declaration: declared,
                ...(st?.hasCnpj ? {} : { cnpj, companyName: company.trim() }),
              },
      });
      qc.setQueryData(["my-identity"], res);
      setRepCpf("");
      setDeclared(false);
      if (res.status === "data_validated") {
        toast.success("Dados informados e validados.");
        if (voltar) window.location.assign(safeReturnPath(voltar));
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Não foi possível salvar.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <DashboardPageHeader
        title="Dados do responsável"
        description="Exigidos antes da primeira compra ou adição de saldo real."
      />
      <div className="max-w-xl space-y-4">
        <PhoneConfirmation />
        <div className="rounded-lg border border-border bg-surface p-5 text-sm">
          <div className="flex items-center gap-2">
            <ShieldCheck className="size-5 text-brand-light" />
            <span className="font-medium">Situação:</span>
            {q.isPending ? (
              <span className="text-muted-foreground">Carregando…</span>
            ) : st?.status === "data_validated" ? (
              <Badge variant="secondary">Dados informados e validados</Badge>
            ) : (
              <Badge variant="outline">Pendente</Badge>
            )}
          </div>
          <p className="mt-2 text-muted-foreground">
            Conferimos o formato e os dígitos do documento. Isso não é uma verificação de
            identidade.
          </p>
          {st && (
            <ul className="mt-3 space-y-1 text-muted-foreground">
              {st.personType === "pf" ? (
                <li>CPF: {st.cpfMasked ?? "Não informado"}</li>
              ) : (
                <>
                  <li>Razão social: {st.companyName ?? "Não informado"}</li>
                  <li>CNPJ: {st.cnpjMasked ?? "Não informado"}</li>
                  <li>
                    Representante: {st.repName ?? "Não informado"}{" "}
                    {st.repCpfMasked ? `(${st.repCpfMasked})` : ""}
                  </li>
                </>
              )}
            </ul>
          )}
        </div>
        {st && !pfDone && (
          <form
            onSubmit={submit}
            className="space-y-5 rounded-lg border border-border bg-surface p-6"
          >
            {!lockedPj && (
              <fieldset className="space-y-2">
                <legend className="text-sm font-medium">Tipo de conta</legend>
                <div className="grid grid-cols-2 gap-2" role="radiogroup">
                  {(
                    [
                      ["pf", "Pessoa física"],
                      ["pj", "Pessoa jurídica"],
                    ] as const
                  ).map(([v, l]) => (
                    <button
                      key={v}
                      type="button"
                      role="radio"
                      aria-checked={type === v}
                      onClick={() => setType(v)}
                      className={`h-10 rounded-md border text-sm font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${type === v ? "border-primary bg-primary/10" : "border-border text-muted-foreground"}`}
                    >
                      {l}
                    </button>
                  ))}
                </div>
              </fieldset>
            )}
            {type === "pf" ? (
              <div className="space-y-2">
                <Label htmlFor="r-cpf">CPF</Label>
                <Input
                  id="r-cpf"
                  inputMode="numeric"
                  value={cpf}
                  onChange={(e) => setCpf(formatCpf(e.target.value))}
                  placeholder="000.000.000-00"
                  required
                />
              </div>
            ) : (
              <>
                {!st.hasCnpj && (
                  <>
                    <div className="space-y-2">
                      <Label htmlFor="r-razao">Razão social</Label>
                      <Input
                        id="r-razao"
                        value={company}
                        onChange={(e) => setCompany(e.target.value)}
                        minLength={2}
                        maxLength={160}
                        required
                      />
                    </div>
                    <div className="space-y-2">
                      <Label htmlFor="r-cnpj">CNPJ</Label>
                      <Input
                        id="r-cnpj"
                        inputMode="numeric"
                        value={cnpj}
                        onChange={(e) => setCnpj(formatCnpj(e.target.value))}
                        placeholder="00.000.000/0000-00"
                        required
                      />
                    </div>
                  </>
                )}
                <div className="space-y-2">
                  <Label htmlFor="r-nome">Nome do representante</Label>
                  <Input
                    id="r-nome"
                    value={repName}
                    onChange={(e) => setRepName(e.target.value)}
                    minLength={3}
                    maxLength={120}
                    required
                  />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="r-cpfrep">CPF do representante</Label>
                  <Input
                    id="r-cpfrep"
                    inputMode="numeric"
                    value={repCpf}
                    onChange={(e) => setRepCpf(formatCpf(e.target.value))}
                    placeholder="000.000.000-00"
                    required
                  />
                </div>
                <label className="flex items-start gap-2 text-sm">
                  <input
                    type="checkbox"
                    className="mt-1"
                    checked={declared}
                    onChange={(e) => setDeclared(e.target.checked)}
                  />
                  <span>
                    Declaro que estou autorizado(a) a representar esta empresa nas compras feitas
                    por esta conta.
                  </span>
                </label>
                {st.status === "data_validated" && (
                  <p className="text-xs text-muted-foreground">
                    Alterar o representante substitui a confirmação anterior e fica registrado.
                  </p>
                )}
              </>
            )}
            <p className="text-xs text-muted-foreground">
              Finalidade: identificar o responsável pelas compras e recargas, emitir cobranças e
              prevenir fraudes. Os documentos ficam restritos e aparecem mascarados.
            </p>
            <Button type="submit" disabled={busy}>
              {busy && <LoaderCircle className="animate-spin" />}Salvar e continuar
            </Button>
          </form>
        )}
        {st?.status === "data_validated" && voltar && (
          <Button variant="outline" onClick={() => window.location.assign(safeReturnPath(voltar))}>
            Voltar para onde eu estava
          </Button>
        )}
      </div>
    </>
  );
}
