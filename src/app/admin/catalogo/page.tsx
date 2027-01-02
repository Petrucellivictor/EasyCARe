import type { Metadata } from "next";
import { ChevronDown } from "lucide-react";
import { requireStaff } from "@/lib/auth";
import { Card, PageHeader } from "@/components/ui/primitives";
import { ActionForm } from "@/components/ui/ActionForm";
import { Field, Input, Select } from "@/components/ui/form";
import { SYSTEM_LABEL, VEHICLE_TYPE_LABEL } from "@/lib/labels";
import type { VehicleSystem, VehicleType } from "@/lib/types";
import { saveCatalogItem } from "../actions";

export const metadata: Metadata = { title: "Catálogo de manutenção" };

interface Item { id: string; code: string; system: VehicleSystem; name: string; description: string | null; applies_to: VehicleType[] | null; energy: "combustion" | "traction_battery" | null; conditional_note: string | null; is_inspection: boolean; is_active: boolean; sort_order: number }
const TYPES = Object.keys(VEHICLE_TYPE_LABEL) as VehicleType[];

function ItemForm({ i }: { i?: Item }) {
  const k = i?.id ?? "new";
  return (
    <ActionForm action={saveCatalogItem} submitLabel={i ? "Salvar" : "Adicionar item"} variant={i ? "secondary" : "primary"}>
      <input type="hidden" name="id" value={i?.id ?? ""} />
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Nome" htmlFor={`n-${k}`} required><Input id={`n-${k}`} name="name" defaultValue={i?.name ?? ""} required /></Field>
        <Field label="Código" htmlFor={`c-${k}`} required hint="Não mude códigos em uso."><Input id={`c-${k}`} name="code" defaultValue={i?.code ?? ""} required className="num" /></Field>
        <Field label="Sistema" htmlFor={`s-${k}`}><Select id={`s-${k}`} name="system" defaultValue={i?.system ?? "engine"}>{Object.entries(SYSTEM_LABEL).map(([v, l]) => <option key={v} value={v}>{l}</option>)}</Select></Field>
        <Field label="Ordem" htmlFor={`o-${k}`}><Input id={`o-${k}`} name="sort_order" type="number" min={0} defaultValue={i?.sort_order ?? 0} className="num" /></Field>
        <div className="sm:col-span-2"><Field label="Energia" htmlFor={`en-${k}`} hint="Óleo e velas não aparecem em elétricos; bateria de tração só em elétricos e híbridos."><Select id={`en-${k}`} name="energy" defaultValue={i?.energy ?? ""}><option value="">Qualquer energia</option><option value="combustion">Só com motor a combustão</option><option value="traction_battery">Só elétricos e híbridos</option></Select></Field></div>
        <div className="sm:col-span-2"><Field label="Observação condicional" htmlFor={`cn-${k}`} hint="Ex.: “quando aplicável”, “veículos com freio a ar”."><Input id={`cn-${k}`} name="conditional_note" defaultValue={i?.conditional_note ?? ""} /></Field></div>
        <div className="sm:col-span-2"><Field label="Descrição" htmlFor={`d-${k}`}><Input id={`d-${k}`} name="description" defaultValue={i?.description ?? ""} /></Field></div>
      </div>
      <fieldset className="text-sm"><legend className="mb-1 font-medium">Aplica-se a (nenhum marcado = todos)</legend>
        <div className="flex flex-wrap gap-x-4">{TYPES.map((t) => <label key={t} className="flex min-h-11 items-center gap-2"><input type="checkbox" name="applies_to" value={t} defaultChecked={i?.applies_to?.includes(t)} className="size-5 accent-brand-500" />{VEHICLE_TYPE_LABEL[t]}</label>)}</div>
      </fieldset>
      <div className="flex flex-wrap gap-4 text-sm">
        <label className="flex min-h-11 items-center gap-2"><input type="checkbox" name="is_inspection" defaultChecked={i?.is_inspection} className="size-5 accent-brand-500" /> É uma inspeção</label>
        <label className="flex min-h-11 items-center gap-2"><input type="checkbox" name="is_active" defaultChecked={i?.is_active ?? true} className="size-5 accent-brand-500" /> Ativo</label>
      </div>
    </ActionForm>
  );
}

export default async function CatalogAdmin() {
  const ctx = await requireStaff(["admin"]);
  const { data } = await ctx.supabase.from("maintenance_catalog").select("*").order("system").order("sort_order");
  const list = (data ?? []) as Item[];
  return (
    <>
      <PageHeader title="Catálogo de manutenção" description="Itens de manutenção sem intervalos. Intervalos só entram com fonte técnica, em Intervalos técnicos." />
      <div className="grid gap-6 lg:grid-cols-3">
        <Card className="h-fit divide-y divide-slate-200 overflow-hidden lg:col-span-2">
          {list.map((i) => (
            <details key={i.id} className={`group ${i.is_active ? "" : "bg-slate-50"}`}>
              <summary className="flex min-h-14 cursor-pointer list-none flex-wrap items-center justify-between gap-x-4 gap-y-0.5 px-5 py-3 text-[15px] hover:bg-slate-50 focus-visible:-outline-offset-2 sm:px-6 [&::-webkit-details-marker]:hidden">
                <span className="min-w-0"><strong className="font-semibold">{i.name}</strong><span className="block text-sm text-slate-600">{SYSTEM_LABEL[i.system]}{!i.is_active && ", inativo"}</span></span>
                <span className="inline-flex items-center gap-2 text-sm text-slate-600">{i.applies_to ? i.applies_to.map((t) => VEHICLE_TYPE_LABEL[t]).join(", ") : "Todos os tipos"}<ChevronDown className="size-4 transition-transform group-open:rotate-180" aria-hidden /></span>
              </summary>
              <div className="border-t border-slate-200 p-5 sm:px-6"><ItemForm i={i} /></div>
            </details>
          ))}
        </Card>
        <Card className="h-fit p-5"><h2 className="mb-3 text-[19px] font-bold">Novo item</h2><ItemForm /></Card>
      </div>
    </>
  );
}
