"use client";
import { useEffect, useRef, useState } from "react";
import { Field, Input, Select } from "@/components/ui/form";
import { KeepForm } from "./KeepForm";
import { addStockItem } from "@/app/app/oficina/pecas/actions";
import { formatQty, partLabel, type PartRow } from "@/lib/parts";

type Part = Pick<PartRow, "id" | "name" | "brand" | "reference" | "price_cents" | "free" | "catalog_id" | "location">;

/** Escolhe a peça pelo nome, marca ou código. Preço e item do plano vêm do cadastro e podem ser trocados. */
export function StockItemForm({ soId, parts, catalog }: { soId: string; parts: Part[]; catalog: { id: string; name: string }[] }) {
  const [text, setText] = useState(""), [qty, setQty] = useState("1");
  const field = useRef<HTMLInputElement>(null), price = useRef<HTMLInputElement>(null), plan = useRef<HTMLSelectElement>(null);
  // O formulário se limpa depois de gravar; a peça escolhida precisa sair junto.
  useEffect(() => {
    const form = field.current?.form, clear = () => { setText(""); setQty("1"); };
    form?.addEventListener("reset", clear);
    return () => form?.removeEventListener("reset", clear);
  }, []);
  const seen = new Map<string, number>();
  const options = parts.map((p) => { const base = partLabel(p), n = (seen.get(base) ?? 0) + 1; seen.set(base, n); return { ...p, label: n > 1 ? `${base} (${n})` : base }; });
  const picked = options.find((p) => p.label === text);
  const short = picked && Number(picked.free) > 0 && Number(qty.replace(",", ".")) > Number(picked.free);
  const pick = (value: string) => {
    setText(value);
    const p = options.find((o) => o.label === value);
    if (!p) return;
    if (price.current) price.current.value = (p.price_cents / 100).toFixed(2).replace(".", ",");
    if (plan.current) plan.current.value = catalog.some((c) => c.id === p.catalog_id) ? p.catalog_id ?? "" : "";
  };
  return (
    <KeepForm action={addStockItem} submitLabel="Adicionar ao orçamento" resetOnOk>
      <input type="hidden" name="order" value={soId} /><input type="hidden" name="part_id" value={picked?.id ?? ""} />
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="sm:col-span-2">
          <Field label="Peça" htmlFor="stock_part" hint="Escreva parte do nome, da marca ou do código e escolha na lista." required>
            <Input ref={field} id="stock_part" list="stock-parts" autoComplete="off" onChange={(e) => pick(e.target.value)} required />
          </Field>
          <datalist id="stock-parts">{options.map((p) => <option key={p.id} value={p.label} />)}</datalist>
          <p role="status" className="mt-1 text-[15px]">{picked && <><span className={Number(picked.free) > 0 ? "" : "font-semibold text-status-overdue-ink"}>{Number(picked.free) > 0 ? <><span className="num">{formatQty(picked.free)}</span> em estoque</> : "Sem peça livre no estoque"}</span>{picked.location && `, ${picked.location}`}{short && <span className="block font-semibold text-status-overdue-ink">A quantidade passa do que está livre. Dá para orçar, mas será preciso repor.</span>}</>}</p>
        </div>
        <Field label="Quantidade" htmlFor="stock_quantity" required><Input id="stock_quantity" name="stock_quantity" defaultValue="1" onChange={(e) => setQty(e.target.value)} inputMode="decimal" className="num" required /></Field>
        <Field label="Valor unitário (R$)" htmlFor="stock_price" required><Input ref={price} id="stock_price" name="stock_price" inputMode="decimal" placeholder="0,00" className="num" aria-required /></Field>
        <div className="sm:col-span-2"><Field label="Item do plano de manutenção" htmlFor="stock_catalog" hint="Com o item escolhido e aprovado pelo cliente, a entrega reinicia a contagem no plano do veículo."><Select ref={plan} id="stock_catalog" name="stock_catalog" defaultValue=""><option value="">Não faz parte do plano</option>{catalog.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</Select></Field></div>
      </div>
    </KeepForm>
  );
}
