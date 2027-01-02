import type { VehicleType } from "@/lib/types";
import { formatUsage, relativeUsage } from "@/lib/usage";
import Link from "next/link";
import { Ban, Wrench } from "lucide-react";
import { availability, rowStatus, type FleetRow } from "@/lib/fleet/dashboard";
import { formatBRL, formatDate, relativeDays } from "@/lib/format";
import { StatusBadge } from "@/components/maintenance/status";
import { Plate } from "@/components/vehicle/Plate";
import { STATUS_STYLE, VEHICLE_TYPE_LABEL } from "@/lib/labels";

const perKm = (c: number | null) => (c == null ? null : `${formatBRL(Math.round(c))}/km`);

/** Quando vence: por data se houver, senão pela quilometragem. */
export function dueText(days: number | null, km: number | null, type: VehicleType): string {
  return days != null ? relativeDays(days) : km != null ? relativeUsage(km, type) : "";
}

export function AvailabilityTag({ r }: { r: FleetRow }) {
  const a = availability(r);
  if (a === "available") return null;
  return a === "workshop"
    ? <span className="inline-flex items-center gap-1.5 text-sm font-medium whitespace-nowrap text-brand-700"><Wrench className="size-4" aria-hidden /> Na oficina</span>
    : <span className="inline-flex items-center gap-1.5 text-sm font-medium whitespace-nowrap text-status-overdue-ink" title={r.check_at ? `Checklist de ${formatDate(r.check_at)}` : undefined}><Ban className="size-4" aria-hidden /> Parado pelo checklist</span>;
}

function Next({ r }: { r: FleetRow }) {
  if (!r.next_name) return <span className="text-slate-600">{r.needs_baseline ? "Falta informar a última realização" : "Plano não configurado"}</span>;
  const due = dueText(r.next_days, r.next_km, r.vehicle_type);
  return <><span className="block truncate" title={r.next_name}>{r.next_name}</span>{due && <span className={`num block text-base font-semibold ${STATUS_STYLE[r.next_status ?? rowStatus(r)].text}`}>{due}</span>}</>;
}

export function FleetTable({ rows }: { rows: FleetRow[] }) {
  const th = "px-3 py-3 font-medium";
  return (
    <>
      <div className="card hidden overflow-hidden xl:block">
        <table className="w-full table-fixed text-[15px]">
          <thead><tr className="border-b border-slate-200 text-left text-sm text-slate-600">
            <th scope="col" className={`w-[30%] pl-6 ${th}`}>Veículo</th><th scope="col" className={`w-[29%] ${th}`}>Próximo vencimento</th>
            <th scope="col" className={`w-[13%] ${th}`}>Motorista</th><th scope="col" className={`text-right ${th}`}>Km</th><th scope="col" className={`w-[15%] pr-6 text-right whitespace-nowrap ${th}`}>Custo em 1 ano</th>
          </tr></thead>
          <tbody className="divide-y divide-slate-200">
            {rows.map((r) => (
              <tr key={r.id} className="relative transition-colors hover:bg-slate-50">
                <td className="py-3 pr-3 pl-6"><div className="flex items-center gap-3.5"><Plate plate={r.plate} type={r.vehicle_type} size="sm" /><div className="min-w-0">
                  <Link href={`/app/veiculos/${r.id}`} className="block truncate font-semibold after:absolute after:inset-0 focus-visible:outline-none focus-visible:after:outline-2 focus-visible:after:-outline-offset-2 focus-visible:after:outline-brand-500">{r.make_name} {r.model_name}</Link>
                  <span className="block truncate text-sm text-slate-600">{VEHICLE_TYPE_LABEL[r.vehicle_type]}{r.model_year ? <span className="num"> {r.model_year}</span> : ""}</span></div></div></td>
                <td className="px-3 py-3"><div className="flex items-center gap-3"><div className="min-w-0 flex-1"><Next r={r} /></div><div className="flex flex-col items-end gap-1"><StatusBadge status={rowStatus(r)} /><AvailabilityTag r={r} /></div></div></td>
                <td className="px-3 py-3">{r.driver_name ? <span className="block truncate" title={r.driver_name}>{r.driver_name}</span> : <span className="text-slate-600">Sem motorista</span>}</td>
                <td className="px-3 py-3 text-right"><div className="num text-base font-semibold whitespace-nowrap">{formatUsage(r.current_km, r.vehicle_type)}</div><div className="text-sm whitespace-nowrap text-slate-600">em <span className="num">{formatDate(r.km_updated_at)}</span></div></td>
                <td className="py-3 pr-6 pl-3 text-right"><div className="num text-base font-semibold whitespace-nowrap">{formatBRL(r.maintenance_cents + r.fuel_cents)}</div>{perKm(r.cost_per_km_cents) && <div className="num text-sm whitespace-nowrap text-slate-600">{perKm(r.cost_per_km_cents)}</div>}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <ul className="card divide-y divide-slate-200 overflow-hidden xl:hidden">
        {rows.map((r) => (
          <li key={r.id}>
            <Link href={`/app/veiculos/${r.id}`} className="grid gap-x-6 gap-y-2.5 px-4 py-4 transition-colors hover:bg-slate-50 focus-visible:-outline-offset-2 sm:px-5 md:grid-cols-2">
              <span className="flex min-w-0 items-center gap-3">
                <Plate plate={r.plate} type={r.vehicle_type} size="sm" />
                <span className="min-w-0 flex-1"><span className="block truncate font-display text-lg leading-tight font-semibold">{r.make_name} {r.model_name}</span><span className="block truncate text-sm text-slate-600">{r.driver_name ?? "Sem motorista"}</span></span>
              </span>
              <span className="flex flex-wrap items-center gap-x-3 gap-y-1 md:justify-end"><StatusBadge status={rowStatus(r)} /><AvailabilityTag r={r} /></span>
              <span className="min-w-0 text-[15px]"><Next r={r} /></span>
              <span className="num flex items-end justify-between gap-3 text-[15px] md:justify-end md:gap-8"><span className="text-slate-600">{formatUsage(r.current_km, r.vehicle_type)}</span><span className="text-right"><span className="font-semibold">{formatBRL(r.maintenance_cents + r.fuel_cents)}</span>{perKm(r.cost_per_km_cents) && <span className="text-slate-600"> · {perKm(r.cost_per_km_cents)}</span>}</span></span>
            </Link>
          </li>
        ))}
      </ul>
    </>
  );
}
