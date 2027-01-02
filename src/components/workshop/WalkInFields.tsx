"use client";
import { useId, useMemo, useState } from "react";
import { Field, Input, Select } from "@/components/ui/form";
import { mask } from "@/components/ui/mask";
import { TwinShot } from "@/components/twin/TwinShot";
import { maskPhone } from "@/lib/br-forms";
import { FUEL_LABEL, VEHICLE_TYPE_LABEL } from "@/lib/labels";
import type { FuelType, VehicleType } from "@/lib/types";
import { isWatercraft, usageCopy } from "@/lib/usage";
import { COLORS, suggestMakes, suggestModels, vehicleExamples, type CatalogModel } from "@/lib/vehicle-suggestions";

export interface WalkInVehicle { id: string; vehicle_type: VehicleType; make_name: string; model_name: string; model_year: number | null; plate: string | null; hull_registration: string | null; fuel: FuelType | null; color: string | null }

/** Contato do cliente que não usa o app. Só o nome é obrigatório. */
export function WalkInContact({ name = "", phone = "", email = "" }: { name?: string; phone?: string; email?: string }) {
  const id = useId();
  return (
    <div className="@container"><div className="grid gap-4 @md:grid-cols-2">
      <div className="@md:col-span-2"><Field name="name" label="Nome do cliente" htmlFor={`${id}n`} required><Input id={`${id}n`} name="name" defaultValue={name} required minLength={2} maxLength={120} autoComplete="off" /></Field></div>
      <Field name="phone" label="Telefone / WhatsApp" htmlFor={`${id}p`} hint="Usado para enviar o link da OS e avisar da retirada."><Input id={`${id}p`} name="phone" type="tel" defaultValue={phone} onInput={mask(maskPhone)} placeholder="(11) 91234-5678" maxLength={30} autoComplete="off" className="num" /></Field>
      <Field name="email" label="E-mail (opcional)" htmlFor={`${id}e`}><Input id={`${id}e`} name="email" type="email" defaultValue={email} maxLength={254} autoComplete="off" /></Field>
    </div></div>
  );
}

/** O essencial do veículo para abrir a OS. Marca e modelo têm sugestões; na edição, a leitura fica de fora porque vem das OS. */
export function WalkInVehicleFields({ vehicle, catalog }: { vehicle?: WalkInVehicle; catalog: CatalogModel[] }) {
  const id = useId();
  const [type, setType] = useState<VehicleType>(vehicle?.vehicle_type ?? "car");
  const [make, setMake] = useState(vehicle?.make_name ?? "");
  const [fuel, setFuel] = useState(vehicle?.fuel ?? "");
  const water = isWatercraft(type);
  const eg = vehicleExamples(type);
  const makes = useMemo(() => suggestMakes(type, catalog), [type, catalog]);
  const models = useMemo(() => suggestModels(type, make, catalog), [type, make, catalog]);
  return (
    <div className="grid gap-4 sm:grid-cols-2">
      {/* O desenho acompanha o tipo e o combustível escolhidos. Na edição, o retrato já está no cartão. */}
      {!vehicle && <TwinShot type={type} electric={fuel === "electric"} solid className="h-40 w-full sm:col-span-2 sm:h-48" />}
      <Field name="vehicle_type" label="Tipo" htmlFor={`${id}t`} required>
        <Select id={`${id}t`} name="vehicle_type" value={type} onChange={(e) => setType(e.target.value as VehicleType)}>
          {(Object.keys(VEHICLE_TYPE_LABEL) as VehicleType[]).map((t) => <option key={t} value={t}>{VEHICLE_TYPE_LABEL[t]}</option>)}
        </Select>
      </Field>
      {water
        ? <Field key="hull" name="hull_registration" label="Inscrição" htmlFor={`${id}h`} hint="Número da inscrição na Marinha, se tiver."><Input id={`${id}h`} name="hull_registration" defaultValue={vehicle?.hull_registration ?? ""} maxLength={24} autoComplete="off" className="num uppercase" /></Field>
        : <Field key="plate" name="plate" label="Placa" htmlFor={`${id}l`}><Input id={`${id}l`} name="plate" defaultValue={vehicle?.plate ?? ""} maxLength={8} placeholder="ABC1D23" autoComplete="off" autoCapitalize="characters" className="num uppercase" /></Field>}
      <Field name="make_name" label="Marca" htmlFor={`${id}m`} required hint="Escolha na lista ou escreva."><Input id={`${id}m`} name="make_name" list={`${id}lm`} value={make} onChange={(e) => setMake(e.target.value)} required maxLength={60} placeholder={`Ex.: ${eg.make}`} autoComplete="off" /></Field>
      <Field name="model_name" label="Modelo" htmlFor={`${id}o`} required><Input id={`${id}o`} name="model_name" list={`${id}lo`} defaultValue={vehicle?.model_name ?? ""} required maxLength={80} placeholder={`Ex.: ${eg.model}`} autoComplete="off" /></Field>
      <datalist id={`${id}lm`}>{makes.map((m) => <option key={m} value={m} />)}</datalist>
      <datalist id={`${id}lo`}>{models.map((m) => <option key={m} value={m} />)}</datalist>
      <Field name="model_year" label="Ano/modelo" htmlFor={`${id}y`}><Input id={`${id}y`} name="model_year" inputMode="numeric" maxLength={4} defaultValue={vehicle?.model_year ?? ""} className="num" autoComplete="off" /></Field>
      <Field name="fuel" label="Combustível" htmlFor={`${id}f`}>
        <Select id={`${id}f`} name="fuel" value={fuel} onChange={(e) => setFuel(e.target.value)}><option value="">Não informado</option>{(Object.keys(FUEL_LABEL) as FuelType[]).map((f) => <option key={f} value={f}>{FUEL_LABEL[f]}</option>)}</Select>
      </Field>
      <Field name="color" label="Cor" htmlFor={`${id}c`}><Input id={`${id}c`} name="color" list={`${id}lc`} defaultValue={vehicle?.color ?? ""} maxLength={40} autoComplete="off" /></Field>
      <datalist id={`${id}lc`}>{COLORS.map((c) => <option key={c} value={c} />)}</datalist>
      {!vehicle && <Field name="current_km" label={usageCopy(type).current} htmlFor={`${id}k`} required hint={water ? "Conforme o horímetro, em horas inteiras." : "Conforme o painel do veículo."}><Input id={`${id}k`} name="current_km" inputMode="numeric" required className="num" autoComplete="off" /></Field>}
    </div>
  );
}
