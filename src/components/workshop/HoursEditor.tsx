"use client";
import { useState } from "react";
import { Copy, Plus, X } from "lucide-react";
import { saveOpeningHours } from "@/app/app/oficina/actions";
import { Field, Input } from "@/components/ui/form";
import { buttonClass } from "@/components/ui/primitives";
import type { OpeningHours, Weekday } from "@/lib/types";
import { WEEKDAYS } from "@/lib/workshop-hours";
import { KeepForm } from "./KeepForm";

type Day = { open: boolean; periods: [string, string][] };
const toDays = (h: OpeningHours): Record<Weekday, Day> => Object.fromEntries(WEEKDAYS.map(({ id }) => [id, { open: Boolean(h[id]?.length), periods: (h[id] ?? []).slice(0, 2).map(([a, b]) => [a, b === "24:00" ? "00:00" : b]) }])) as Record<Weekday, Day>;

/** Horário por dia (até dois períodos) e quantos carros a oficina atende ao mesmo tempo. */
export function HoursEditor({ hours, bays, disabled }: { hours: OpeningHours; bays: number; disabled: boolean }) {
  const [days, setDays] = useState(() => toDays(hours));
  const set = (id: Weekday, d: Day) => setDays((x) => ({ ...x, [id]: d }));
  const time = (id: Weekday, n: number, k: 0 | 1, v: string) => set(id, { ...days[id], periods: days[id].periods.map((p, i) => (i === n ? (k === 0 ? [v, p[1]] : [p[0], v]) : p)) });
  const copyWeek = () => setDays((x) => ({ ...x, ...Object.fromEntries((["tue", "wed", "thu", "fri"] as const).map((d) => [d, { open: x.mon.open, periods: x.mon.periods.map((p) => [...p] as [string, string]) }])) }));
  return (
    <KeepForm action={saveOpeningHours} submitLabel="Salvar horários" submitDisabled={disabled}>
      <fieldset disabled={disabled} className="min-w-0 space-y-4">
        <legend className="sr-only">Horário de funcionamento</legend>
        <ul className="divide-y divide-slate-200">
          {WEEKDAYS.map(({ id, label }) => {
            const d = days[id];
            return (
              <li key={id} className="py-2">
                <div className="flex min-h-11 items-center justify-between gap-2">
                  <label className="flex min-h-11 items-center gap-2.5 text-[15px] font-semibold">
                    <input type="checkbox" name={`h:${id}:open`} value="1" checked={d.open} className="size-5"
                      onChange={(e) => set(id, { open: e.target.checked, periods: e.target.checked && d.periods.length === 0 ? [["08:00", "18:00"]] : d.periods })} /> {label}
                  </label>
                  {!d.open ? <span className="text-[15px] text-slate-600">Fechada</span>
                    : d.periods.length > 1 ? <button type="button" onClick={() => set(id, { ...d, periods: d.periods.slice(0, 1) })} aria-label={`Tirar o intervalo de ${label}`} className="inline-flex min-h-11 items-center gap-1.5 rounded-[10px] px-2 text-[15px] font-semibold text-slate-600 hover:bg-slate-100"><X className="size-4" aria-hidden /> Tirar intervalo</button>
                    : <button type="button" onClick={() => set(id, { ...d, periods: [[d.periods[0][0], "12:00"], ["13:00", d.periods[0][1]]] })} aria-label={`Adicionar intervalo de almoço em ${label}`} className="inline-flex min-h-11 items-center gap-1.5 rounded-[10px] px-2 text-[15px] font-semibold text-brand-700 hover:bg-slate-100"><Plus className="size-4" aria-hidden /> Intervalo</button>}
                </div>
                {d.open && (
                  <div className="space-y-2 pb-1.5">
                    {d.periods.map((p, n) => (
                      <div key={n} className="flex items-center gap-2 text-[15px]">
                        <Input type="time" name={`h:${id}:${n}:a`} aria-label={`${label}, período ${n + 1}, início`} value={p[0]} onChange={(e) => time(id, n, 0, e.target.value)} className="num min-w-0 flex-1 px-2.5" required />
                        <span className="text-slate-600">às</span>
                        <Input type="time" name={`h:${id}:${n}:b`} aria-label={`${label}, período ${n + 1}, fim`} value={p[1]} onChange={(e) => time(id, n, 1, e.target.value)} className="num min-w-0 flex-1 px-2.5" required />
                      </div>
                    ))}
                  </div>
                )}
              </li>
            );
          })}
        </ul>
        <button type="button" onClick={copyWeek} className={buttonClass("secondary")}><Copy className="size-4" aria-hidden /> Repetir segunda até sexta</button>
        <Field label="Atendimentos ao mesmo tempo" htmlFor="bays" hint="Quantos veículos cabem em serviço no mesmo horário (elevadores ou boxes). Define quantos clientes podem marcar juntos.">
          <Input id="bays" name="bays" type="number" min={1} max={50} defaultValue={bays} required className="num max-w-32" />
        </Field>
      </fieldset>
    </KeepForm>
  );
}
