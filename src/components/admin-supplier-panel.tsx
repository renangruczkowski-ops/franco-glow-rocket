import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { Checkbox } from "@/components/ui/checkbox";
import { Textarea } from "@/components/ui/textarea";
import { SupplierBadge } from "@/components/supplier-badge";
import { QueryErrorState } from "@/components/query-state";
import { Skeleton } from "@/components/ui/skeleton";
import { isAccessDenied } from "@/lib/query-errors";
import {
  getSupplierProfile,
  getSupplierSettings,
  setCouponOwner,
  setCouponProductRules,
  setSupplierEligibleCategories,
  setSupplierProfile,
} from "@/lib/admin-supplier.functions";

/** Ficha do cliente: classificação Fornecedor (só Super Admin; servidor recusa os demais). */
export function SupplierProfilePanel({ userId }: { userId: string }) {
  const fetchFn = useServerFn(getSupplierProfile);
  const saveFn = useServerFn(setSupplierProfile);
  const qc = useQueryClient();
  const q = useQuery({
    queryKey: ["supplier-profile", userId],
    queryFn: () => fetchFn({ data: { userId } }),
    retry: false,
  });
  const [enabled, setEnabled] = useState(false);
  const [active, setActive] = useState(true);
  const [pct, setPct] = useState("0");
  const [note, setNote] = useState("");
  useEffect(() => {
    const p = q.data?.profile;
    setEnabled(Boolean(p));
    setActive(p?.active ?? true);
    setPct(String((p?.discount_basis_points ?? 0) / 100));
    setNote(p?.admin_note ?? "");
  }, [q.data]);
  const save = useMutation({
    mutationFn: () =>
      saveFn({
        data: {
          userId,
          enabled,
          active,
          discountPercent: Number(pct.replace(",", ".")) || 0,
          note,
        },
      }),
    onSuccess: () => {
      toast.success("Fornecedor salvo.");
      void qc.invalidateQueries({ queryKey: ["supplier-profile", userId] });
    },
    onError: (e: Error) => toast.error(e.message),
  });
  if (q.isError && isAccessDenied(q.error)) return null;
  if (q.isError)
    return (
      <QueryErrorState
        error={q.error}
        onRetry={() => void q.refetch()}
        retrying={q.isFetching}
        what="a classificação de fornecedor"
      />
    );
  if (q.isPending) return <Skeleton className="h-40 w-full" />;
  return (
    <section className="rounded-md border border-border p-3">
      <div className="mb-2 flex items-center justify-between">
        <p className="font-medium">Fornecedor</p>
        {q.data?.profile?.active && <SupplierBadge />}
      </div>
      <p className="mb-3 text-xs text-muted-foreground">
        Classificação comercial. Não dá acesso ao Admin nem nenhuma permissão.
      </p>
      <div className="space-y-3 text-sm">
        <label className="flex items-center justify-between gap-3">
          Marcar como fornecedor <Switch checked={enabled} onCheckedChange={setEnabled} />
        </label>
        {enabled && (
          <>
            <label className="flex items-center justify-between gap-3">
              Benefício ativo <Switch checked={active} onCheckedChange={setActive} />
            </label>
            <label className="flex items-center justify-between gap-3">
              Desconto exclusivo (%){" "}
              <Input
                className="w-24"
                inputMode="decimal"
                value={pct}
                onChange={(e) => setPct(e.target.value)}
              />
            </label>
            <Textarea
              placeholder="Observação administrativa (opcional)"
              value={note}
              onChange={(e) => setNote(e.target.value)}
            />
          </>
        )}
        <Button size="sm" disabled={save.isPending} onClick={() => save.mutate()}>
          {save.isPending ? "Salvando..." : "Salvar fornecedor"}
        </Button>
      </div>
    </section>
  );
}

