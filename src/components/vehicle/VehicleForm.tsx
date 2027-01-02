"use client";
import { useMemo, useState } from "react";
import { UploadStatus } from "@/components/ui/UploadStatus";
import { useKeepAction } from "@/components/ui/useKeepAction";
import { Field, FormError, Input, Select, SubmitButton, Textarea } from "@/components/ui/form";
import { FUEL_LABEL, SEVERE_CONDITIONS, TRANSMISSION_LABEL, USAGE_LABEL, VEHICLE_TYPE_LABEL } from "@/lib/labels";
import type { FuelType, UsageType, Vehicle, VehicleType } from "@/lib/types";
import { isWatercraft, usageCopy } from "@/lib/usage";
import { COLORS, suggestCategories, suggestMakes, suggestModels, vehicleExamples, type CatalogModel } from "@/lib/vehicle-suggestions";
import type { ActionState } from "@/app/app/veiculos/actions";
import { VehicleTypeIcon } from "./VehicleTypeIcon";

const LAND_USAGE: UsageType[] = ["urban", "highway", "mixed"];
const WATER_SEVERE = ["Uso frequente em água salgada", "Embarcação guardada na água", "Aluguel, escola ou uso comercial", "Longos períodos parada"] as const;
const WATER_FUELS: FuelType[] = ["gasoline", "ethanol", "diesel", "electric", "hybrid", "other"];

