import Link from "next/link";
import { Ban, CircleCheck, Wrench } from "lucide-react";
import { TwinShot } from "@/components/twin/TwinShot";
import { Card } from "@/components/ui/primitives";
import { Plate } from "@/components/vehicle/Plate";
import { availability, filterFleet, matchesStatus, type Availability, type FleetRow, type StatusFilter } from "@/lib/fleet/dashboard";
import { plural } from "@/lib/format";

const STATES: { key: StatusFilter; label: string; color: string }[] = [
  { key: "overdue", label: "Vencida", color: "bg-status-overdue" }, { key: "urgent", label: "Urgente", color: "bg-status-urgent" }, { key: "soon", label: "Próxima", color: "bg-status-soon" },
  { key: "ok", label: "Em dia", color: "bg-status-ok" }, { key: "none", label: "Sem plano ou sem histórico", color: "bg-status-none" },
];
const PLACES: { key: Availability; label: string; hint: string; Icon: typeof Ban }[] = [
  { key: "available", label: "Disponíveis", hint: "livres para rodar", Icon: CircleCheck },
  { key: "workshop", label: "Na oficina", hint: "com ordem de serviço aberta", Icon: Wrench },
  { key: "blocked", label: "Parados", hint: "último checklist reprovado", Icon: Ban },
];

const LINE = 10;
/** A frota em uma barra só, proporcional ao número de veículos em cada estado. Cada parte leva à lista filtrada. */
export function FleetStatus({ vehicles, href }: { vehicles: FleetRow[]; href: (status: StatusFilter) => string }) {
  const total = vehicles.length;
  const states = STATES.map((s) => ({ ...s, n: vehicles.filter((v) => matchesStatus(v, s.key)).length })).filter((s) => s.n > 0);
  const attention = vehicles.filter((v) => matchesStatus(v, "attention")).length;
  const planned = vehicles.filter((v) => !matchesStatus(v, "none")).length;
  const line = filterFleet(vehicles, { sort: "priority" }).slice(0, LINE);
  return (
    <Card className="mb-5 overflow-hidden" role="region" aria-label="Resumo">
      <div className="p-5 sm:p-6">
        <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
          <h2 className="text-[22px] leading-tight font-bold">
            {attention ? <><span className="num">{attention}</span> de <span className="num">{total}</span> {plural(attention, "veículo precisa de atenção", "veículos precisam de atenção")}</>
              : planned ? "Nenhum veículo vencido ou urgente" : "Nenhum veículo tem plano com previsão"}
          </h2>
          {attention > 0 && <Link href={href("attention")} className="link inline-flex min-h-11 items-center text-[15px]">Ver só estes</Link>}
        </div>
        {/* A frota estacionada, quem pede atenção na frente. O chão de cada vaga tem a cor da situação. */}
        <ul aria-label="Veículos que vêm primeiro" className="-mx-5 mt-2 flex snap-x gap-1 overflow-x-auto px-5 pb-1 [scrollbar-width:thin] sm:-mx-6 sm:px-6">
          {line.map((v) => {
            const s = STATES.find((x) => matchesStatus(v, x.key));
            return (
              <li key={v.id} className="w-48 shrink-0 snap-start">
                <Link href={`/app/veiculos/${v.id}`} className="group block rounded-[10px] px-2 pb-2 hover:bg-slate-50">
                  <TwinShot type={v.vehicle_type} solid className="h-24 w-full transition-transform duration-500 group-hover:-translate-y-1" />
                  <span aria-hidden className={`-mt-2 block h-1 rounded-full blur-[1px] ${s?.color ?? "bg-status-none"}`} />
                  <span className="mt-2.5 block truncate text-[15px] font-semibold">{v.make_name} {v.model_name}</span>
                  <span className="mt-1 flex items-center justify-between gap-2"><Plate plate={v.plate} type={v.vehicle_type} size="sm" /><span className="truncate text-[14px] text-slate-600">{!s || s.key === "none" ? "Sem previsão" : s.label}</span></span>
                </Link>
              </li>
            );
          })}
        </ul>
        <div aria-hidden className="mt-4 flex h-7 gap-[3px] overflow-hidden rounded-lg">
          {states.map((s) => <span key={s.key} className={`min-w-2 origin-left animate-[bar-grow_.6s_var(--ease-out-soft)_both] ${s.color}`} style={{ flexGrow: s.n, flexBasis: 0 }} />)}
        </div>
        <ul className="mt-2 -ml-2 flex flex-wrap gap-x-2" aria-label="Veículos por situação">
          {states.map((s) => (
            <li key={s.key}>
              <Link href={href(s.key)} className="inline-flex min-h-11 items-center gap-2 rounded-[10px] px-2 text-[15px] text-slate-700 hover:bg-slate-50 hover:text-ink">
                <span aria-hidden className={`size-3 rounded-[3px] ${s.color}`} /> {s.label} <span className="num text-base font-bold text-ink">{s.n}</span>
              </Link>
            </li>
          ))}
        </ul>
      </div>
      <ul className="grid divide-slate-200 border-t border-slate-200 max-sm:divide-y sm:grid-cols-3 sm:divide-x">
        {PLACES.map(({ key, label, hint, Icon }) => {
          const n = vehicles.filter((v) => availability(v) === key).length;
          return (
            <li key={key}>
              <Link href={href(key)} className="flex min-h-16 items-center gap-3 px-5 py-3 transition-colors hover:bg-slate-50 focus-visible:-outline-offset-2 sm:px-6">
                <Icon className={`size-5 shrink-0 ${n === 0 ? "text-slate-500" : key === "blocked" ? "text-status-overdue-ink" : "text-brand-700"}`} aria-hidden />
                <span className="min-w-0 flex-1"><span className="block text-[15px] font-semibold">{label}</span><span className="block text-sm text-slate-600">{hint}</span></span>
                <span className={`num text-[26px] leading-none font-bold ${key === "blocked" && n ? "text-status-overdue-ink" : ""}`}>{n}</span>
              </Link>
            </li>
          );
        })}
      </ul>
    </Card>
  );
}