/** Financeiro > Cupons: onde vale o desconto de fornecedor + cupons pessoais. */
export function SupplierSettingsCard() {
  const fetchFn = useServerFn(getSupplierSettings);
  const saveCats = useServerFn(setSupplierEligibleCategories);
  const saveOwner = useServerFn(setCouponOwner);
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ["supplier-settings"], queryFn: () => fetchFn(), retry: false });
  const [cats, setCats] = useState<string[]>([]);
  useEffect(() => {
    if (q.data) setCats(q.data.eligibleCategoryIds);
  }, [q.data]);
  const m = useMutation({
    mutationFn: () => saveCats({ data: { categoryIds: cats } }),
    onSuccess: () => {
      toast.success("Categorias elegíveis salvas.");
      void qc.invalidateQueries({ queryKey: ["supplier-settings"] });
    },
    onError: (e: Error) => toast.error(e.message),
  });
  const [owner, setOwner] = useState<{ couponId: string; userId: string } | null>(null);
  const mo = useMutation({
    mutationFn: (v: { couponId: string; userId: string | null; categoryIds: string[] }) =>
      saveOwner({ data: v }),
    onSuccess: () => {
      toast.success("Cupom atualizado.");
      setOwner(null);
      void qc.invalidateQueries({ queryKey: ["supplier-settings"] });
    },
    onError: (e: Error) => toast.error(e.message),
  });
  const saveRules = useServerFn(setCouponProductRules);
  const [rulesEdit, setRulesEdit] = useState<{ couponId: string; text: string } | null>(null);
  const mr = useMutation({
    mutationFn: (v: { couponId: string; rules: { productId: number; discountCents: number }[] }) =>
      saveRules({ data: v }),
    onSuccess: () => {
      toast.success("Regras por produto salvas.");
      setRulesEdit(null);
      void qc.invalidateQueries({ queryKey: ["supplier-settings"] });
    },
    onError: (e: Error) => toast.error(e.message),
  });
  if (q.isError && isAccessDenied(q.error)) return null;
  if (q.isError)
    return (
      <QueryErrorState
        error={q.error}
        onRetry={() => void q.refetch()}
        retrying={q.isFetching}
        what="as configurações de fornecedor"
      />
    );
  if (!q.data) return <Skeleton className="mb-6 h-40 w-full" />;
  const data = q.data as {
    eligibleCategoryIds: string[];
    categories: { id: string; name: string }[];
    suppliers: unknown[];
    personalCoupons: {
      id: string;
      code: string;
      restricted_user_id: string | null;
      eligible_category_ids: string[] | null;
      active: boolean;
      discount_kind: string;
      discount_value: number;
    }[];
    couponProductRules: {
      coupon_id: string;
      product_id: number;
      discount_cents_per_unit: number;
    }[];
  };
  const toggle = (id: string, on: boolean) =>
    setCats((p) => (on ? [...p, id] : p.filter((x) => x !== id)));
  const catName = (id: string) => data.categories.find((c) => c.id === id)?.name ?? id;
  return (
    <div className="mb-6 grid gap-4 lg:grid-cols-2">
      <section className="rounded-lg border border-border bg-surface p-4">
        <p className="font-medium">Desconto de fornecedor — onde vale</p>
        <p className="mb-3 text-xs text-muted-foreground">
          Sem categoria marcada, o desconto não vale em nada. Fornecedores cadastrados:{" "}
          {data.suppliers.length}.
        </p>
        <div className="grid gap-2 sm:grid-cols-2">
          {data.categories.map((c) => (
            <label key={c.id} className="flex items-center gap-2 text-sm">
              <Checkbox
                checked={cats.includes(c.id)}
                onCheckedChange={(v) => toggle(c.id, v === true)}
              />
              {c.name}
            </label>
          ))}
        </div>
        <Button size="sm" className="mt-3" disabled={m.isPending} onClick={() => m.mutate()}>
          Salvar categorias
        </Button>
      </section>
      <section className="rounded-lg border border-border bg-surface p-4">
        <p className="font-medium">Cupons pessoais</p>
        <p className="mb-3 text-xs text-muted-foreground">
          Só a conta vinculada (pelo ID) consegue usar. Fornecedor + cupom não acumulam: vale o
          maior.
        </p>
        {data.personalCoupons.length === 0 && (
          <p className="text-sm text-muted-foreground">Nenhum cupom pessoal.</p>
        )}
        {data.personalCoupons.map((c) => (
          <div key={c.id} className="mb-2 rounded-md border border-border p-2 text-sm">
            <p>
              <b>{c.code}</b> ·{" "}
              {c.discount_kind === "percentage"
                ? `${Number(c.discount_value) / 100}%`
                : `R$ ${(Number(c.discount_value) / 100).toFixed(2)}`}{" "}
              · {c.active ? "Ativo" : "Inativo"}
            </p>
            <p className="text-xs text-muted-foreground break-all">
              Conta autorizada (ID): {c.restricted_user_id}
            </p>
            <p className="text-xs text-muted-foreground">
              Categorias:{" "}
              {(c.eligible_category_ids ?? []).length
                ? (c.eligible_category_ids ?? []).map(catName).join(", ")
                : "Todas"}
            </p>
            {(() => {
              const rules = data.couponProductRules.filter((r) => r.coupon_id === c.id);
              return (
                <div className="mt-2 rounded-md border border-dashed border-border p-2">
                  <p className="text-xs font-medium">
                    Desconto por produto (valor fixo por unidade)
                  </p>
                  {rules.length === 0 ? (
                    <p className="text-xs text-muted-foreground">
                      Nenhuma regra — vale o desconto geral do cupom.
                    </p>
                  ) : (
                    rules.map((r) => (
                      <p key={r.product_id} className="text-xs">
                        Produto ID {r.product_id}: − R${" "}
                        {(r.discount_cents_per_unit / 100).toFixed(2)} por unidade
                      </p>
                    ))
                  )}
                  {rulesEdit && rulesEdit.couponId === c.id ? (
                    <div className="mt-2 space-y-2">
                      <Textarea
                        placeholder={
                          "Uma regra por linha: ID do produto; desconto em R$ por unidade\nEx.: 213; 50,00"
                        }
                        value={rulesEdit.text}
                        onChange={(e) => setRulesEdit({ couponId: c.id, text: e.target.value })}
                      />
                      <Button
                        size="sm"
                        disabled={mr.isPending}
                        onClick={() => {
                          const parsed: { productId: number; discountCents: number }[] = [];
                          for (const line of (rulesEdit?.text ?? "").split("\n")) {
                            const t = line.trim();
                            if (!t) continue;
                            const m2 = t.match(/^(\d+)\s*[;,]\s*(\d+(?:[.,]\d{1,2})?)$/);
                            if (!m2) {
                              toast.error(`Linha inválida: "${t}". Use: ID; valor em R$.`);
                              return;
                            }
                            parsed.push({
                              productId: Number(m2[1]),
                              discountCents: Math.round(
                                Number((m2[2] ?? "0").replace(",", ".")) * 100,
                              ),
                            });
                          }
                          mr.mutate({ couponId: c.id, rules: parsed });
                        }}
                      >
                        Salvar regras
                      </Button>
                    </div>
                  ) : (
                    <Button
                      size="sm"
                      variant="outline"
                      className="mt-1"
                      onClick={() =>
                        setRulesEdit({
                          couponId: c.id,
                          text: rules
                            .map(
                              (r) =>
                                `${r.product_id}; ${(r.discount_cents_per_unit / 100).toFixed(2).replace(".", ",")}`,
                            )
                            .join("\n"),
                        })
                      }
                    >
                      Editar regras por produto
                    </Button>
                  )}
                </div>
              );
            })()}
            {owner && owner.couponId === c.id ? (
              <div className="mt-2 flex gap-2">
                <Input
                  placeholder="ID da conta"
                  value={owner.userId}
                  onChange={(e) => setOwner({ couponId: c.id, userId: e.target.value.trim() })}
                />
                <Button
                  size="sm"
                  onClick={() =>
                    mo.mutate({
                      couponId: c.id,
                      userId: owner.userId,
                      categoryIds: c.eligible_category_ids ?? [],
                    })
                  }
                >
                  Salvar
                </Button>
              </div>
            ) : (
              <div className="mt-2 flex gap-2">
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => setOwner({ couponId: c.id, userId: c.restricted_user_id ?? "" })}
                >
                  Trocar conta
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() =>
                    mo.mutate({ couponId: c.id, userId: c.restricted_user_id, categoryIds: cats })
                  }
                >
                  Usar categorias do fornecedor
                </Button>
              </div>
            )}
          </div>
        ))}
      </section>
    </div>
  );
}
