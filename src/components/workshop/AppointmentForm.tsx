"use client";
import { useState } from "react";
import { requestAppointment } from "@/app/app/agendamentos/actions";
import { Field, Input, Select, Textarea } from "@/components/ui/form";
import { formatBRL } from "@/lib/format";
import { minutesLabel } from "@/lib/workshop-hours";
import { KeepForm } from "./KeepForm";
import { PhotoInput } from "./PhotoInput";
import { SlotPicker } from "./SlotPicker";

export interface FormService { id: string; name: string; price_from_cents: number | null; duration_minutes: number | null }

export function AppointmentForm({ workshopId, slots, today, vehicles, services, catalog, contactName, contactPhone }: {
  workshopId: string; slots: boolean; today: string; vehicles: { id: string; label: string; hidden: string[] }[]; services: FormService[]; catalog: { id: string; name: string }[]; contactName: string; contactPhone: string;
}) {
  const [picked, setPicked] = useState<string[]>([]);
  const [vehicle, setVehicle] = useState(vehicles.length === 1 ? vehicles[0].id : "");
  const hidden = vehicles.find((v) => v.id === vehicle)?.hidden ?? [];
  const toggle = (id: string, on: boolean) => setPicked((p) => (on ? [...p, id] : p.filter((x) => x !== id)));
  const chosen = services.filter((s) => picked.includes(s.id));
  const minutes = chosen.reduce((n, s) => n + (s.duration_minutes ?? 60), 0);
  return (
    <KeepForm action={requestAppointment} submitLabel="Enviar pedido" pendingText="Enviando pedido…" variant="accent" submitClassName="w-full">
      <input type="hidden" name="workshop_id" value={workshopId} />
      <Field label="Veículo" htmlFor="vehicle_id" required>
        <Select id="vehicle_id" name="vehicle_id" required value={vehicle} onChange={(e) => setVehicle(e.target.value)}>
          <option value="" disabled>Selecione</option>
          {vehicles.map((v) => <option key={v.id} value={v.id}>{v.label}</option>)}
        </Select>
      </Field>
      {services.length > 0 && (
        <fieldset className="min-w-0">
          <legend className="mb-1.5 text-[15px] font-semibold text-slate-800">O que você precisa</legend>
          <div className="space-y-1.5">
            {services.map((s) => (
              <label key={s.id} className="flex min-h-12 cursor-pointer items-center gap-3 rounded-[10px] px-3 py-2 text-[15px] ring-1 ring-slate-200 ring-inset has-[:checked]:bg-brand-50 has-[:checked]:ring-brand-500">
                <input type="checkbox" name="service_ids" value={s.id} checked={picked.includes(s.id)} onChange={(e) => toggle(s.id, e.target.checked)} className="size-5 shrink-0" />
                <span className="min-w-0 flex-1"><span className="block font-medium">{s.name}</span>
                  <span className="text-[13px] text-slate-600">{s.duration_minutes ? <span className="num">{minutesLabel(s.duration_minutes)}</span> : "duração a combinar"}{s.price_from_cents != null && <>, a partir de <span className="num">{formatBRL(s.price_from_cents)}</span></>}</span></span>
              </label>
            ))}
          </div>
          {chosen.length > 1 && <p className="mt-1.5 text-[13px] text-slate-600">Tempo estimado: <span className="num">{minutesLabel(minutes)}</span></p>}
        </fieldset>
      )}
      <details className="text-[15px]">
        <summary className="flex min-h-11 cursor-pointer items-center font-semibold text-brand-700">Itens do plano de manutenção (opcional)</summary>
        <div className="mt-1 max-h-52 overflow-y-auto rounded-[10px] px-3 ring-1 ring-slate-200">{catalog.filter((c) => !hidden.includes(c.id)).map((c) => <label key={c.id} className="flex min-h-11 items-center gap-2.5"><input type="checkbox" name="catalog_ids" value={c.id} className="size-5" />{c.name}</label>)}</div>
      </details>
      {slots ? <SlotPicker workshopId={workshopId} today={today} services={picked} /> : (
        <Field label="Data e horário desejados" htmlFor="requested_start" hint="A oficina ainda não publicou os horários. Ela confirma ou propõe outro. Horário de Brasília." required>
          <Input id="requested_start" name="requested_start" type="datetime-local" min={`${today}T00:00`} required />
        </Field>
      )}
      <Field label="Conte o que está acontecendo" htmlFor="description"><Textarea id="description" name="description" maxLength={2000} placeholder="Ex.: barulho ao frear, luz do motor acesa" /></Field>
      <PhotoInput name="photos" max={5} label="Fotos do problema" hint="Até 5 fotos. Só esta oficina e a sua conta podem ver." />
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Seu nome" htmlFor="contact_name" required><Input id="contact_name" name="contact_name" defaultValue={contactName} required maxLength={120} autoComplete="name" /></Field>
        <Field label="Telefone" htmlFor="contact_phone"><Input id="contact_phone" name="contact_phone" type="tel" defaultValue={contactPhone} maxLength={30} autoComplete="tel" /></Field>
      </div>
      <fieldset className="rounded-[10px] bg-slate-50 p-3.5 text-[15px]">
        <legend className="sr-only">Privacidade</legend>
        <p>Ao enviar, a oficina poderá ver os <strong>dados básicos</strong> deste veículo (modelo, placa ou inscrição, e quilometragem ou horas de motor) por 90 dias. Você pode revogar em Agendamentos e OS.</p>
        <label className="mt-1 flex min-h-11 items-center gap-2.5"><input type="checkbox" name="share_history" className="size-5 shrink-0" /> Compartilhar também o histórico de manutenção</label>
      </fieldset>
    </KeepForm>
  );
}
