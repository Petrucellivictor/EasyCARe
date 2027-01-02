import type { VehicleType } from "@/lib/types";
import { Check } from "lucide-react";
import { LinkButton } from "@/components/ui/primitives";
import { Plate } from "@/components/vehicle/Plate";
import { vehicleLabel } from "@/lib/format";
import { hourOf } from "./order-stage";

export interface DaySlot {
  id: string; status: string; requested_start: string; confirmed_start: string | null; contact_name: string | null;
  vehicles: { make_name: string; model_name: string; model_year: number | null; plate: string | null; hull_registration: string | null; vehicle_type: VehicleType } | null;
}
const startOf = (a: DaySlot) => a.confirmed_start ?? a.requested_start;

/** O dia em linha do tempo: o que já entrou, a hora de agora e o que ainda chega. */
export function DayAgenda({ slots, now }: { slots: DaySlot[]; now: string }) {
  const list = [...slots].sort((a, b) => Date.parse(startOf(a)) - Date.parse(startOf(b)));
  const next = list.findIndex((a) => Date.parse(startOf(a)) > Date.parse(now));
  const cut = next < 0 ? list.length : next;
  const mark = (
    <li key="agora" className="relative flex items-center gap-3 py-1 text-[15px] font-semibold text-accent-700">
      <span className="num w-12 shrink-0 text-right">{hourOf(now)}</span><span aria-hidden className="relative z-10 size-3 shrink-0 rounded-full bg-accent-500 ring-4 ring-accent-500/25" /><span>Agora</span><span aria-hidden className="h-0.5 flex-1 bg-accent-500/40" />
    </li>
  );
  const row = (a: DaySlot) => {
    const done = a.status === "completed", late = !done && Date.parse(startOf(a)) < Date.parse(now);
    const name = a.vehicles ? vehicleLabel(a.vehicles) : "Veículo";
    return (
      <li key={a.id} className="relative flex items-start gap-3 py-2.5">
        <span className={`num w-12 shrink-0 text-right text-[19px] leading-7 font-bold ${done ? "text-slate-600" : ""}`}>{hourOf(startOf(a))}</span>
        <span aria-hidden className={`relative z-10 mt-2 grid size-3 shrink-0 place-items-center rounded-full ${done ? "bg-status-ok" : late ? "bg-status-overdue" : "bg-brand-500"}`} />
        <span className="flex min-w-0 flex-1 flex-wrap items-center justify-between gap-x-3 gap-y-2">
          <span className="min-w-0">
            <span className="block font-display text-[17px] leading-7 font-semibold">{name}</span>
            <span className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[15px] text-slate-600"><Plate plate={a.vehicles?.plate} hull={a.vehicles?.hull_registration} type={a.vehicles?.vehicle_type} size="sm" />{a.contact_name ?? "Cliente"}{late && <b className="font-semibold text-status-overdue-ink">ainda não chegou</b>}</span>
          </span>
          {done ? <span className="inline-flex items-center gap-1.5 text-[15px] font-semibold text-status-ok-ink"><Check className="size-4" aria-hidden /> Recebido</span>
            : <LinkButton variant="secondary" href={`/app/oficina/os/nova?agendamento=${a.id}`} aria-label={`Receber ${name} e abrir OS`}>Receber</LinkButton>}
        </span>
      </li>
    );
  };
  return (
    <ol className="relative before:absolute before:top-4 before:bottom-4 before:left-[65px] before:w-0.5 before:bg-slate-200">
      {list.slice(0, cut).map(row)}{mark}{list.slice(cut).map(row)}
    </ol>
  );
}
