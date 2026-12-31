import { mustData } from "@/lib/db-result";
import type { Metadata } from "next";
import { requireWorkshop, canManageWorkshop } from "@/lib/workshop";
import { Card, EmptyState, PageHeader, buttonClass } from "@/components/ui/primitives";
import { ActionForm } from "@/components/ui/ActionForm";
import { Field, Input, Select } from "@/components/ui/form";
import { formatBRL } from "@/lib/format";
import { saveService, toggleService } from "../actions";

export const metadata: Metadata = { title: "Serviços e preços" };

interface Svc { id: string; name: string; description: string | null; catalog_id: string | null; price_from_cents: number | null; duration_minutes: number | null; is_active: boolean }

function ServiceForm({ s, catalog }: { s?: Svc; catalog: { id: string; name: string }[] }) {
  return (
    <ActionForm action={saveService} submitLabel={s ? "Salvar" : "Adicionar serviço"} variant={s ? "secondary" : "primary"}>
      <input type="hidden" name="id" value={s?.id ?? ""} />
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Nome" htmlFor={`name-${s?.id ?? "new"}`} required><Input id={`name-${s?.id ?? "new"}`} name="name" defaultValue={s?.name ?? ""} required /></Field>
        <Field label="Item do plano de manutenção" htmlFor={`cat-${s?.id ?? "new"}`}>
          <Select id={`cat-${s?.id ?? "new"}`} name="catalog_id" defaultValue={s?.catalog_id ?? ""}><option value="">Nenhum</option>{catalog.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</Select>
        </Field>
        <Field name="price_from" label="A partir de (R$)" htmlFor={`price-${s?.id ?? "new"}`} hint="Deixe vazio para “sob orçamento”."><Input id={`price-${s?.id ?? "new"}`} name="price_from" inputMode="decimal" className="num" defaultValue={s?.price_from_cents != null ? (s.price_from_cents / 100).toFixed(2).replace(".", ",") : ""} /></Field>
        <Field name="duration_minutes" label="Duração estimada (min)" htmlFor={`dur-${s?.id ?? "new"}`}><Input id={`dur-${s?.id ?? "new"}`} name="duration_minutes" type="number" min={0} className="num" defaultValue={s?.duration_minutes ?? ""} /></Field>
        <div className="sm:col-span-2"><Field label="Descrição" htmlFor={`desc-${s?.id ?? "new"}`}><Input id={`desc-${s?.id ?? "new"}`} name="description" defaultValue={s?.description ?? ""} /></Field></div>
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
      <div className="grid gap-6 lg:grid-cols-3">
        <div className="space-y-4 lg:col-span-2">
          {list.length === 0 ? <EmptyState title="Nenhum serviço cadastrado" /> : list.map((s) => (
            <Card key={s.id} className={`p-5 ${s.is_active ? "" : "opacity-60"}`}>
              <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                <div><h3 className="font-bold">{s.name}</h3><p className="num text-sm text-slate-600">{s.price_from_cents != null ? `a partir de ${formatBRL(s.price_from_cents)}` : "sob orçamento"}{s.duration_minutes ? ` · ${s.duration_minutes} min` : ""}</p></div>
                {manage && <form action={toggleService}><input type="hidden" name="id" value={s.id} /><input type="hidden" name="active" value={s.is_active ? "0" : "1"} /><button className={buttonClass("ghost")}>{s.is_active ? "Desativar" : "Reativar"}</button></form>}
              </div>
              {manage && <details><summary className="inline-flex min-h-11 cursor-pointer items-center pr-3 text-sm text-brand-700">Editar<span className="sr-only"> {s.name}</span></summary><div className="mt-3"><ServiceForm s={s} catalog={cat} /></div></details>}
            </Card>
          ))}
        </div>
        {manage && <Card className="h-fit p-5"><h2 className="mb-3 font-bold">Novo serviço</h2><ServiceForm catalog={cat} /></Card>}
      </div>
    </>
  );
}
