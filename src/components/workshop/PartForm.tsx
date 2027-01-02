import { Field, Input, Select } from "@/components/ui/form";
import { KeepForm } from "./KeepForm";
import { savePart } from "@/app/app/oficina/pecas/actions";
import type { PartRow } from "@/lib/parts";

export function PartForm({ part, catalog }: { part?: PartRow; catalog: { id: string; name: string }[] }) {
  return (
    <KeepForm action={savePart} submitLabel={part ? "Salvar" : "Cadastrar peça"} variant={part ? "secondary" : "primary"}>
      <input type="hidden" name="id" value={part?.id ?? ""} />
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="sm:col-span-2"><Field label="Nome da peça" htmlFor="name" required><Input id="name" name="name" defaultValue={part?.name ?? ""} maxLength={200} placeholder="Ex.: Filtro de óleo" required /></Field></div>
        <Field label="Marca" htmlFor="brand"><Input id="brand" name="brand" defaultValue={part?.brand ?? ""} maxLength={80} /></Field>
        <Field label="Referência ou código" htmlFor="reference"><Input id="reference" name="reference" defaultValue={part?.reference ?? ""} maxLength={80} /></Field>
        <Field label="Preço de venda (R$)" htmlFor="price"><Input id="price" name="price" inputMode="decimal" className="num" placeholder="0,00" defaultValue={part ? (part.price_cents / 100).toFixed(2).replace(".", ",") : ""} /></Field>
        <Field label="Avisar abaixo de" htmlFor="min_quantity" hint="Zero não avisa."><Input id="min_quantity" name="min_quantity" inputMode="decimal" className="num" defaultValue={part ? String(part.min_quantity).replace(".", ",") : "0"} /></Field>
        <Field label="Onde fica" htmlFor="location"><Input id="location" name="location" defaultValue={part?.location ?? ""} maxLength={60} placeholder="Ex.: Prateleira 2" /></Field>
        <Field label="Item do plano de manutenção" htmlFor="catalog_id"><Select id="catalog_id" name="catalog_id" defaultValue={part?.catalog_id ?? ""}><option value="">Nenhum</option>{catalog.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</Select></Field>
      </div>
    </KeepForm>
  );
}
