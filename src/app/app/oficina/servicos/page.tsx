import { mustData } from "@/lib/db-result";
import type { Metadata } from "next";
import { Tag } from "lucide-react";
import { requireWorkshop, canManageWorkshop } from "@/lib/workshop";
import { Card, EmptyState, PageHeader } from "@/components/ui/primitives";
import { ActionForm } from "@/components/ui/ActionForm";
import { Field, Input, Select } from "@/components/ui/form";
import { Fold } from "@/components/workshop/Fold";
import { minutesLabel } from "@/lib/workshop-hours";
import { formatBRL } from "@/lib/format";
import { saveService, toggleService } from "../actions";

export const metadata: Metadata = { title: "Serviços e preços" };

interface Svc { id: string; name: string; description: string | null; catalog_id: string | null; price_from_cents: number | null; duration_minutes: number | null; is_active: boolean }

function ServiceForm({ s, catalog }: { s?: Svc; catalog: { id: string; name: string }[] }) {
  return (
    <ActionForm action={saveService} submitLabel={s ? "Salvar" : "Adicionar serviço"} variant={s ? "secondary" : "primary"}>
      <input type="hidden" name="id" value={s?.id ?? ""} />
      <div className={s ? "grid gap-4 sm:grid-cols-2" : "grid gap-4 sm:max-lg:grid-cols-2"}>
        <Field label="Nome" htmlFor={`name-${s?.id ?? "new"}`} required><Input id={`name-${s?.id ?? "new"}`} name="name" defaultValue={s?.name ?? ""} required /></Field>
        <Field label="Item do plano de manutenção" htmlFor={`cat-${s?.id ?? "new"}`}>
          <Select id={`cat-${s?.id ?? "new"}`} name="catalog_id" defaultValue={s?.catalog_id ?? ""}><option value="">Nenhum</option>{catalog.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</Select>
        </Field>
        <Field name="price_from" label="A partir de (R$)" htmlFor={`price-${s?.id ?? "new"}`} hint="Deixe vazio para “sob orçamento”."><Input id={`price-${s?.id ?? "new"}`} name="price_from" inputMode="decimal" className="num" defaultValue={s?.price_from_cents != null ? (s.price_from_cents / 100).toFixed(2).replace(".", ",") : ""} /></Field>
        <Field name="duration_minutes" label="Duração estimada (min)" htmlFor={`dur-${s?.id ?? "new"}`}><Input id={`dur-${s?.id ?? "new"}`} name="duration_minutes" type="number" min={0} className="num" defaultValue={s?.duration_minutes ?? ""} /></Field>
        <div className={s ? "sm:col-span-2" : "sm:max-lg:col-span-2"}><Field label="Descrição" htmlFor={`desc-${s?.id ?? "new"}`}><Input id={`desc-${s?.id ?? "new"}`} name="description" defaultValue={s?.description ?? ""} /></Field></div>
      </div>
    </ActionForm>
  );
}

export default async function ServicesPage() {
  const w = await requireWorkshop();
  const [services, catalog] = await Promise.all([
    w.supabase.from("workshop_services").select("*").eq("workshop_id", w.workshop.id).order("is_active", { ascending: false }).order("name"),
    w.supabase.from("maintenance_catalog").select("id, name").eq("is_active", true).order("sort_order"),
  ]);
  const list = mustData(services, "serviços da oficina") as Svc[];
  const cat = mustData(catalog, "itens de manutenção") as { id: string; name: string }[];
  const manage = canManageWorkshop(w.wsRole);
  return (
    <>
      <PageHeader eyebrow={w.workshop.name} title="Serviços e preços" description="Aparecem no perfil público da oficina. Preço final sempre vem do orçamento aprovado pelo cliente." />
      <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_360px]">
        {list.length === 0 ? <EmptyState icon={<Tag />} title="Nenhum serviço cadastrado" description={manage ? "Cadastre o que a oficina faz, com a duração. O cliente escolhe o serviço ao pedir horário." : "O responsável ou o gerente cadastra os serviços."} /> : (
          <Card className="overflow-hidden">
            <ul className="divide-y divide-slate-200">
              {list.map((s) => (
                <li key={s.id} className="px-5 py-4 sm:px-6">
                  <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-1">
                    <div className="min-w-0 flex-1 basis-56">
                      <h2 className={`text-lg leading-snug font-semibold ${s.is_active ? "" : "text-slate-600"}`}>{s.name}{!s.is_active && <span className="ml-2 font-sans text-[15px] font-medium">(desativado)</span>}</h2>
                      {s.description && <p className="text-[15px] text-slate-600">{s.description}</p>}
                    </div>
                    <p className="num text-right text-[15px] text-slate-600 max-sm:text-left"><span className="block text-[19px] leading-snug font-bold text-ink">{s.price_from_cents != null ? `a partir de ${formatBRL(s.price_from_cents)}` : "sob orçamento"}</span>{s.duration_minutes ? minutesLabel(s.duration_minutes) : "duração não informada"}</p>
                  </div>
                  {manage && (
                    <div className="-mb-1.5 flex flex-wrap items-start gap-x-3">
                      <Fold label={<>Editar<span className="sr-only"> {s.name}</span></>} className="open:order-last open:basis-full"><div className="pt-2 pb-3"><ServiceForm s={s} catalog={cat} /></div></Fold>
                      <ActionForm action={toggleService} submitLabel={s.is_active ? "Desativar" : "Reativar"} variant="ghost" submitClassName="px-3!"><input type="hidden" name="id" value={s.id} /><input type="hidden" name="active" value={s.is_active ? "0" : "1"} /></ActionForm>
                    </div>
                  )}
                </li>
              ))}
            </ul>
          </Card>
        )}
        {manage && <Card className="p-5 sm:p-6"><h2 className="mb-4 text-[22px] font-bold">Novo serviço</h2><ServiceForm catalog={cat} /></Card>}
      </div>
    </>
  );
}
