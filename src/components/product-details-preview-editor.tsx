import { Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import type { ProductDetails } from "@/lib/product-details-preview";

/** Detalhes e perguntas do produto: salvos junto com o botão "Salvar" do cadastro. */
export function ProductDetailsPreviewEditor({
  productId,
  value: d,
  onChange,
}: {
  productId: number | string;
  value: ProductDetails;
  onChange: (next: ProductDetails) => void;
}) {
  const set = (patch: Partial<ProductDetails>) => onChange({ ...d, ...patch });
  const setFaq = (i: number, patch: Partial<ProductDetails["faqs"][number]>) =>
    set({ faqs: d.faqs.map((f, j) => (j === i ? { ...f, ...patch } : f)) });

  return (
    <section
      className="space-y-4 rounded-lg border border-border p-4"
      aria-label="Detalhes e perguntas do produto"
    >
      <div>
        <p className="text-sm font-semibold">Detalhes e perguntas frequentes</p>
        <p className="mt-1 text-xs text-muted-foreground">
          Valem só para este produto. Campos vazios não aparecem na loja.
        </p>
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="grid gap-1.5">
          <Label htmlFor={`pv-verified-${productId}`}>É verificada?</Label>
          <select
            id={`pv-verified-${productId}`}
            className="h-10 rounded-md border border-border bg-background px-3 text-sm"
            value={d.verified == null ? "" : d.verified ? "sim" : "nao"}
            onChange={(e) =>
              set({ verified: e.target.value === "" ? null : e.target.value === "sim" })
            }
          >
            <option value="">Não informar</option>
            <option value="sim">Sim</option>
            <option value="nao">Não</option>
          </select>
        </div>
        <div className="grid gap-1.5">
          <Label htmlFor={`pv-spend-${productId}`}>Total de gastos</Label>
          <Input
            id={`pv-spend-${productId}`}
            maxLength={40}
            placeholder="Ex.: R$ 9.380,00"
            value={d.spend}
            onChange={(e) => set({ spend: e.target.value })}
          />
        </div>
        <div className="grid gap-1.5">
          <Label htmlFor={`pv-disp-${productId}`}>Disparos por dia</Label>
          <Input
            id={`pv-disp-${productId}`}
            maxLength={40}
            placeholder="Ex.: 250"
            value={d.dispatches}
            onChange={(e) => set({ dispatches: e.target.value })}
          />
        </div>
        <div className="grid gap-1.5">
          <Label htmlFor={`pv-ver-${productId}`}>Verificações</Label>
          <Input
            id={`pv-ver-${productId}`}
            maxLength={120}
            placeholder="Ex.: BM verificada · 2FA ativo"
            value={d.verifications}
            onChange={(e) => set({ verifications: e.target.value })}
          />
          <p className="text-[11px] text-muted-foreground">
            Quais verificações a conta já tem (ex.: BM verificada, 2FA ativo, documento enviado).
          </p>
        </div>
      </div>
      <div className="grid gap-1.5">
        <Label htmlFor={`pv-hl-${productId}`}>Descrição em tópicos (uma por linha)</Label>
        <Textarea
          id={`pv-hl-${productId}`}
          rows={5}
          placeholder={"Ex.: Ano de Criação: 2025\nBM em Dólar"}
          value={d.highlights.join("\n")}
          onChange={(e) => set({ highlights: e.target.value.split("\n") })}
        />
        <p className="text-[11px] text-muted-foreground">
          Aparece com ✓ no card da loja (até 4 linhas) e completa na página do produto.
        </p>
      </div>
      <div className="space-y-3">
        <p className="text-sm font-semibold">Perguntas frequentes</p>
        {d.faqs.length === 0 && (
          <p className="text-xs text-muted-foreground">
            Nenhuma pergunta — a aba fica escondida na página do produto.
          </p>
        )}
        {d.faqs.map((f, i) => (
          <div key={i} className="grid gap-2 rounded-md border border-border p-3">
            <div className="flex items-center gap-2">
              <Input
                aria-label={`Pergunta ${i + 1}`}
                placeholder="Pergunta"
                maxLength={160}
                value={f.question}
                onChange={(e) => setFaq(i, { question: e.target.value })}
              />
              <Button
                type="button"
                variant="ghost"
                size="icon"
                aria-label={`Remover pergunta ${i + 1}`}
                onClick={() => set({ faqs: d.faqs.filter((_, j) => j !== i) })}
              >
                <Trash2 />
              </Button>
            </div>
            <Textarea
              aria-label={`Resposta ${i + 1}`}
              placeholder="Resposta"
              rows={3}
              maxLength={1000}
              value={f.answer}
              onChange={(e) => setFaq(i, { answer: e.target.value })}
            />
          </div>
        ))}
        <Button
          type="button"
          size="sm"
          variant="outline"
          disabled={d.faqs.length >= 20}
          onClick={() => set({ faqs: [...d.faqs, { question: "", answer: "" }] })}
        >
          <Plus /> Adicionar pergunta
        </Button>
      </div>
    </section>
  );
}
