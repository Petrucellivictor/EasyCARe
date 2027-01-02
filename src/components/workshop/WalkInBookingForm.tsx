"use client";
import { useState } from "react";
import { bookWalkIn } from "@/app/app/oficina/balcao-actions";
import { Field, Input, Textarea } from "@/components/ui/form";
import { minutesLabel } from "@/lib/workshop-hours";
import { KeepForm } from "./KeepForm";
import { SlotPicker } from "./SlotPicker";

/** Horário de quem ligou ou passou na oficina. Usa as mesmas vagas que o cliente vê no app. */
export function WalkInBookingForm({ workshopId, vehicleId, slots, today, services }: { workshopId: string; vehicleId: string; slots: boolean; today: string; services: { id: string; name: string; duration_minutes: number | null }[] }) {
  const [picked, setPicked] = useState<string[]>([]);
  return (
    <KeepForm action={bookWalkIn} submitLabel="Marcar horário" pendingText="Marcando…">
      <input type="hidden" name="vehicle_id" value={vehicleId} />
      {services.length > 0 && (
        <fieldset className="min-w-0">
          <legend className="mb-1.5 text-[15px] font-semibold text-slate-800">Serviços</legend>
          <div className="grid gap-1.5 sm:grid-cols-2">{services.map((s) => (
            <label key={s.id} className="flex min-h-12 cursor-pointer items-center gap-3 rounded-[10px] px-3 py-2 text-[15px] ring-1 ring-slate-200 ring-inset has-[:checked]:bg-brand-50 has-[:checked]:ring-brand-500">
              <input type="checkbox" name="service_ids" value={s.id} checked={picked.includes(s.id)} onChange={(e) => setPicked((p) => (e.target.checked ? [...p, s.id] : p.filter((x) => x !== s.id)))} className="size-5 shrink-0" />
              <span className="min-w-0"><span className="block font-medium">{s.name}</span>{s.duration_minutes && <span className="num text-[13px] text-slate-600">{minutesLabel(s.duration_minutes)}</span>}</span>
            </label>
          ))}</div>
        </fieldset>
      )}
      {slots ? <SlotPicker workshopId={workshopId} today={today} services={picked} /> : (
        <Field label="Data e horário" htmlFor="requested_start" hint="Horário de Brasília. Cadastre o funcionamento da oficina para ver só horários com vaga." required>
          <Input id="requested_start" name="requested_start" type="datetime-local" min={`${today}T00:00`} required />
        </Field>
      )}
      <Field label="Anotação" htmlFor="description"><Textarea id="description" name="description" maxLength={2000} placeholder="Ex.: barulho ao frear, vai deixar o carro cedo" className="min-h-20" /></Field>
    </KeepForm>
  );
}
