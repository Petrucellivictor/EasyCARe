import { Field, Input, Textarea } from "@/components/ui/form";
import { VEHICLE_TYPE_LABEL } from "@/lib/labels";
import type { VehicleType, Workshop } from "@/lib/types";

const TYPES = Object.keys(VEHICLE_TYPE_LABEL) as VehicleType[];

/** Campos do cadastro da oficina (usados no cadastro e na edição). */
export function WorkshopFields({ w }: { w?: Workshop | null }) {
  return (
    <>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Nome da oficina" htmlFor="name" required><Input id="name" name="name" defaultValue={w?.name ?? ""} required maxLength={120} /></Field>
        <Field label="Razão social" htmlFor="legal_name"><Input id="legal_name" name="legal_name" defaultValue={w?.legal_name ?? ""} /></Field>
        <Field label="CNPJ" htmlFor="cnpj" hint="Somente números. Usado na análise de aprovação."><Input id="cnpj" name="cnpj" inputMode="numeric" defaultValue={w?.cnpj ?? ""} className="num" /></Field>
        <Field label="Telefone / WhatsApp" htmlFor="phone"><Input id="phone" name="phone" type="tel" defaultValue={w?.phone ?? ""} /></Field>
        <Field label="E-mail de contato" htmlFor="email"><Input id="email" name="email" type="email" defaultValue={w?.email ?? ""} /></Field>
        <Field label="CEP" htmlFor="postal_code"><Input id="postal_code" name="postal_code" inputMode="numeric" defaultValue={w?.postal_code ?? ""} className="num" /></Field>
      </div>
      <div className="grid gap-4 sm:grid-cols-6">
        <div className="sm:col-span-4"><Field label="Rua" htmlFor="street"><Input id="street" name="street" defaultValue={w?.street ?? ""} /></Field></div>
        <div className="sm:col-span-2"><Field label="Número" htmlFor="number"><Input id="number" name="number" defaultValue={w?.number ?? ""} /></Field></div>
        <div className="sm:col-span-2"><Field label="Bairro" htmlFor="district"><Input id="district" name="district" defaultValue={w?.district ?? ""} /></Field></div>
        <div className="sm:col-span-3"><Field label="Cidade" htmlFor="city" required><Input id="city" name="city" defaultValue={w?.city ?? ""} required /></Field></div>
        <div className="sm:col-span-1"><Field label="UF" htmlFor="state" required><Input id="state" name="state" maxLength={2} defaultValue={w?.state ?? ""} required className="uppercase" /></Field></div>
      </div>
      <Field label="Especialidades" htmlFor="specialties" hint="Separe por vírgula. Ex.: injeção eletrônica, freios, diesel, ar-condicionado.">
        <Input id="specialties" name="specialties" defaultValue={(w?.specialties ?? []).join(", ")} />
      </Field>
      <fieldset className="min-w-0">
        <legend className="mb-1.5 text-[15px] font-semibold text-slate-800">Veículos atendidos <span className="text-accent-600" aria-hidden>*</span></legend>
        <div className="flex flex-wrap gap-2">
          {TYPES.map((t) => (
            <label key={t} className="flex min-h-11 items-center gap-2 rounded-[10px] px-3 text-[15px] ring-1 ring-inset ring-slate-200 has-[:checked]:bg-brand-50 has-[:checked]:ring-brand-300">
              <input type="checkbox" name="vehicle_types" value={t} defaultChecked={w?.vehicle_types.includes(t)} className="size-4" /> {VEHICLE_TYPE_LABEL[t]}
            </label>
          ))}
        </div>
      </fieldset>
      <Field label="Sobre a oficina" htmlFor="description"><Textarea id="description" name="description" defaultValue={w?.description ?? ""} maxLength={2000} /></Field>
    </>
  );
}
