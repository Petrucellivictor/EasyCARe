"use client";
import { useState } from "react";
import { UploadStatus } from "@/components/ui/UploadStatus";
import { useKeepAction } from "@/components/ui/useKeepAction";
import { Field, FormError, Input, Select, SubmitButton, Textarea } from "@/components/ui/form";
import { FUEL_LABEL, SEVERE_CONDITIONS, TRANSMISSION_LABEL, USAGE_LABEL, VEHICLE_TYPE_LABEL } from "@/lib/labels";
import type { Vehicle, VehicleType } from "@/lib/types";
import type { ActionState } from "@/app/app/veiculos/actions";
import { VehicleTypeIcon } from "./VehicleTypeIcon";

const CATEGORY_HINT: Record<VehicleType, string> = {
  car: "Ex.: hatch, sedã, SUV", motorcycle: "Ex.: street, trail, scooter", pickup: "Ex.: cabine simples, cabine dupla",
  van: "Ex.: furgão, passageiros", truck: "Ex.: toco, truck, cavalo mecânico", bus: "Ex.: urbano, rodoviário, micro-ônibus", other: "",
};

export function VehicleForm({ action, vehicle, submitLabel }: {
  action: (state: ActionState, form: FormData) => Promise<ActionState>;
  vehicle?: Vehicle;
  submitLabel: string;
}) {
  const { state, pending, upload, props: formProps } = useKeepAction<ActionState>(action, undefined);
  const [type, setType] = useState<VehicleType>(vehicle?.vehicle_type ?? "car");
  const [severe, setSevere] = useState(vehicle?.severe_usage ?? false);
  const fe = state?.fieldErrors ?? {};
  const isEdit = Boolean(vehicle);

  return (
    <form {...formProps} className="space-y-8">
      <fieldset>
        <legend className="mb-3 text-sm font-semibold">Tipo de veículo</legend>
        <div className="grid grid-cols-3 gap-2 sm:grid-cols-7">
          {(Object.keys(VEHICLE_TYPE_LABEL) as VehicleType[]).map((t) => (
            <label key={t} className={`relative flex min-h-20 cursor-pointer flex-col items-center justify-center gap-1.5 rounded-xl p-2 text-center text-[13px] ring-1 ring-inset transition has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-brand-500 ${type === t ? "bg-brand-50 font-medium text-brand-800 ring-2 ring-brand-500" : "bg-panel text-slate-700 ring-slate-200 hover:ring-slate-300"}`}>
              <input type="radio" name="vehicle_type" value={t} checked={type === t} onChange={() => setType(t)} className="sr-only" />
              <VehicleTypeIcon type={t} className="size-6" />
              {VEHICLE_TYPE_LABEL[t]}
            </label>
          ))}
        </div>
      </fieldset>

      <section className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <h2 className="col-span-full text-sm font-bold">Identificação</h2>
        <Field label="Marca" htmlFor="make_name" required error={fe.make_name}><Input id="make_name" name="make_name" defaultValue={vehicle?.make_name} required maxLength={60} placeholder="Ex.: Volkswagen" /></Field>
        <Field label="Modelo" htmlFor="model_name" required error={fe.model_name}><Input id="model_name" name="model_name" defaultValue={vehicle?.model_name} required maxLength={80} placeholder="Ex.: Gol" /></Field>
        <Field label="Versão" htmlFor="version_name" error={fe.version_name}><Input id="version_name" name="version_name" defaultValue={vehicle?.version_name ?? ""} maxLength={120} placeholder="Ex.: 1.0 MPI Trendline" /></Field>
        <Field label="Ano de fabricação" htmlFor="manufacture_year" error={fe.manufacture_year}><Input id="manufacture_year" name="manufacture_year" inputMode="numeric" defaultValue={vehicle?.manufacture_year ?? ""} className="num" /></Field>
        <Field label="Ano/modelo" htmlFor="model_year" error={fe.model_year}><Input id="model_year" name="model_year" inputMode="numeric" defaultValue={vehicle?.model_year ?? ""} className="num" /></Field>
        <Field label="Placa" htmlFor="plate" error={fe.plate} hint="Antiga ou Mercosul"><Input id="plate" name="plate" defaultValue={vehicle?.plate ?? ""} className="num uppercase" maxLength={8} placeholder="ABC1D23" /></Field>
        <Field label="Motorização" htmlFor="engine"><Input id="engine" name="engine" defaultValue={vehicle?.engine ?? ""} placeholder="Ex.: 1.0 TSI, 160 cc, 13L" /></Field>
        <Field label="Combustível" htmlFor="fuel">
          <Select id="fuel" name="fuel" defaultValue={vehicle?.fuel ?? ""}>
            <option value="">Selecione</option>
            {Object.entries(FUEL_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </Select>
        </Field>
        <Field label="Transmissão" htmlFor="transmission">
          <Select id="transmission" name="transmission" defaultValue={vehicle?.transmission ?? ""}>
            <option value="">Selecione</option>
            {Object.entries(TRANSMISSION_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </Select>
        </Field>
        <Field label="Categoria" htmlFor="category" hint={CATEGORY_HINT[type]}><Input id="category" name="category" defaultValue={vehicle?.category ?? ""} /></Field>
        <Field label="Cor" htmlFor="color"><Input id="color" name="color" defaultValue={vehicle?.color ?? ""} /></Field>
        <Field label="Foto do veículo" htmlFor="photo" hint="JPG, PNG ou WEBP até 15 MB"><Input id="photo" name="photo" type="file" accept="image/jpeg,image/png,image/webp,image/heic" className="file:mr-3 file:rounded-lg file:border-0 file:bg-brand-50 file:px-3 file:py-1.5 file:text-brand-700" /></Field>
      </section>

      <section className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <h2 className="col-span-full text-sm font-bold">Uso e quilometragem</h2>
        {isEdit ? (
          <input type="hidden" name="current_km" value={vehicle!.current_km} />
        ) : (
          <Field label="Quilometragem atual" htmlFor="current_km" required error={fe.current_km}><Input id="current_km" name="current_km" inputMode="numeric" required className="num" placeholder="Ex.: 45000" /></Field>
        )}
        <Field label="Média de km por semana" htmlFor="weekly_km_avg" error={fe.weekly_km_avg} hint="Usada para estimar a data das próximas manutenções.">
          <Input id="weekly_km_avg" name="weekly_km_avg" inputMode="numeric" defaultValue={vehicle?.weekly_km_avg ?? ""} className="num" placeholder="Ex.: 400" />
        </Field>
        <Field label="Tipo de utilização" htmlFor="usage_type">
          <Select id="usage_type" name="usage_type" defaultValue={vehicle?.usage_type ?? "mixed"}>
            {Object.entries(USAGE_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </Select>
        </Field>
        <div className="col-span-full rounded-xl bg-slate-50 p-4 ring-1 ring-inset ring-slate-200">
          <label className="flex items-start gap-3 text-sm">
            <input type="checkbox" name="severe_usage" checked={severe} onChange={(e) => setSevere(e.target.checked)} className="mt-0.5 size-4 rounded border-slate-300" />
            <span><span className="font-medium">Condições severas de utilização</span><br /><span className="text-slate-600">Quando o fabricante define intervalos para uso severo, o EasyCARe passa a usá-los.</span></span>
          </label>
          {severe && (
            <div className="mt-3 grid gap-2 sm:grid-cols-2">
              {SEVERE_CONDITIONS.map((c) => (
                <label key={c} className="flex items-center gap-2 text-sm text-slate-700">
                  <input type="checkbox" name="severe_conditions" value={c} defaultChecked={vehicle?.severe_conditions.includes(c)} className="size-4 rounded border-slate-300" /> {c}
                </label>
              ))}
            </div>
          )}
        </div>
        <div className="col-span-full"><Field label="Observações" htmlFor="notes"><Textarea id="notes" name="notes" defaultValue={vehicle?.notes ?? ""} maxLength={2000} /></Field></div>
      </section>

      <UploadStatus upload={upload} />
      {!pending && <FormError message={state?.error} />}
      <div className="flex justify-end"><SubmitButton pending={pending}>{submitLabel}</SubmitButton></div>
    </form>
  );
}
