import type { Metadata } from "next";
import { requireStaff } from "@/lib/auth";
import { Card, PageHeader } from "@/components/ui/primitives";
import { ActionForm } from "@/components/ui/ActionForm";
import { Field, Input, Select } from "@/components/ui/form";
import { FUEL_LABEL, TRANSMISSION_LABEL, VEHICLE_TYPE_LABEL } from "@/lib/labels";
import type { VehicleType } from "@/lib/types";
import { relinkVehicles, saveMake, saveModel, saveVersion } from "../actions";

export const metadata: Metadata = { title: "Base de veículos" };
const TYPES = Object.keys(VEHICLE_TYPE_LABEL) as VehicleType[];

interface Make { id: string; name: string; vehicle_types: VehicleType[]; vehicle_models: { id: string; name: string; vehicle_type: VehicleType; vehicle_versions: { id: string; name: string; year_from: number | null; year_to: number | null; engine: string | null }[] }[] }

export default async function VehicleBaseAdmin() {
  const ctx = await requireStaff(["admin"]);
  const [{ data }, { count: linked }, { count: total }] = await Promise.all([
    ctx.supabase.from("vehicle_makes").select("id, name, vehicle_types, vehicle_models(id, name, vehicle_type, vehicle_versions(id, name, year_from, year_to, engine))").order("name"),
    ctx.supabase.from("vehicles").select("id", { count: "exact", head: true }).not("model_id", "is", null).is("archived_at", null),
    ctx.supabase.from("vehicles").select("id", { count: "exact", head: true }).is("archived_at", null),
  ]);
  const makes = (data ?? []) as Make[];
  const models = makes.flatMap((m) => m.vehicle_models.map((md) => ({ ...md, make: m.name }))).sort((a, b) => `${a.make} ${a.name}`.localeCompare(`${b.make} ${b.name}`));
  return (
    <>
      <PageHeader title="Base de veículos" description={<>Marcas, modelos e versões. Veículos dos usuários são vinculados automaticamente quando marca e modelo têm o mesmo nome. <span className="num">{linked ?? 0} de {total ?? 0}</span> veículos ativos vinculados.</>}
        actions={<ActionForm action={relinkVehicles} submitLabel="Vincular veículos agora" variant="secondary" />} />
      <div className="grid gap-6 lg:grid-cols-3">
        <Card className="h-fit overflow-hidden lg:col-span-2">
          {makes.length === 0 ? <p className="p-5 text-[15px] text-slate-600">Nenhuma marca cadastrada.</p> : (
            <ul className="divide-y divide-slate-200 text-[15px]">
              {makes.map((m) => (
                <li key={m.id} className="px-5 py-4 sm:px-6">
                  <div className="font-display text-lg font-semibold">{m.name} <span className="font-sans text-sm font-normal text-slate-600">{m.vehicle_types.map((t) => VEHICLE_TYPE_LABEL[t]).join(", ")}</span></div>
                  <ul className="mt-1 space-y-1 text-slate-700">
                    {m.vehicle_models.map((md) => (
                      <li key={md.id}>{md.name} <span className="text-sm text-slate-600">({VEHICLE_TYPE_LABEL[md.vehicle_type]})</span>
                        {md.vehicle_versions.length > 0 && <span className="text-sm text-slate-600"> · versões: {md.vehicle_versions.map((v) => `${v.name}${v.year_from ? ` ${v.year_from} a ${v.year_to ?? "atual"}` : ""}`).join("; ")}</span>}
                      </li>
                    ))}
                  </ul>
                </li>
              ))}
            </ul>
          )}
        </Card>
        <Card className="h-fit divide-y divide-slate-200">
          <section className="p-5">
            <h2 className="mb-3 text-[19px] font-bold">Nova marca</h2>
            <ActionForm action={saveMake} submitLabel="Cadastrar marca" variant="secondary">
              <Field label="Nome" htmlFor="make_name" required><Input id="make_name" name="name" required /></Field>
              <fieldset className="text-sm"><legend className="mb-1 font-medium">Tipos</legend><div className="flex flex-wrap gap-x-4">{TYPES.map((t) => <label key={t} className="flex min-h-11 items-center gap-2"><input type="checkbox" name="vehicle_types" value={t} className="size-5 accent-brand-500" />{VEHICLE_TYPE_LABEL[t]}</label>)}</div></fieldset>
            </ActionForm>
          </section>
          <section className="p-5">
            <h2 className="mb-3 text-[19px] font-bold">Novo modelo</h2>
            <ActionForm action={saveModel} submitLabel="Cadastrar modelo" variant="secondary">
              <Field label="Marca" htmlFor="make_id" required><Select id="make_id" name="make_id" required defaultValue=""><option value="" disabled>Selecione</option>{makes.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}</Select></Field>
              <Field label="Nome do modelo" htmlFor="model_name" required><Input id="model_name" name="name" required /></Field>
              <Field label="Tipo" htmlFor="vehicle_type"><Select id="vehicle_type" name="vehicle_type">{TYPES.map((t) => <option key={t} value={t}>{VEHICLE_TYPE_LABEL[t]}</option>)}</Select></Field>
            </ActionForm>
          </section>
          <section className="p-5">
            <h2 className="mb-3 text-[19px] font-bold">Nova versão</h2>
            <ActionForm action={saveVersion} submitLabel="Cadastrar versão" variant="secondary">
              <Field label="Modelo" htmlFor="model_id" required><Select id="model_id" name="model_id" required defaultValue=""><option value="" disabled>Selecione</option>{models.map((m) => <option key={m.id} value={m.id}>{m.make} {m.name}</option>)}</Select></Field>
              <Field label="Nome da versão" htmlFor="version_name" required hint="Igual ao que o usuário digita em “versão” para vincular."><Input id="version_name" name="name" required /></Field>
              <div className="grid grid-cols-2 gap-3">
                <Field label="Ano inicial" htmlFor="year_from"><Input id="year_from" name="year_from" type="number" className="num" /></Field>
                <Field label="Ano final" htmlFor="year_to"><Input id="year_to" name="year_to" type="number" className="num" /></Field>
                <Field label="Motor" htmlFor="engine"><Input id="engine" name="engine" /></Field>
                <Field label="Combustível" htmlFor="fuel"><Select id="fuel" name="fuel" defaultValue=""><option value="">Não definido</option>{Object.entries(FUEL_LABEL).map(([v, l]) => <option key={v} value={v}>{l}</option>)}</Select></Field>
              </div>
              <Field label="Câmbio" htmlFor="transmission"><Select id="transmission" name="transmission" defaultValue=""><option value="">Não definido</option>{Object.entries(TRANSMISSION_LABEL).map(([v, l]) => <option key={v} value={v}>{l}</option>)}</Select></Field>
            </ActionForm>
          </section>
        </Card>
      </div>
    </>
  );
}