export function VehicleForm({ action, vehicle, submitLabel, catalog = [] }: {
  action: (state: ActionState, form: FormData) => Promise<ActionState>;
  vehicle?: Vehicle;
  submitLabel: string;
  /** Marcas e modelos da base da equipe, somados às sugestões. */
  catalog?: CatalogModel[];
}) {
  const { state, pending, upload, props: formProps } = useKeepAction<ActionState>(action, undefined);
  const [type, setType] = useState<VehicleType>(vehicle?.vehicle_type ?? "car");
  const [severe, setSevere] = useState(vehicle?.severe_usage ?? false);
  const [make, setMake] = useState(vehicle?.make_name ?? "");
  const [fuel, setFuel] = useState<string>(vehicle?.fuel ?? "");
  const [more, setMore] = useState(Boolean(vehicle));
  const water = isWatercraft(type);
  const copy = usageCopy(type);
  const eg = vehicleExamples(type);
  const electric = fuel === "electric";
  const makes = useMemo(() => suggestMakes(type, catalog), [type, catalog]);
  const models = useMemo(() => suggestModels(type, make, catalog), [type, make, catalog]);
  const pick = (t: VehicleType) => {
    setType(t);
    if (isWatercraft(t) && fuel && !WATER_FUELS.some((f) => f === fuel)) setFuel("");
  };
  const fe = state?.fieldErrors ?? {};
  const isEdit = Boolean(vehicle);
  // Erro em campo recolhido: abre a parte opcional para ele aparecer.
  const hiddenError = ["version_name", "category", "color", "engine", "notes", "manufacture_year"].some((k) => fe[k]);

  return (
    <form {...formProps} className="space-y-8">
      <fieldset>
        <legend className="mb-3 text-[17px] font-bold">O que você vai cadastrar?</legend>
        <div className="grid grid-cols-3 gap-2 sm:grid-cols-5 xl:grid-cols-9">
          {(Object.keys(VEHICLE_TYPE_LABEL) as VehicleType[]).map((t) => (
            <label key={t} className={`relative flex min-h-20 cursor-pointer flex-col items-center justify-center gap-1.5 rounded-xl p-2 text-center text-sm ring-1 ring-inset transition has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-brand-500 ${type === t ? "bg-brand-50 font-semibold text-brand-800 ring-2 ring-brand-500" : "bg-panel text-slate-700 ring-slate-200 hover:ring-slate-300"}`}>
              <input type="radio" name="vehicle_type" value={t} checked={type === t} onChange={() => pick(t)} className="sr-only" />
              <VehicleTypeIcon type={t} className="size-6" />
              {VEHICLE_TYPE_LABEL[t]}
            </label>
          ))}
        </div>
        <p className="mt-2 text-sm text-slate-600" aria-live="polite">{water ? "Jet skis e lanchas contam horas de motor no lugar de quilômetros, e o documento é a inscrição na Marinha." : "Carro ou moto elétrica: escolha o tipo e, em Combustível, marque Elétrico. Óleo e velas saem do plano e entram os itens de bateria e recarga."}</p>
      </fieldset>

      <section className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <h2 className="col-span-full text-[17px] font-bold">Dados principais</h2>
        <Field label="Marca" htmlFor="make_name" required error={fe.make_name} hint="Escolha na lista ou escreva."><Input id="make_name" name="make_name" list="lista-marcas" value={make} onChange={(e) => setMake(e.target.value)} required maxLength={60} placeholder={`Ex.: ${eg.make}`} autoComplete="off" /></Field>
        <Field label="Modelo" htmlFor="model_name" required error={fe.model_name}><Input id="model_name" name="model_name" list="lista-modelos" defaultValue={vehicle?.model_name} required maxLength={80} placeholder={`Ex.: ${eg.model}`} autoComplete="off" /></Field>
        <datalist id="lista-marcas">{makes.map((m) => <option key={m} value={m} />)}</datalist>
        <datalist id="lista-modelos">{models.map((m) => <option key={m} value={m} />)}</datalist>
        <Field label="Ano/modelo" htmlFor="model_year" error={fe.model_year}><Input id="model_year" name="model_year" inputMode="numeric" defaultValue={vehicle?.model_year ?? ""} className="num" maxLength={4} /></Field>
        {water
          ? <Field key="hull" label="Inscrição da embarcação" htmlFor="hull_registration" error={fe.hull_registration} hint="Número do TIE ou TIEM, o documento da Marinha. Opcional."><Input id="hull_registration" name="hull_registration" defaultValue={vehicle?.hull_registration ?? ""} className="num uppercase" maxLength={20} autoCapitalize="characters" autoComplete="off" /></Field>
          : <Field key="plate" label="Placa" htmlFor="plate" error={fe.plate} hint="Antiga ou Mercosul"><Input id="plate" name="plate" defaultValue={vehicle?.plate ?? ""} className="num uppercase" maxLength={8} placeholder="ABC1D23" autoCapitalize="characters" autoComplete="off" spellCheck={false} /></Field>}
        <Field label={water ? "Combustível do motor" : "Combustível"} htmlFor="fuel" hint={electric ? "O plano troca óleo e velas por bateria, recarga e motor elétrico." : undefined}>
          <Select id="fuel" name="fuel" value={fuel} onChange={(e) => setFuel(e.target.value)}>
            <option value="">Selecione</option>
            {(Object.keys(FUEL_LABEL) as FuelType[]).filter((k) => !water || WATER_FUELS.includes(k)).map((k) => <option key={k} value={k}>{FUEL_LABEL[k]}</option>)}
          </Select>
        </Field>
        {isEdit ? (
          <input type="hidden" name="current_km" value={vehicle!.current_km} />
        ) : (
          <Field label={copy.current} htmlFor="current_km" required error={fe.current_km} hint={water ? "Está no horímetro, em horas inteiras." : undefined}><Input id="current_km" name="current_km" inputMode="numeric" required className="num" placeholder={water ? "Ex.: 120" : "Ex.: 45000"} /></Field>
        )}
        <Field label={copy.average} htmlFor="weekly_km_avg" error={fe.weekly_km_avg} hint="Usada para estimar a data das próximas manutenções.">
          <Input id="weekly_km_avg" name="weekly_km_avg" inputMode="numeric" defaultValue={vehicle?.weekly_km_avg ?? ""} className="num" placeholder={copy.averageExample} />
        </Field>
        <Field label={water ? "Foto da embarcação" : "Foto do veículo"} htmlFor="photo" hint="JPG, PNG ou WEBP até 15 MB"><Input id="photo" name="photo" type="file" accept="image/jpeg,image/png,image/webp,image/heic" className="file:mr-3 file:rounded-lg file:border-0 file:bg-brand-50 file:px-3 file:py-1.5 file:text-brand-700" /></Field>
      </section>

      <details open={more || hiddenError} onToggle={(e) => setMore(e.currentTarget.open)} className="rounded-xl ring-1 ring-slate-200 ring-inset">
        <summary className="flex min-h-14 cursor-pointer items-center px-4 text-[17px] font-bold sm:px-5">Mais detalhes (opcional)</summary>
        <div className="grid gap-4 px-4 pt-1 pb-5 sm:grid-cols-2 sm:px-5 lg:grid-cols-3">
          <Field label="Versão" htmlFor="version_name" error={fe.version_name}><Input id="version_name" name="version_name" defaultValue={vehicle?.version_name ?? ""} maxLength={120} placeholder={eg.version && `Ex.: ${eg.version}`} /></Field>
          <Field label="Ano de fabricação" htmlFor="manufacture_year" error={fe.manufacture_year}><Input id="manufacture_year" name="manufacture_year" inputMode="numeric" defaultValue={vehicle?.manufacture_year ?? ""} className="num" maxLength={4} /></Field>
          <Field label={water ? "Motor" : "Motorização"} htmlFor="engine" error={fe.engine}><Input id="engine" name="engine" defaultValue={vehicle?.engine ?? ""} placeholder={electric ? "Ex.: 150 kW" : eg.engine && `Ex.: ${eg.engine}`} /></Field>
          {!water && <Field label="Transmissão" htmlFor="transmission">
            <Select id="transmission" name="transmission" defaultValue={vehicle?.transmission ?? ""}>
              <option value="">Selecione</option>
              {Object.entries(TRANSMISSION_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
            </Select>
          </Field>}
          <Field label="Categoria" htmlFor="category" error={fe.category}><Input id="category" name="category" list="lista-categorias" defaultValue={vehicle?.category ?? ""} placeholder={suggestCategories(type)[0] && `Ex.: ${suggestCategories(type)[0]}`} autoComplete="off" /></Field>
          <datalist id="lista-categorias">{suggestCategories(type).map((c) => <option key={c} value={c} />)}</datalist>
          <Field label="Cor" htmlFor="color" error={fe.color}><Input id="color" name="color" list="lista-cores" defaultValue={vehicle?.color ?? ""} autoComplete="off" /></Field>
          <datalist id="lista-cores">{COLORS.map((c) => <option key={c} value={c} />)}</datalist>
          {water ? <input type="hidden" name="usage_type" value="mixed" /> : <Field label="Tipo de utilização" htmlFor="usage_type">
            <Select id="usage_type" name="usage_type" defaultValue={vehicle?.usage_type ?? "mixed"}>
              {LAND_USAGE.map((k) => <option key={k} value={k}>{USAGE_LABEL[k]}</option>)}
            </Select>
          </Field>}
          <div className="col-span-full rounded-xl bg-slate-50 p-4 ring-1 ring-inset ring-slate-200">
            <label className="flex items-start gap-3 text-sm">
              <input type="checkbox" name="severe_usage" checked={severe} onChange={(e) => setSevere(e.target.checked)} className="mt-0.5 size-5 rounded border-slate-300" />
              <span><span className="font-medium">Condições severas de utilização</span><br /><span className="text-slate-600">Quando o fabricante define intervalos para uso severo, o EasyCARe passa a usá-los.</span></span>
            </label>
            {severe && (
              <div className="mt-3 grid gap-x-4 sm:grid-cols-2">
                {(water ? WATER_SEVERE : SEVERE_CONDITIONS).map((c) => (
                  <label key={c} className="flex min-h-11 items-center gap-2 text-sm text-slate-700">
                    <input type="checkbox" name="severe_conditions" value={c} defaultChecked={vehicle?.severe_conditions.includes(c)} className="size-5 rounded border-slate-300" /> {c}
                  </label>
                ))}
              </div>
            )}
          </div>
          <div className="col-span-full"><Field label="Observações" htmlFor="notes" error={fe.notes}><Textarea id="notes" name="notes" defaultValue={vehicle?.notes ?? ""} maxLength={2000} /></Field></div>
        </div>
      </details>

      <UploadStatus upload={upload} />
      {!pending && <FormError message={state?.error} />}
      <div className="flex justify-end"><SubmitButton pending={pending}>{submitLabel}</SubmitButton></div>
    </form>
  );
}
